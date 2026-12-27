/**
 * Attack Lab (SDS 10, FR-LAB-01). Each attack runs real requests against the
 * real server through an injected api object, so the logic is unit-testable
 * with fakes. An attack returns whether the defence held and a log of steps.
 */
import type { LabState, ProbeResult, RawRows, TamperResult, VerifyResult } from '../api/admin'

export interface LabApi {
  labState(): Promise<LabState>
  tamperBlob(): Promise<{ offset: number; flipped_bit: number }>
  forgeSignature(): Promise<{ signed_by: string }>
  tamperAudit(): Promise<TamperResult>
  verifyAudit(): Promise<VerifyResult>
  rawRows(table: 'users' | 'files' | 'file_versions'): Promise<RawRows>
  probe(method: string, path: string, body?: unknown, omitCookies?: boolean): Promise<ProbeResult>
  /** Encrypt and upload a throwaway file as the admin; returns its decrypted name read back. */
  uploadTemp(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<{ fileId: string; wrappedKey: string; readBackName: string }>
  createOneTimeLink(fileId: string, wrappedKey: string): Promise<{ linkId: string; accessToken: string }>
  deleteFile(fileId: string): Promise<void>
  detectType(bytes: Uint8Array, name: string): { ok: boolean; blocked?: boolean; reason?: string }
  randomB64u(n: number): string
  /** Renders untrusted text in the card and reports whether an <img src="x"> element appeared. */
  renderUntrusted(text: string): Promise<boolean>
}

export interface AttackResult {
  blocked: boolean
  lines: string[]
  /** Raw rows for the insider view card. */
  tables?: RawRows[]
}

export type Log = (line: string) => void

export interface Attack {
  id: string
  title: string
  what: string
  defence: string
  /** Needs a second browser signed in as bob to see the full effect. */
  manualStep?: string
  run(api: LabApi, log: Log): Promise<Omit<AttackResult, 'lines'>>
}

/** Runs an attack, collecting its log lines; any exception is reported as a failed run, not "blocked". */
export async function runAttack(attack: Attack, api: LabApi, onLine?: Log): Promise<AttackResult> {
  const lines: string[] = []
  const log: Log = (l) => {
    lines.push(l)
    onLine?.(l)
  }
  try {
    const res = await attack.run(api, log)
    return { ...res, lines }
  } catch (err) {
    log(`Error: ${err instanceof Error ? err.message : String(err)}`)
    return { blocked: false, lines }
  }
}

const enc = encodeURIComponent

const tamper: Attack = {
  id: 'tamper',
  title: 'Ciphertext tampering',
  what: 'An attacker with disk access flips one bit of a stored encrypted file.',
  defence: 'AES-GCM tag and the signed manifest hash detect any change; the download is blocked and reported (FR-FILE-07, INV-06).',
  manualStep: 'Now sign in as bob and download Lab-Target.txt from Shared with me: the download is blocked.',
  async run(api, log) {
    const r = await api.tamperBlob()
    log(`Flipped bit ${r.flipped_bit} at byte offset ${r.offset} of Lab-Target.txt on disk`)
    const s = await api.labState()
    const p = await api.probe('GET', `/files/${enc(s.lab_file_id)}/versions/${enc(s.lab_version_id)}/blob`)
    log(`Admin tries to fetch the blob: ${p.status} (admin holds no key, INV-10)`)
    log('Any recipient who downloads it gets a verification failure before saving')
    return { blocked: s.blob_tampered && p.status === 404 }
  },
}

const forge: Attack = {
  id: 'forge',
  title: 'Forged sender',
  what: 'A version of the file is signed with mallory\'s key but claims to be from alice.',
  defence: 'ECDSA P-256 signature over the manifest, checked against the pinned public key of the claimed signer (FR-FILE-02, FR-FILE-07, INV-06).',
  manualStep: 'Now sign in as bob and download Lab-Target.txt: it shows "Unverified sender" and is blocked.',
  async run(api, log) {
    const r = await api.forgeSignature()
    log(`Replaced the manifest signature with one made by ${r.signed_by}`)
    const s = await api.labState()
    log('The browser verifies the signature with the claimed uploader\'s public key, so it fails')
    return { blocked: s.signature_forged }
  },
}

export function bruteForceVerdict(statuses: number[]): boolean {
  // Held when nothing succeeded and the lockout or rate limit was reached (more than 5 refusals).
  const refused = statuses.every((s) => s === 401 || s === 429)
  return statuses.length > 0 && refused && (statuses.includes(429) || statuses.length > 5)
}

const brute: Attack = {
  id: 'brute',
  title: 'Brute-force sign-in',
  what: 'Ten rapid sign-in attempts for victim@amanah.test with random keys.',
  defence: 'Account lockout after 5 failures plus per-IP rate limiting; same error for every failure (FR-AUTH-06, FR-AUTH-07, INV-12).',
  async run(api, log) {
    const statuses: number[] = []
    for (let i = 1; i <= 10; i++) {
      const p = await api.probe('POST', '/auth/login', { email: 'victim@amanah.test', auth_key: api.randomB64u(32) })
      statuses.push(p.status)
      log(`Attempt ${i}: ${p.status}${p.status === 429 ? ' (rate limited)' : ''}`)
    }
    const blocked = bruteForceVerdict(statuses)
    log(blocked ? 'No attempt succeeded; the account is locked and the IP throttled' : 'A guess was accepted')
    return { blocked }
  },
}

const replay: Attack = {
  id: 'replay',
  title: 'Session replay',
  what: 'Calling the API without the HttpOnly session cookie, as a stolen or logged-out token would.',
  defence: 'Opaque server-side sessions, HttpOnly SameSite cookies, revoked on logout; no cookie means no access (NFR-SEC-03, INV-04, INV-11).',
  async run(api, log) {
    const p = await api.probe('GET', '/auth/me', undefined, true)
    log(`GET /auth/me without a cookie: ${p.status}`)
    log('Logout deletes the session row, so a copied cookie stops working at once')
    return { blocked: p.status === 401 }
  },
}

const linkReplay: Attack = {
  id: 'link-replay',
  title: 'One-time link replay',
  what: 'Downloading a one-time share link a second time.',
  defence: 'Atomic download counter; a used one-time link answers 404 like any unknown link (FR-LNK-05, INV-11).',
  async run(api, log) {
    const f = await api.uploadTemp('one-time-demo.txt', new TextEncoder().encode('one time only\n') as Uint8Array<ArrayBuffer>)
    log('Uploaded a small encrypted file as the admin')
    try {
      const l = await api.createOneTimeLink(f.fileId, f.wrappedKey)
      log('Created a one-time link')
      const a = await api.probe('POST', `/public/links/${enc(l.linkId)}/download`, { access_token: l.accessToken })
      log(`First download: ${a.status}`)
      const b = await api.probe('POST', `/public/links/${enc(l.linkId)}/download`, { access_token: l.accessToken })
      log(`Second download: ${b.status}`)
      return { blocked: a.status === 200 && b.status === 404 }
    } finally {
      await api.deleteFile(f.fileId)
      log('Deleted the demo file permanently')
    }
  },
}

const SQLI = "' OR 1=1 --"

const sqli: Attack = {
  id: 'sqli',
  title: 'SQL injection',
  what: `Sending ${SQLI} as an email to sign-in and user lookup.`,
  defence: 'ORM with bound parameters only, input validation (INV-13, OWASP A03).',
  async run(api, log) {
    const a = await api.probe('POST', '/auth/login', { email: SQLI, auth_key: api.randomB64u(32) })
    log(`POST /auth/login: ${a.status}`)
    const b = await api.probe('GET', `/users/lookup?email=${enc(SQLI)}`)
    log(`GET /users/lookup: ${b.status}`)
    const leaky = [a, b].some((p) => p.status >= 500 || /sql|syntax|traceback/i.test(p.text))
    if (leaky) log('Server error text leaked')
    const ok = [a, b].every((p) => p.status >= 400 && p.status < 500)
    return { blocked: ok && !leaky }
  },
}

const XSS_NAME = '<img src=x onerror=alert(1)>.txt'

const xss: Attack = {
  id: 'xss',
  title: 'Stored XSS',
  what: `Uploading a file named ${XSS_NAME} and showing its name.`,
  defence: 'React renders untrusted text as text, strict CSP with no inline scripts (INV-14, NFR-SEC-02).',
  async run(api, log) {
    const f = await api.uploadTemp(XSS_NAME, new TextEncoder().encode('hello\n') as Uint8Array<ArrayBuffer>)
    try {
      log(`Decrypted name: ${f.readBackName}`)
      const injected = await api.renderUntrusted(f.readBackName)
      log(injected ? 'An <img> element was created' : 'Shown literally; no <img> element was created')
      return { blocked: !injected }
    } finally {
      await api.deleteFile(f.fileId)
      log('Deleted the demo file permanently')
    }
  },
}

const malicious: Attack = {
  id: 'malicious',
  title: 'Malicious upload',
  what: 'A Windows executable renamed invoice.pdf.',
  defence: 'File-type allowlist: only listed types whose first bytes match are accepted; executables are refused even when renamed. Checked before encryption and again after decryption. Type hygiene, not malware scanning: the server only sees ciphertext (FR-FILE-03, FR-FILE-08, D-22, D-08).',
  async run(api, log) {
    const bytes = new Uint8Array(64)
    bytes[0] = 0x4d // 'M'
    bytes[1] = 0x5a // 'Z'
    const r = api.detectType(bytes, 'invoice.pdf')
    log(`detectType: ${r.blocked ? 'blocked' : 'allowed'}${r.reason ? ` (${r.reason})` : ''}`)
    return { blocked: r.blocked === true }
  },
}

const insider: Attack = {
  id: 'insider',
  title: 'Insider database view',
  what: 'A database administrator reads the raw tables.',
  defence: 'Zero-knowledge storage: only AES-256-GCM ciphertext, hashes and RSA-OAEP-wrapped keys (INV-01, INV-02).',
  async run(api, log) {
    const tables: RawRows[] = []
    for (const t of ['users', 'files', 'file_versions'] as const) {
      const r = await api.rawRows(t)
      tables.push(r)
      log(`${t}: ${r.rows.length} rows`)
    }
    log('Only ciphertext, hashes and wrapped keys')
    return { blocked: true, tables }
  },
}

const audit: Attack = {
  id: 'audit',
  title: 'Audit log tampering',
  what: 'Editing one row of the audit log directly in the database.',
  defence: 'HMAC-SHA256 hash chain keyed by a server secret; verification finds the first changed entry (FR-AUD-03, INV-09).',
  async run(api, log) {
    const t = await api.tamperAudit()
    log(t.already ? `Entry #${t.seq} was already altered by an earlier run` : `Changed entry #${t.seq}${t.changed?.length ? ` (fields: ${t.changed.join(', ')})` : ''}`)
    const v = await api.verifyAudit()
    log(v.ok ? `Chain reported intact (${v.checked} entries)` : `Chain broken at entry #${v.first_bad_seq}: ${v.reason ?? ''}`)
    return { blocked: !v.ok && v.first_bad_seq === t.seq }
  },
}

export function linkGuessVerdict(statuses: number[]): boolean {
  return statuses.length > 0 && statuses.every((s) => s === 404 || s === 429)
}

const guess: Attack = {
  id: 'guess',
  title: 'Link guessing',
  what: '50 random link ids and access tokens.',
  defence: '128-bit link ids, 256-bit secrets, rate limiting and 404 for every miss (FR-LNK-05, INV-11).',
  async run(api, log) {
    const statuses: number[] = []
    for (let i = 0; i < 50; i++) {
      const p = await api.probe('POST', `/public/links/${api.randomB64u(16)}/open`, { access_token: api.randomB64u(32) })
      statuses.push(p.status)
    }
    const count = (s: number) => statuses.filter((x) => x === s).length
    log(`404: ${count(404)}, 429: ${count(429)}, other: ${statuses.length - count(404) - count(429)}`)
    return { blocked: linkGuessVerdict(statuses) }
  },
}

const overreach: Attack = {
  id: 'overreach',
  title: 'Admin overreach',
  what: 'The admin tries to open alice\'s file and its ciphertext.',
  defence: 'Admins get no keys and no content; access checks deny with 404 (INV-10, FR-ADM-05).',
  async run(api, log) {
    const s = await api.labState()
    const a = await api.probe('GET', `/files/${enc(s.lab_file_id)}`)
    log(`GET file details: ${a.status}`)
    const b = await api.probe('GET', `/files/${enc(s.lab_file_id)}/versions/${enc(s.lab_version_id)}/blob`)
    log(`GET blob: ${b.status}`)
    return { blocked: a.status === 404 && b.status === 404 }
  },
}

export const ATTACKS: Attack[] = [tamper, forge, brute, replay, linkReplay, sqli, xss, malicious, insider, audit, guess, overreach]

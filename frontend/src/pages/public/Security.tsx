/** Security features by course topic, STRIDE summary and defended attacks (WORKFLOW 3.3). */
import { Link } from 'react-router-dom'
import { GlassCard } from '../../components'

const TOPICS: { topic: string; items: string[] }[] = [
  { topic: 'Classical cryptography', items: ['Caesar and Vigenère with frequency-analysis breakers in the Crypto Lab'] },
  { topic: 'Symmetric encryption', items: ['AES-256-GCM per file, random 96-bit IVs, AAD binding file and version', 'ECB vs GCM demo showing why modes matter'] },
  { topic: 'Asymmetric encryption', items: ['RSA-OAEP-3072 key wrapping for every recipient', 'Shamir 2-of-3 secret sharing for Restricted files'] },
  { topic: 'Hashing and signatures', items: ['SHA-256 manifests signed with ECDSA P-256', 'HMAC hash-chained audit log', 'Key fingerprints with trust-on-first-use pinning'] },
  { topic: 'Authentication', items: ['PBKDF2 600k + HKDF in the browser, Argon2id on the server', 'Mandatory TOTP, backup codes, lockout after 5 failures', 'Recovery needs the recovery key and TOTP'] },
  { topic: 'Access control', items: ['One access service for every decision, deny returns 404', 'Roles, expiries, download limits, classification levels', 'Admins never receive keys or content'] },
  { topic: 'Risk management', items: ['STRIDE threat model and risk register', 'Key rotation after revoking access'] },
  { topic: 'Software security', items: ['Strict CSP, no inline scripts, no CDNs', 'CSRF double-submit + SameSite=Strict cookies', 'ORM only, validated input, rate limits'] },
  { topic: 'Privacy', items: ['Zero-knowledge storage', 'EXIF stripping before upload', 'Export and crypto-shredding deletion'] },
]

const STRIDE: [string, string, string, string][] = [
  ['T1–T2', 'S', 'Password guessing, stolen password', 'Argon2id, lockout, rate limits, mandatory TOTP, new-device alert'],
  ['T3–T4', 'S/T', 'Session theft via XSS, CSRF', 'HttpOnly cookies, strict CSP, SameSite + CSRF token'],
  ['T5–T6', 'I/T', 'Database or blob theft, ciphertext modified', 'Client-side AES-GCM, server holds no keys, signature checked in browser'],
  ['T7', 'S/T', 'Server swaps a public key', 'Fingerprint verification and pinning'],
  ['T8', 'R', 'Uploader denies sending a file', 'ECDSA signature over the manifest'],
  ['T9', 'T/R', 'Insider edits the audit log', 'HMAC hash chain with verification'],
  ['T10–T12', 'I', 'Leaked or guessed links, keys in logs', 'Expiry, limits, password, revoke; 128-bit ids; key only in URL fragment'],
  ['T13–T14', 'E/I', 'IDOR, admin reads files', 'Single access service with 404; no admin key path'],
  ['T15', 'I', 'Revoked recipient kept the key', 'Key rotation on revoke'],
  ['T16', 'T', 'Malicious executable shared', 'Type checks before encryption and after decryption'],
  ['T17–T18', 'D/T', 'Flooding, SQL injection', 'Rate limits, size caps, quotas; ORM only'],
  ['T19', 'S', 'Attacker resets password', 'Needs recovery key and TOTP'],
  ['T20', 'E', 'One insider approves alone', 'Shamir 2-of-3'],
  ['T21–T22', 'I', 'Image location leaks, email enumeration', 'EXIF stripping; generic errors and fake salts'],
]

const ATTACKS = [
  'Brute-force sign-in',
  'Tampered ciphertext on the server',
  'Swapped public key (man-in-the-middle on sharing)',
  'Guessing another user’s file id (IDOR)',
  'Audit log tampering',
  'Link guessing and replay',
  'Stolen database dump',
]

export default function Security() {
  return (
    <section className="mx-auto max-w-5xl space-y-8 px-6 py-16">
      <GlassCard className="p-10">
        <h1 className="mb-3 text-3xl">Security</h1>
        <p className="text-body">Every feature, grouped by the course topic it demonstrates.</p>
      </GlassCard>

      <div className="grid gap-6 md:grid-cols-3">
        {TOPICS.map((t) => (
          <GlassCard key={t.topic}>
            <h2 className="mb-2 text-base">{t.topic}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-body">
              {t.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </GlassCard>
        ))}
      </div>

      <GlassCard>
        <h2 className="mb-4 text-lg">STRIDE threat summary</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-muted">
                <th className="px-3 py-2">Threat</th>
                <th className="px-3 py-2">STRIDE</th>
                <th className="px-3 py-2">Attack</th>
                <th className="px-3 py-2">Mitigation</th>
              </tr>
            </thead>
            <tbody>
              {STRIDE.map(([id, s, a, m]) => (
                <tr key={id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2 font-mono text-xs">{id}</td>
                  <td className="px-3 py-2">{s}</td>
                  <td className="px-3 py-2 text-ink">{a}</td>
                  <td className="px-3 py-2 text-body">{m}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      <GlassCard>
        <h2 className="mb-2 text-lg">Attacks we defend against</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-body">
          {ATTACKS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm">
          See them run live in the{' '}
          <Link to="/admin/attack-lab" className="text-primary underline">
            Attack Lab
          </Link>{' '}
          (admins, demo mode).
        </p>
      </GlassCard>
    </section>
  )
}

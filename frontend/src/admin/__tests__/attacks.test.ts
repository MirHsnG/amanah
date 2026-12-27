import { describe, expect, it } from 'vitest'
import { ATTACKS, bruteForceVerdict, linkGuessVerdict, runAttack, type LabApi } from '../attacks'

const byId = (id: string) => ATTACKS.find((a) => a.id === id)!

function fakeApi(over: Partial<LabApi> = {}): LabApi {
  const state = {
    users: { admin: 'a', alice: 'b', bob: 'c', carol: 'd', mallory: 'e', victim: 'f' },
    lab_file_id: 'file1',
    lab_version_id: 'v1',
    report_file_id: 'r1',
    blob_tampered: true,
    signature_forged: true,
    audit_tampered_seq: null,
  }
  return {
    labState: async () => state,
    tamperBlob: async () => ({ offset: 10, flipped_bit: 3 }),
    forgeSignature: async () => ({ signed_by: 'mallory' }),
    tamperAudit: async () => ({ seq: 7, changed: ['details'] }),
    verifyAudit: async () => ({ ok: false, checked: 7, first_bad_seq: 7, reason: 'hash mismatch', head_hash: 'h' }),
    rawRows: async (table) => ({ table, columns: ['id'], rows: [{ id: 'x' }] }),
    probe: async () => ({ status: 404, text: '' }),
    uploadTemp: async (name) => ({ fileId: 'tmp', wrappedKey: 'k', readBackName: name }),
    createOneTimeLink: async () => ({ linkId: 'l', accessToken: 't' }),
    deleteFile: async () => {},
    detectType: () => ({ ok: false, blocked: true, reason: 'Executable files are not allowed' }),
    randomB64u: () => 'AAAA',
    renderUntrusted: async () => false,
    ...over,
  }
}

describe('Attack Lab', () => {
  it('FR-LAB-01: brute-force card reports blocked when lockout/429 seen', async () => {
    let n = 0
    const api = fakeApi({ probe: async () => ({ status: ++n <= 5 ? 401 : 429, text: '' }) })
    const r = await runAttack(byId('brute'), api)
    expect(r.blocked).toBe(true)
    expect(r.lines.filter((l) => l.startsWith('Attempt'))).toHaveLength(10)
    expect(bruteForceVerdict([401, 200, 429])).toBe(false)
  })

  it('FR-LAB-01: link guessing card blocked when all 404/429', async () => {
    let n = 0
    const api = fakeApi({ probe: async () => ({ status: ++n < 20 ? 404 : 429, text: '' }) })
    expect((await runAttack(byId('guess'), api)).blocked).toBe(true)
    expect(linkGuessVerdict([404, 200])).toBe(false)
  })

  it('INV-10: admin overreach blocked on 404', async () => {
    expect((await runAttack(byId('overreach'), fakeApi())).blocked).toBe(true)
    const leaky = fakeApi({ probe: async () => ({ status: 200, text: '{}' }) })
    expect((await runAttack(byId('overreach'), leaky)).blocked).toBe(false)
  })

  it('FR-LNK-03: one-time link replay blocked on 200 then 404, and cleans up', async () => {
    const codes = [200, 404]
    let deleted = false
    const api = fakeApi({ probe: async () => ({ status: codes.shift()!, text: '' }), deleteFile: async () => void (deleted = true) })
    expect((await runAttack(byId('link-replay'), api)).blocked).toBe(true)
    expect(deleted).toBe(true)
  })

  it('INV-14: stored XSS not blocked if an element was injected', async () => {
    expect((await runAttack(byId('xss'), fakeApi())).blocked).toBe(true)
    expect((await runAttack(byId('xss'), fakeApi({ renderUntrusted: async () => true }))).blocked).toBe(false)
  })

  it('INV-13: SQL injection not blocked on server error', async () => {
    expect((await runAttack(byId('sqli'), fakeApi({ probe: async () => ({ status: 401, text: '' }) }))).blocked).toBe(true)
    expect((await runAttack(byId('sqli'), fakeApi({ probe: async () => ({ status: 500, text: 'sqlite syntax' }) }))).blocked).toBe(false)
  })

  it('FR-AUD-03: audit tampering detected at the changed seq', async () => {
    expect((await runAttack(byId('audit'), fakeApi())).blocked).toBe(true)
    const intact = fakeApi({ verifyAudit: async () => ({ ok: true, checked: 7, first_bad_seq: null, reason: null, head_hash: 'h' }) })
    expect((await runAttack(byId('audit'), intact)).blocked).toBe(false)
  })

  it('FR-FILE-03: malicious upload blocked by detectType; errors are never "blocked"', async () => {
    expect((await runAttack(byId('malicious'), fakeApi())).blocked).toBe(true)
    const broken = fakeApi({ labState: () => Promise.reject(new Error('boom')) })
    const r = await runAttack(byId('overreach'), broken)
    expect(r.blocked).toBe(false)
    expect(r.lines.at(-1)).toContain('boom')
  })

  it('FR-AUTH-08: session replay blocked on 401 without cookie', async () => {
    let omitted = false
    const api = fakeApi({ probe: async (_m, _p, _b, omit) => ((omitted = !!omit), { status: 401, text: '' }) })
    expect((await runAttack(byId('replay'), api)).blocked).toBe(true)
    expect(omitted).toBe(true)
  })
})

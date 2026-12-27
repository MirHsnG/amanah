// @vitest-environment node
/// <reference types="node" />
import { createHash, hkdfSync, pbkdf2Sync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  b64uDecode,
  b64uEncode,
  concat,
  crockfordDecode,
  crockfordEncode,
  CryptoError,
  deriveFromPassword,
  deriveFromPasswordUnchecked,
  deriveFromRecovery,
  formatRecoveryKey,
  fromUtf8,
  importAesKey,
  newRecoveryKey,
  parseRecoveryKey,
  randomBytes,
  sha256,
  toHex,
  utf8,
} from '..'

describe('encoding', () => {
  it('NFR-SEC-01: b64u round trip without padding', () => {
    for (let n = 0; n < 40; n++) {
      const b = randomBytes(n)
      const s = b64uEncode(b)
      expect(s).not.toMatch(/[=+/]/)
      expect(b64uDecode(s)).toEqual(b)
    }
    expect(() => b64uDecode('a+b')).toThrow(CryptoError)
    expect(() => b64uDecode('abcde')).toThrow(CryptoError)
  })

  it('NFR-SEC-01: utf8, concat, sha256, hex', async () => {
    expect(fromUtf8(utf8('أمانة'))).toBe('أمانة')
    expect(concat(new Uint8Array([1]), new Uint8Array([2, 3]))).toEqual(new Uint8Array([1, 2, 3]))
    expect(toHex(await sha256(utf8('abc')))).toBe(createHash('sha256').update('abc').digest('hex'))
  })

  it('FR-KEY-03: crockford round trip and lenient decode', () => {
    const b = randomBytes(32)
    const s = crockfordEncode(b)
    expect(s).toHaveLength(52)
    expect(crockfordDecode(s.toLowerCase())).toEqual(b)
    expect(crockfordDecode('O0-iL')).toEqual(crockfordDecode('0011'))
  })

  it('FR-KEY-03: recovery key format and parse', () => {
    const r = newRecoveryKey()
    const f = formatRecoveryKey(r)
    expect(f).toMatch(/^([0-9A-Z]{4} ){12}[0-9A-Z]{4}$/)
    expect(parseRecoveryKey(f.toLowerCase())).toEqual(r)
    expect(() => parseRecoveryKey('ABCD')).toThrow(CryptoError)
  })
})

describe('kdf', () => {
  const salt = new Uint8Array(16).fill(7)

  it('FR-AUTH-01: deterministic and matches an independent PBKDF2+HKDF', async () => {
    const a = await deriveFromPasswordUnchecked('correct horse', salt, 1000)
    const b = await deriveFromPasswordUnchecked('correct horse', salt, 1000)
    expect(a.authKey).toEqual(b.authKey)
    expect(a.authKey).toHaveLength(32)
    const master = pbkdf2Sync('correct horse', salt, 1000, 32, 'sha256')
    const expected = new Uint8Array(hkdfSync('sha256', master, new Uint8Array(0), 'amanah/v1/auth', 32))
    expect(a.authKey).toEqual(expected)
  })

  it('INV-07: KEK is non-extractable and independent of the auth key', async () => {
    const { authKey, kek } = await deriveFromPasswordUnchecked('pw', salt, 1000)
    expect(kek.extractable).toBe(false)
    const master = pbkdf2Sync('pw', salt, 1000, 32, 'sha256')
    const kekBytes = new Uint8Array(hkdfSync('sha256', master, new Uint8Array(0), 'amanah/v1/kek', 32))
    expect(kekBytes).not.toEqual(authKey)
    // The derived KEK must equal the independent derivation: ciphertext opens with an imported copy.
    const { iv, ct } = await aesGcmEncrypt(kek, utf8('x'), 'aad')
    expect(fromUtf8(await aesGcmDecrypt(await importAesKey(kekBytes), iv, ct, 'aad'))).toBe('x')
  })

  it('FR-AUTH-01: NFKC normalisation', async () => {
    const a = await deriveFromPasswordUnchecked('ﬁ', salt, 1000) // ligature fi
    const b = await deriveFromPasswordUnchecked('fi', salt, 1000)
    expect(a.authKey).toEqual(b.authKey)
  })

  it('FR-AUTH-10: recovery derivation matches independent HKDF', async () => {
    const r = randomBytes(32)
    const { recoveryAuth, recoveryKek } = await deriveFromRecovery(r)
    expect(recoveryAuth).toEqual(new Uint8Array(hkdfSync('sha256', r, new Uint8Array(0), 'amanah/v1/recovery-auth', 32)))
    expect(recoveryKek.extractable).toBe(false)
  })
})

describe('aead', () => {
  it('INV-02: round trip, fresh IV, and failures on wrong key/AAD/tamper', async () => {
    const key = await importAesKey(randomBytes(32))
    const a = await aesGcmEncrypt(key, utf8('hello'), 'ctx')
    const b = await aesGcmEncrypt(key, utf8('hello'), 'ctx')
    expect(a.iv).toHaveLength(12)
    expect(a.iv).not.toEqual(b.iv)
    expect(a.ct).toHaveLength(5 + 16)
    expect(fromUtf8(await aesGcmDecrypt(key, a.iv, a.ct, 'ctx'))).toBe('hello')
    const other = await importAesKey(randomBytes(32))
    await expect(aesGcmDecrypt(other, a.iv, a.ct, 'ctx')).rejects.toThrow('decrypt_failed')
    await expect(aesGcmDecrypt(key, a.iv, a.ct, 'other')).rejects.toThrow('decrypt_failed')
    const t = new Uint8Array(a.ct)
    t[0] ^= 1
    await expect(aesGcmDecrypt(key, a.iv, t, 'ctx')).rejects.toBeInstanceOf(CryptoError)
  })
})

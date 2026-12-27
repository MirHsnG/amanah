// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  add,
  b64uDecode,
  b64uEncode,
  createLinkSecrets,
  CryptoError,
  decodeShare,
  deriveLinkAccess,
  div,
  encodeShare,
  mul,
  parseFragment,
  quickAccessHash,
  quickAccessToken,
  randomBytes,
  sha256,
  shamirCombine,
  shamirSplit,
  unwrapLinkKey,
} from '..'

describe('links', () => {
  it('FR-LNK-01: link without password round trip', async () => {
    const fk = randomBytes(32)
    const s = await createLinkSecrets(fk, 'file1')
    expect(s.hasPassword).toBe(false)
    expect(s.linkSalt).toBeUndefined()
    const secret = parseFragment(`#k=${s.fragment}`)!
    const { accessToken, linkKey } = await deriveLinkAccess(secret)
    expect(b64uEncode(await sha256(b64uDecode(accessToken)))).toBe(s.accessHash)
    expect(await unwrapLinkKey(linkKey, s.wrapIv, s.wrappedKey, 'file1')).toEqual(fk)
    await expect(unwrapLinkKey(linkKey, s.wrapIv, s.wrappedKey, 'file2')).rejects.toThrow(CryptoError)
  })

  it('FR-LNK-03: password link; wrong password gives other token and unwrap fails', async () => {
    const fk = randomBytes(32)
    const s = await createLinkSecrets(fk, 'file1', 'hunter2')
    expect(s.hasPassword).toBe(true)
    const salt = b64uDecode(s.linkSalt!)
    const good = await deriveLinkAccess(s.linkSecret, 'hunter2', salt)
    expect(b64uEncode(await sha256(b64uDecode(good.accessToken)))).toBe(s.accessHash)
    expect(await unwrapLinkKey(good.linkKey, s.wrapIv, s.wrappedKey, 'file1')).toEqual(fk)
    const bad = await deriveLinkAccess(s.linkSecret, 'hunter3', salt)
    expect(bad.accessToken).not.toBe(good.accessToken)
    await expect(unwrapLinkKey(bad.linkKey, s.wrapIv, s.wrappedKey, 'file1')).rejects.toThrow(CryptoError)
  }, 30_000)

  it('FR-LNK-06: quick access token deterministic', async () => {
    const fk = randomBytes(32)
    expect(await quickAccessToken(fk)).toBe(await quickAccessToken(fk))
    expect(await quickAccessHash(fk)).toBe(b64uEncode(await sha256(b64uDecode(await quickAccessToken(fk)))))
    expect(await quickAccessToken(randomBytes(32))).not.toBe(await quickAccessToken(fk))
  })

  it('FR-LNK-01: parseFragment rejects malformed input', () => {
    expect(parseFragment('')).toBeNull()
    expect(parseFragment('#k=abc')).toBeNull()
    expect(parseFragment('#x=' + b64uEncode(randomBytes(32)))).toBeNull()
  })
})

describe('shamir', () => {
  it('FR-APR-01: GF(2^8) identities', () => {
    expect(mul(0x57, 0x83)).toBe(0xc1) // FIPS-197 example
    for (let a = 1; a < 256; a++) {
      expect(mul(a, 1)).toBe(a)
      expect(div(mul(a, 0x53), 0x53)).toBe(a)
      expect(mul(a, div(1, a))).toBe(1)
      expect(add(a, a)).toBe(0)
    }
    expect(() => div(1, 0)).toThrow(CryptoError)
  })

  it('FR-APR-01: any 2 of 3 and all 3 reconstruct', () => {
    const key = randomBytes(32)
    const [a, b, c] = shamirSplit(key)
    for (const pair of [[a, b], [a, c], [b, c], [c, a], [a, b, c]]) {
      expect(shamirCombine(pair)).toEqual(key)
    }
    expect(() => shamirCombine([a])).toThrow(CryptoError)
    expect(() => shamirCombine([a, a])).toThrow(CryptoError)
  })

  it('FR-APR-01: round trip over 1000 random keys with share encoding', () => {
    for (let i = 0; i < 1000; i++) {
      const key = randomBytes(32)
      const shares = shamirSplit(key).map(encodeShare)
      expect(shares[0]).toHaveLength(33)
      expect(shamirCombine([decodeShare(shares[2]), decodeShare(shares[0])])).toEqual(key)
    }
  })

  it('FR-APR-02: one share reveals nothing (coefficient -> secret is a bijection)', () => {
    // With t=2, y = s + a*x. For a fixed share (x=1, y), each coefficient a gives
    // exactly one secret s = y - a, so all 256 secrets are equally likely.
    const x = 1
    const y = 0xa7
    const secrets = new Set<number>()
    for (let a = 0; a < 256; a++) secrets.add(add(y, mul(a, x)))
    expect(secrets.size).toBe(256)
    // Same for another x.
    const s2 = new Set<number>()
    for (let a = 0; a < 256; a++) s2.add(add(y, mul(a, 3)))
    expect(s2.size).toBe(256)
  })
})

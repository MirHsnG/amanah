// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { randomBytes } from '../encoding'
import { RSA_PARAMS } from '../keys'
import { unwrapShare, wrapShare, wrapKey } from '../wrap'

describe('share wrapping', () => {
  it('FR-APR-01: wrapShare/unwrapShare round trip and length checks', async () => {
    // 2048-bit keeps the test fast; the OAEP parameters are the same.
    const pair = await crypto.subtle.generateKey({ ...RSA_PARAMS, modulusLength: 2048 }, false, ['encrypt', 'decrypt'])
    const share = randomBytes(33)
    share[0] = 2
    const wrapped = await wrapShare(pair.publicKey, share)
    expect(await unwrapShare(pair.privateKey, wrapped)).toEqual(share)
    // Wrong lengths are refused both ways.
    await expect(wrapShare(pair.publicKey, randomBytes(32))).rejects.toThrow()
    await expect(unwrapShare(pair.privateKey, await wrapKey(pair.publicKey, randomBytes(32)))).rejects.toThrow()
    await expect(unwrapShare(pair.privateKey, randomBytes(wrapped.length))).rejects.toThrow()
  }, 30_000)
})

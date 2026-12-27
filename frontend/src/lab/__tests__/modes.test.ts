// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { randomBytes } from '../../crypto'
import { bitDiff, blockHex, encryptEcb, encryptGcm } from '../modes'

describe('ECB vs GCM', () => {
  it('FR-LAB-02: ECB leaks equal blocks, GCM does not', async () => {
    const key = randomBytes(32)
    const data = new Uint8Array(32).fill(0x41) // two identical 16-byte blocks
    const ecb = await encryptEcb(key, data)
    const gcm = await encryptGcm(key, data)
    expect(ecb.length).toBe(32)
    expect(gcm.length).toBe(32)
    expect(blockHex(ecb, 0)).toBe(blockHex(ecb, 1))
    expect(blockHex(gcm, 0)).not.toBe(blockHex(gcm, 1))
  })

  it('FR-LAB-02: bitDiff counts differing bits', () => {
    expect(bitDiff(new Uint8Array([0xff, 0]), new Uint8Array([0x0f, 1]))).toBe(5)
  })
})

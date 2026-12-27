/**
 * ECB vs GCM image demo (FR-LAB-02). ECB encrypts equal 16-byte blocks to equal
 * ciphertext, so the picture's outline survives; GCM (a counter mode with a
 * random IV) turns the same pixels into noise.
 */
import { aesEcbEncryptBlocks, aesGcmEncrypt, importAesKey } from '../crypto'

export async function encryptEcb(keyRaw: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return (await aesEcbEncryptBlocks(keyRaw, data)).slice(0, data.length)
}

export async function encryptGcm(keyRaw: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const { ct } = await aesGcmEncrypt(await importAesKey(keyRaw), data, 'amanah/lab/ecb-vs-gcm')
  return ct.slice(0, data.length) // drop the 16-byte tag so it fits the image again
}

export function blockHex(data: Uint8Array, index: number): string {
  return Array.from(data.slice(index * 16, index * 16 + 16), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Ciphertext bytes as opaque pixels: alpha forced to 255 so noise is visible. */
export function toPixels(bytes: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(bytes.length)
  px.set(bytes)
  for (let i = 3; i < px.length; i += 4) px[i] = 255
  return px
}

/** Number of differing bits between two equal-length byte arrays (avalanche demo). */
export function bitDiff(a: Uint8Array, b: Uint8Array): number {
  let n = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = a[i] ^ b[i]
    while (x) {
      n += x & 1
      x >>= 1
    }
  }
  return n
}

export function letterCounts(text: string): number[] {
  const c = new Array<number>(26).fill(0)
  for (const ch of text.toUpperCase()) {
    const k = ch.charCodeAt(0) - 65
    if (k >= 0 && k < 26) c[k]++
  }
  return c
}

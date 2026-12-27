/** AES-256-GCM with a fresh IV and an AAD on every call (SDS 5). */
import { CryptoError } from './errors'
import { buf, randomBytes, utf8 } from './encoding'

export async function importAesKey(raw: Uint8Array, extractable = false): Promise<CryptoKey> {
  if (raw.length !== 32) throw new CryptoError('bad_key', 'AES key must be 32 bytes')
  return crypto.subtle.importKey('raw', buf(raw), { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt'])
}

/**
 * A new random 12-byte IV per call: reusing an IV under the same key breaks GCM.
 * The AAD binds the ciphertext to its slot so it cannot be swapped elsewhere.
 */
export async function aesGcmEncrypt(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad: string,
): Promise<{ iv: Uint8Array<ArrayBuffer>; ct: Uint8Array<ArrayBuffer> }> {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8(aad), tagLength: 128 },
    key,
    buf(plaintext),
  )
  return { iv, ct: new Uint8Array(ct) }
}

/** Fails closed: wrong key, wrong AAD or any tampering gives the same error. */
export async function aesGcmDecrypt(
  key: CryptoKey,
  iv: Uint8Array,
  ct: Uint8Array,
  aad: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (iv.length !== 12) throw new CryptoError('decrypt_failed')
  try {
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: buf(iv), additionalData: utf8(aad), tagLength: 128 },
      key,
      buf(ct),
    )
    return new Uint8Array(pt)
  } catch {
    throw new CryptoError('decrypt_failed')
  }
}

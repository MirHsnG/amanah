/** File key wrapping and folder names (SDS 5.5). */
import { hood } from '../hood/logger'
import { aesGcmDecrypt, aesGcmEncrypt } from './aead'
import { CryptoError } from './errors'
import { b64uDecode, b64uEncode, buf, fromUtf8, utf8 } from './encoding'
import type { EncBlob } from './keys'

/**
 * File keys are raw bytes in memory because they must be re-wrapped for each
 * recipient. They are never stored anywhere.
 */
export async function wrapKey(publicEnc: CryptoKey, fileKey: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  if (fileKey.length !== 32) throw new CryptoError('bad_key', 'file key must be 32 bytes')
  const start = performance.now()
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicEnc, buf(fileKey)))
  hood.step('Wrapped file key with RSA-OAEP-SHA256', `${wrapped.length} bytes`, Math.round(performance.now() - start))
  return wrapped
}

export async function unwrapKey(privEnc: CryptoKey, wrapped: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const start = performance.now()
  let key: Uint8Array<ArrayBuffer>
  try {
    key = new Uint8Array(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privEnc, buf(wrapped)))
  } catch {
    throw new CryptoError('unwrap_failed')
  }
  if (key.length !== 32) throw new CryptoError('unwrap_failed')
  hood.step('Unwrapped file key with RSA-OAEP', '32-byte key', Math.round(performance.now() - start))
  return key
}

const folderAad = (folderId: string) => `amanah/v1/folder/${folderId}`

export async function encryptFolderName(vaultKey: CryptoKey, folderId: string, name: string): Promise<EncBlob> {
  const { iv, ct } = await aesGcmEncrypt(vaultKey, utf8(name), folderAad(folderId))
  hood.step('Encrypted folder name with the vault key')
  return { iv: b64uEncode(iv), ct: b64uEncode(ct) }
}

export async function decryptFolderName(vaultKey: CryptoKey, folderId: string, blob: EncBlob): Promise<string> {
  const pt = await aesGcmDecrypt(vaultKey, b64uDecode(blob.iv), b64uDecode(blob.ct), folderAad(folderId))
  return fromUtf8(pt)
}

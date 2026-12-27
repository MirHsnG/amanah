/** File content and metadata encryption (SDS 5.4). */
import { hood } from '../hood/logger'
import { aesGcmDecrypt, aesGcmEncrypt, importAesKey } from './aead'
import { CryptoError } from './errors'
import { fromUtf8, randomBytes, utf8 } from './encoding'

export interface FileMeta {
  name: string
  type: string
  size: number
}

export const contentAad = (fileId: string, versionId: string) => `amanah/v1/file/${fileId}/${versionId}`
export const metaAad = (fileId: string, versionId: string) => `amanah/v1/meta/${fileId}/${versionId}`

export async function encryptFile(
  plaintext: Uint8Array,
  meta: FileMeta,
  fileId: string,
  versionId: string,
  fileKey?: Uint8Array,
) {
  const start = performance.now()
  const keyBytes = fileKey ?? randomBytes(32)
  const key = await importAesKey(keyBytes)
  // Both AADs carry file and version id, so a ciphertext cannot be replayed into another file or version.
  const content = await aesGcmEncrypt(key, plaintext, contentAad(fileId, versionId))
  const metaJson = JSON.stringify({ name: meta.name, type: meta.type, size: meta.size })
  const m = await aesGcmEncrypt(key, utf8(metaJson), metaAad(fileId, versionId))
  hood.step(
    'Encrypted file with AES-256-GCM',
    `${plaintext.length} bytes -> ${content.ct.length} bytes (incl. 16-byte tag), name and type encrypted too`,
    Math.round(performance.now() - start),
  )
  return { fileKey: keyBytes, contentCt: content.ct, contentIv: content.iv, metaCt: m.ct, metaIv: m.iv }
}

export async function decryptContent(
  fileKey: Uint8Array,
  contentIv: Uint8Array,
  contentCt: Uint8Array,
  fileId: string,
  versionId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const start = performance.now()
  const key = await importAesKey(fileKey)
  const pt = await aesGcmDecrypt(key, contentIv, contentCt, contentAad(fileId, versionId))
  hood.step('Decrypted file with AES-256-GCM', `${pt.length} bytes, tag verified`, Math.round(performance.now() - start))
  return pt
}

export async function decryptMeta(
  fileKey: Uint8Array,
  metaIv: Uint8Array,
  metaCt: Uint8Array,
  fileId: string,
  versionId: string,
): Promise<FileMeta> {
  const key = await importAesKey(fileKey)
  const pt = await aesGcmDecrypt(key, metaIv, metaCt, metaAad(fileId, versionId))
  let obj: unknown
  try {
    obj = JSON.parse(fromUtf8(pt))
  } catch {
    throw new CryptoError('bad_meta')
  }
  const o = obj as Record<string, unknown>
  if (
    !o ||
    typeof o !== 'object' ||
    typeof o.name !== 'string' ||
    o.name.length > 255 ||
    typeof o.type !== 'string' ||
    typeof o.size !== 'number' ||
    !Number.isInteger(o.size) ||
    o.size < 0
  ) {
    throw new CryptoError('bad_meta')
  }
  hood.step('Decrypted file name and type')
  return { name: o.name, type: o.type, size: o.size }
}

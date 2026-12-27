/** Rename = new encrypted metadata for the current version, re-signed by the owner (SDS 5.6). */
import { aesGcmEncrypt, b64uDecode, b64uEncode, importAesKey, metaAad, signManifest, unwrapKey, utf8, type FileMeta, type UnlockedKeys } from '../crypto'
import type { FileVersion } from '../api/files'
import { renameManifest } from './manifest'

export async function buildRename(
  fileId: string,
  wrappedKey: string,
  version: FileVersion,
  oldMeta: FileMeta,
  newName: string,
  keys: UnlockedKeys,
  meId: string,
) {
  const fileKey = await unwrapKey(keys.privEnc, b64uDecode(wrappedKey))
  try {
    const key = await importAesKey(fileKey)
    // Same JSON layout as the upload, bound to the same file and version id by the AAD.
    const json = JSON.stringify({ name: newName, type: oldMeta.type, size: oldMeta.size })
    const { iv, ct } = await aesGcmEncrypt(key, utf8(json), metaAad(fileId, version.id))
    const manifest = await renameManifest(fileId, version.id, meId, version.content_sha256, ct)
    const signature = await signManifest(keys.privSign, manifest)
    return { meta_iv: b64uEncode(iv), meta_ct: b64uEncode(ct), signature: b64uEncode(signature) }
  } finally {
    fileKey.fill(0)
  }
}

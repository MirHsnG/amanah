/** Rename = new encrypted metadata for the current version, re-signed by the owner (SDS 5.6). */
import {
  aesGcmEncrypt,
  b64uDecode,
  b64uEncode,
  buildManifest,
  decryptMeta,
  importAesKey,
  metaAad,
  signManifest,
  unwrapKey,
  utf8,
  type UnlockedKeys,
} from '../crypto'
import { hood } from '../hood/logger'
import type { FileDetails, FileVersion, PublicKeys } from '../api/files'
import { checkVersionSignature, REASON_TEXT } from './download'
import type { PinStore } from './pins'

export interface RenameDeps {
  getFile(fileId: string): Promise<FileDetails>
  getBlob(fileId: string, versionId: string): Promise<Uint8Array<ArrayBuffer>>
  getPublicKeys(userId: string): Promise<PublicKeys>
  renameFile(fileId: string, body: RenameBody): Promise<FileVersion>
  pins: PinStore
}

export interface RenameBody {
  meta_iv: string
  meta_ct: string
  signature: string
  key_epoch: number
}

/**
 * Fetch fresh details (our cached wrapped key may predate a rotation), verify
 * the current version's existing signature so we never re-sign altered bytes,
 * then encrypt the new name and sign the new manifest.
 */
export async function buildRename(fileId: string, newName: string, keys: UnlockedKeys, meId: string, deps: Omit<RenameDeps, 'renameFile'>): Promise<RenameBody> {
  const file = await deps.getFile(fileId)
  const version = file.current_version
  const contentCt = await deps.getBlob(fileId, version.id)
  const check = await checkVersionSignature(fileId, version, contentCt, deps)
  if (!check.ok) throw new Error(`Rename blocked: ${REASON_TEXT[check.reason]}`)
  hood.step('Verified the current signature before re-signing', `signed by ${check.signer.name}`)

  const fileKey = await unwrapKey(keys.privEnc, b64uDecode(file.my_wrapped_key))
  try {
    const oldMeta = await decryptMeta(fileKey, b64uDecode(version.meta_iv), b64uDecode(version.meta_ct), fileId, version.id)
    const key = await importAesKey(fileKey)
    // Same JSON layout as the upload, bound to the same file and version id by the AAD.
    const json = JSON.stringify({ name: newName, type: oldMeta.type, size: oldMeta.size })
    const { iv, ct } = await aesGcmEncrypt(key, utf8(json), metaAad(fileId, version.id))
    const manifest = await buildManifest(fileId, version.id, meId, contentCt, ct)
    const signature = await signManifest(keys.privSign, manifest)
    return { meta_iv: b64uEncode(iv), meta_ct: b64uEncode(ct), signature: b64uEncode(signature), key_epoch: file.key_epoch }
  } finally {
    fileKey.fill(0)
  }
}

export async function renameFile(fileId: string, newName: string, keys: UnlockedKeys, meId: string, deps: RenameDeps): Promise<FileVersion> {
  return deps.renameFile(fileId, await buildRename(fileId, newName, keys, meId, deps))
}

/**
 * Upload pipeline (WORKFLOW 6.1, SDS 5.4-5.6): check type, encrypt, wrap the
 * file key for ourselves, sign the manifest, then send only ciphertext.
 */
import {
  b64uEncode,
  buildManifest,
  detectType,
  encryptFile,
  newUuid,
  signManifest,
  stripMetadata,
  unwrapKey,
  b64uDecode,
  wrapKey,
  type UnlockedKeys,
} from '../crypto'
import { hood } from '../hood/logger'
import { formatBytes } from '../lib/format'
import type { FileDetails, FileRow, FileVersion, UploadMeta, VersionMeta } from '../api/files'

export const MAX_FILE_BYTES = 50 * 1024 * 1024

export type UploadStage = 'Queued' | 'Checking' | 'Encrypting' | 'Signing' | 'Uploading' | 'Done' | 'Error'

export interface UploadDeps {
  uploadFile(meta: UploadMeta, blob: Uint8Array<ArrayBuffer>): Promise<FileRow>
  uploadVersion(fileId: string, meta: VersionMeta, blob: Uint8Array<ArrayBuffer>): Promise<FileVersion>
  getFile(fileId: string): Promise<FileDetails>
}

export interface UploadOptions {
  folderId: string | null
  classification: UploadMeta['classification']
  stripMeta: boolean
  onStage?: (stage: UploadStage, note?: string) => void
}

export class UploadRefused extends Error {}

const STRIPPABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])

/** Read and check one file; returns the bytes that will be encrypted. */
async function prepare(file: File, stripMeta: boolean, onStage?: UploadOptions['onStage']) {
  onStage?.('Checking')
  if (file.size > MAX_FILE_BYTES) throw new UploadRefused(`Too large: the limit is ${formatBytes(MAX_FILE_BYTES)}`)
  let bytes = new Uint8Array(await file.arrayBuffer())
  // Allowlisted extension AND matching signature (FR-FILE-03, D-22).
  const check = detectType(bytes, file.name)
  if (!check.ok) throw new UploadRefused(check.reason ?? 'File type not allowed')
  let note: string | undefined = check.warning
  if (stripMeta && STRIPPABLE.has(file.type)) {
    const res = await stripMetadata(file)
    if (res.stripped) bytes = res.bytes
    note = [check.warning, res.note].filter(Boolean).join(' ')
  }
  return { bytes, note }
}

/** Encrypt, wrap, sign and upload a new file. The file key is wiped afterwards. */
export async function uploadNewFile(file: File, keys: UnlockedKeys, meId: string, opts: UploadOptions, deps: Pick<UploadDeps, 'uploadFile'>) {
  const { bytes, note } = await prepare(file, opts.stripMeta, opts.onStage)
  const fileId = newUuid()
  const versionId = newUuid()
  opts.onStage?.('Encrypting', note)
  const enc = await encryptFile(bytes, { name: file.name, type: file.type, size: bytes.length }, fileId, versionId)
  try {
    // Only our own public key can open this copy of the file key.
    const wrapped = await wrapKey(keys.pubEnc, enc.fileKey)
    opts.onStage?.('Signing')
    const manifest = await buildManifest(fileId, versionId, meId, enc.contentCt, enc.metaCt)
    const signature = await signManifest(keys.privSign, manifest)
    opts.onStage?.('Uploading')
    const row = await deps.uploadFile(
      {
        file_id: fileId,
        version_id: versionId,
        folder_id: opts.folderId,
        classification: opts.classification,
        content_iv: b64uEncode(enc.contentIv),
        meta_iv: b64uEncode(enc.metaIv),
        meta_ct: b64uEncode(enc.metaCt),
        wrapped_key: b64uEncode(wrapped),
        signature: b64uEncode(signature),
      },
      enc.contentCt,
    )
    hood.step(`Uploaded ${formatBytes(enc.contentCt.length)} of ciphertext`, 'server never saw plaintext, file name or key')
    opts.onStage?.('Done')
    return row
  } finally {
    enc.fileKey.fill(0)
  }
}

/** New version of an existing file: same file key (unwrapped from our copy), new version id, signed by us. */
export async function uploadNewVersion(
  file: File,
  row: Pick<FileRow, 'id'>,
  keys: UnlockedKeys,
  meId: string,
  opts: Omit<UploadOptions, 'folderId' | 'classification'>,
  deps: Pick<UploadDeps, 'uploadVersion' | 'getFile'>,
) {
  const { bytes, note } = await prepare(file, opts.stripMeta, opts.onStage)
  const versionId = newUuid()
  opts.onStage?.('Encrypting', note)
  // Fresh details: a key rotation since the list loaded would make our cached
  // wrapped key stale. The epoch lets the server refuse a race (409 stale_epoch).
  const fresh = await deps.getFile(row.id)
  const fileKey = await unwrapKey(keys.privEnc, b64uDecode(fresh.my_wrapped_key))
  try {
    const enc = await encryptFile(bytes, { name: file.name, type: file.type, size: bytes.length }, row.id, versionId, fileKey)
    opts.onStage?.('Signing')
    const manifest = await buildManifest(row.id, versionId, meId, enc.contentCt, enc.metaCt)
    const signature = await signManifest(keys.privSign, manifest)
    opts.onStage?.('Uploading')
    const v = await deps.uploadVersion(
      row.id,
      {
        version_id: versionId,
        key_epoch: fresh.key_epoch,
        content_iv: b64uEncode(enc.contentIv),
        meta_iv: b64uEncode(enc.metaIv),
        meta_ct: b64uEncode(enc.metaCt),
        signature: b64uEncode(signature),
      },
      enc.contentCt,
    )
    hood.step(`Uploaded ${formatBytes(enc.contentCt.length)} of ciphertext (new version)`, 'server never saw plaintext')
    opts.onStage?.('Done')
    return v
  } finally {
    fileKey.fill(0)
  }
}

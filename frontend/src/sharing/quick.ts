/**
 * Quick Share (SDS 5.7, FR-LNK-06): no account. A fresh file key encrypts the
 * file; the key itself becomes the URL fragment, and the server stores only
 * SHA-256 of a token derived from it, so it can gate downloads without the key.
 */
import { b64uEncode, encryptFile, newUuid, quickAccessHash, type FileMeta } from '../crypto'
import type { QuickMeta } from '../api/public'
import { buildShareUrl } from './url'

export const QUICK_MAX_BYTES = 10 * 1024 * 1024

export interface QuickOptions {
  expiresInHours: number
  maxDownloads: number
}

export async function createQuickShare(
  bytes: Uint8Array,
  meta: FileMeta,
  opts: QuickOptions,
  origin: string,
  createQuick: (meta: QuickMeta, blob: Uint8Array<ArrayBuffer>) => Promise<{ id: string; expires_at: string }>,
): Promise<{ id: string; expiresAt: string; url: string }> {
  const fileId = newUuid()
  const versionId = newUuid()
  const enc = await encryptFile(bytes, meta, fileId, versionId)
  try {
    const res = await createQuick(
      {
        file_id: fileId,
        version_id: versionId,
        content_iv: b64uEncode(enc.contentIv),
        meta_iv: b64uEncode(enc.metaIv),
        meta_ct: b64uEncode(enc.metaCt),
        access_hash: await quickAccessHash(enc.fileKey),
        expires_in_hours: opts.expiresInHours,
        max_downloads: opts.maxDownloads,
      },
      enc.contentCt,
    )
    return { id: res.id, expiresAt: res.expires_at, url: buildShareUrl(origin, res.id, b64uEncode(enc.fileKey)) }
  } finally {
    enc.fileKey.fill(0)
  }
}

/**
 * Manifest bytes from hashes the server already stores (SDS 5.6). Used on
 * rename: the owner re-signs a new meta_ct without downloading the content, so
 * the content hash comes from version.content_sha256 instead of the bytes.
 * The output must be byte-identical to crypto buildManifest().
 */
import { b64uEncode, sha256, utf8 } from '../crypto'

export function manifestFromHashes(
  fileId: string,
  versionId: string,
  signerId: string,
  contentSha256: string,
  metaSha256: string,
): Uint8Array<ArrayBuffer> {
  return utf8(['amanah/v1/manifest', fileId, versionId, signerId, contentSha256, metaSha256].join('\n'))
}

/** Rename manifest: stored content hash plus the hash of the freshly encrypted metadata. */
export async function renameManifest(
  fileId: string,
  versionId: string,
  signerId: string,
  contentSha256: string,
  newMetaCt: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  return manifestFromHashes(fileId, versionId, signerId, contentSha256, b64uEncode(await sha256(newMetaCt)))
}

/**
 * One-time download of a Restricted file after 2-of-3 approval (FR-APR-05).
 * Two approvers re-wrapped their shares for me; I rebuild the key, then the
 * normal verified-download pipeline checks the signature and the GCM tag.
 */
import { b64uDecode, decryptContent, decryptMeta, type FileMeta } from '../crypto'
import { hood } from '../hood/logger'
import type { Grant } from '../api/restricted'
import type { PublicKeys } from '../api/files'
import type { PinStore } from '../files/pins'
import { checkVersionSignature, REASON_TEXT, type IntegrityReason } from '../files/download'
import { combineGrantShares } from './shares'

export interface GrantDeps {
  getGrant(requestId: string): Promise<Grant>
  getBlob(fileId: string, versionId: string): Promise<Uint8Array<ArrayBuffer>>
  getPublicKeys(userId: string): Promise<PublicKeys>
  reportIntegrityFailure(fileId: string, versionId: string, reason: string): Promise<void>
  pins: PinStore
}

/** Verification failed: nothing is returned, and the failure was reported (INV-06). */
export class GrantIntegrityError extends Error {
  constructor(
    public reason: IntegrityReason,
    public reported: boolean,
  ) {
    super(REASON_TEXT[reason])
  }
}

async function blocked(deps: GrantDeps, fileId: string, versionId: string, reason: IntegrityReason): Promise<never> {
  hood.step('Download blocked', reason)
  const report = reason !== 'signer_deleted'
  if (report) {
    try {
      await deps.reportIntegrityFailure(fileId, versionId, reason)
    } catch {
      // Best effort; the download stays blocked either way.
    }
  }
  throw new GrantIntegrityError(reason, report)
}

export async function openGrant(requestId: string, privEnc: CryptoKey, deps: GrantDeps): Promise<{ bytes: Uint8Array<ArrayBuffer>; meta: FileMeta; signer: string }> {
  const g = await deps.getGrant(requestId)
  const key = await combineGrantShares(privEnc, g.shares)
  try {
    const v = g.version
    const ct = await deps.getBlob(g.file_id, v.id)
    const sig = await checkVersionSignature(g.file_id, v, ct, deps)
    if (!sig.ok) return await blocked(deps, g.file_id, v.id, sig.reason)
    hood.step('Signature verified', `signed by ${sig.signer.name}`)
    let bytes: Uint8Array<ArrayBuffer>
    let meta: FileMeta
    try {
      bytes = await decryptContent(key, b64uDecode(v.content_iv), ct, g.file_id, v.id)
      meta = await decryptMeta(key, b64uDecode(v.meta_iv), b64uDecode(v.meta_ct), g.file_id, v.id)
    } catch {
      return await blocked(deps, g.file_id, v.id, 'decrypt_failed')
    }
    return { bytes, meta, signer: sig.signer.name }
  } finally {
    key.fill(0)
  }
}

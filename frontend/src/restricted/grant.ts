/**
 * One-time download of a Restricted file after 2-of-3 approval (FR-APR-05).
 * Two approvers re-wrapped their shares for me; I rebuild the key, then the
 * normal verified-download pipeline checks the signature and the GCM tag.
 */
import { b64uDecode, buildManifest, decryptContent, decryptMeta, fingerprint, importPublicSign, verifyManifest, type FileMeta } from '../crypto'
import { hood } from '../hood/logger'
import type { Grant } from '../api/restricted'
import type { PublicKeys } from '../api/files'
import type { PinStore } from '../files/pins'
import { combineGrantShares } from './shares'

export interface GrantDeps {
  getGrant(requestId: string): Promise<Grant>
  getBlob(fileId: string, versionId: string): Promise<Uint8Array<ArrayBuffer>>
  getPublicKeys(userId: string): Promise<PublicKeys>
  pins: PinStore
}

export async function openGrant(requestId: string, privEnc: CryptoKey, deps: GrantDeps): Promise<{ bytes: Uint8Array<ArrayBuffer>; meta: FileMeta; signer: string }> {
  const g = await deps.getGrant(requestId)
  const key = await combineGrantShares(privEnc, g.shares)
  try {
    const v = g.version
    const ct = await deps.getBlob(g.file_id, v.id)
    const pk = await deps.getPublicKeys(v.signer_id)
    if (pk.id !== v.signer_id) throw new Error('The signer of this file could not be identified.')
    const fp = await fingerprint(b64uDecode(pk.public_enc_key), b64uDecode(pk.public_sign_key))
    const pin = deps.pins.check(pk.id, fp)
    if (pin === 'changed') throw new Error("The signer's keys changed since you last verified them. Download blocked.")
    const manifest = await buildManifest(g.file_id, v.id, v.signer_id, ct, b64uDecode(v.meta_ct))
    const ok = await verifyManifest(await importPublicSign(b64uDecode(pk.public_sign_key)), manifest, b64uDecode(v.signature))
    if (!ok) throw new Error('The signature does not match the file. Download blocked.')
    if (pin === 'new') deps.pins.pin(pk.id, fp)
    hood.step('Signature verified', `signed by ${pk.name}`)
    const bytes = await decryptContent(key, b64uDecode(v.content_iv), ct, g.file_id, v.id)
    const meta = await decryptMeta(key, b64uDecode(v.meta_iv), b64uDecode(v.meta_ct), g.file_id, v.id)
    return { bytes, meta, signer: pk.name }
  } finally {
    key.fill(0)
  }
}

/**
 * Key rotation (SDS 5.9, FR-SHR-07). After someone loses access they may still
 * hold the old file key, so the owner's browser re-encrypts every version under
 * a brand-new key and re-wraps it only for the people being kept. The server
 * swaps everything in one transaction and revokes all links.
 */
import {
  b64uDecode,
  b64uEncode,
  buildManifest,
  decryptContent,
  decryptMeta,
  encryptFile,
  importPublicEnc,
  randomBytes,
  signManifest,
  unwrapKey,
  wrapKey,
} from '../crypto'
import { hood } from '../hood/logger'
import type { FileDetails, PublicKeys } from '../api/files'
import type { RotateBlob, RotateMeta } from '../api/restricted'
import type { PinStore } from '../files/pins'
import { checkVersionSignature, REASON_TEXT } from '../files/download'
import { recipientFingerprint } from '../sharing/people'
import { splitForApprovers } from './shares'

export interface RotateDeps {
  getFile(fileId: string): Promise<FileDetails>
  getBlob(fileId: string, versionId: string): Promise<Uint8Array<ArrayBuffer>>
  getPublicKeys(userId: string): Promise<PublicKeys>
  rotate(fileId: string, meta: RotateMeta, blobs: RotateBlob[]): Promise<{ ok: boolean; key_epoch: number }>
  pins: PinStore
}

export interface RotateInput {
  fileId: string
  /** My user id: I become the signer of every re-encrypted version. */
  me: string
  /** Recipient user ids that keep access (ignored for Restricted files). */
  keep: string[]
  keys: { privEnc: CryptoKey; privSign: CryptoKey; pubEnc: CryptoKey }
}

interface Approver {
  user: { id: string }
  x: number
}

/** Fetch someone's public keys and refuse if they differ from the pinned ones. */
async function pinnedKeys(deps: RotateDeps, userId: string): Promise<PublicKeys> {
  const pk = await deps.getPublicKeys(userId)
  if (pk.id !== userId) throw new Error('The server returned keys for the wrong person.')
  // A swapped key must not silently receive the new file key or a share of it.
  const fp = await recipientFingerprint(pk)
  if (deps.pins.check(userId, fp) === 'changed') throw new Error(`${pk.name}'s keys changed since you verified them. Rotation stopped; remove them or verify again.`)
  return pk
}

async function wrapFor(deps: RotateDeps, userId: string, fileKey: Uint8Array): Promise<string> {
  const pk = await pinnedKeys(deps, userId)
  const pub = await importPublicEnc(b64uDecode(pk.public_enc_key))
  return b64uEncode(await wrapKey(pub, fileKey))
}

/** Build the full rotation payload without sending it. */
export async function buildRotation(input: RotateInput, deps: RotateDeps): Promise<{ meta: RotateMeta; blobs: RotateBlob[] }> {
  const file = await deps.getFile(input.fileId)
  const restricted = file.classification === 'restricted'
  const oldKey = await unwrapKey(input.keys.privEnc, b64uDecode(file.my_wrapped_key))
  // A fresh random key: nothing derived from the old one, so an old copy is useless.
  const newKey = randomBytes(32)
  hood.step('Generated a new random 256-bit file key', `rotating from key epoch ${file.key_epoch}`)
  try {
    const versions: RotateMeta['versions'] = []
    const blobs: RotateBlob[] = []
    for (const v of file.versions) {
      const ct = await deps.getBlob(file.id, v.id)
      // Never re-sign under my name a version whose current signature fails.
      const check = await checkVersionSignature(file.id, v, ct, deps)
      if (!check.ok) throw new Error(`Rotation stopped: version ${v.version_no} failed verification. ${REASON_TEXT[check.reason]}`)
      const plain = await decryptContent(oldKey, b64uDecode(v.content_iv), ct, file.id, v.id)
      const meta = await decryptMeta(oldKey, b64uDecode(v.meta_iv), b64uDecode(v.meta_ct), file.id, v.id)
      // Same file and version ids in the AAD, new key and new IVs.
      const enc = await encryptFile(plain, meta, file.id, v.id, newKey)
      plain.fill(0)
      const manifest = await buildManifest(file.id, v.id, input.me, enc.contentCt, enc.metaCt)
      const sig = await signManifest(input.keys.privSign, manifest)
      hood.step(`Re-encrypted and re-signed version ${v.version_no}`, 'ECDSA P-256 signature over the new manifest')
      versions.push({
        version_id: v.id,
        content_iv: b64uEncode(enc.contentIv),
        meta_iv: b64uEncode(enc.metaIv),
        meta_ct: b64uEncode(enc.metaCt),
        signature: b64uEncode(sig),
      })
      blobs.push({ versionId: v.id, ct: enc.contentCt })
    }

    const wrapped_keys = [{ user_id: input.me, wrapped_key: b64uEncode(await wrapKey(input.keys.pubEnc, newKey)) }]
    if (!restricted) {
      for (const uid of new Set(input.keep)) {
        if (uid === input.me) continue
        wrapped_keys.push({ user_id: uid, wrapped_key: await wrapFor(deps, uid, newKey) })
      }
    }
    hood.step(`Wrapped the new key for ${wrapped_keys.length} ${wrapped_keys.length === 1 ? 'person' : 'people'}`)

    const meta: RotateMeta = { key_epoch: file.key_epoch, versions, wrapped_keys }
    if (restricted) {
      // The approvers' old shares rebuild the OLD key, so they get a new split.
      const approvers = ((file.approvers ?? []) as Approver[]).slice().sort((a, b) => a.x - b.x)
      const pks = await Promise.all(approvers.map((a) => pinnedKeys(deps, a.user.id)))
      meta.approver_shares = await splitForApprovers(newKey, pks)
    }
    return { meta, blobs }
  } finally {
    oldKey.fill(0)
    newKey.fill(0)
  }
}

export async function rotateFileKey(input: RotateInput, deps: RotateDeps): Promise<number> {
  const { meta, blobs } = await buildRotation(input, deps)
  const res = await deps.rotate(input.fileId, meta, blobs)
  hood.step('Server swapped all versions atomically', `key epoch now ${res.key_epoch}; links revoked, old wrapped keys deleted`)
  return res.key_epoch
}

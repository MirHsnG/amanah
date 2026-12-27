/**
 * Share with a person (SDS 5.5, FR-SHR-01..03). The file key is unwrapped with
 * our private key and re-wrapped with the recipient's public key, entirely in
 * the browser. Before that, the recipient's key fingerprint is checked against
 * our trust-on-first-use pins so a swapped key on the server is caught.
 */
import { b64uDecode, b64uEncode, fingerprint, importPublicEnc, unwrapKey, wrapKey } from '../crypto'
import { hood } from '../hood/logger'
import type { PublicKeys } from '../api/files'
import type { CreateShare, Share, ShareRole } from '../api/sharing'
import type { PinCheck, PinStore } from '../files/pins'

export class ShareBlocked extends Error {}

export async function recipientFingerprint(pk: Pick<PublicKeys, 'public_enc_key' | 'public_sign_key'>): Promise<string> {
  return fingerprint(b64uDecode(pk.public_enc_key), b64uDecode(pk.public_sign_key))
}

export async function checkRecipient(pk: PublicKeys, pins: PinStore): Promise<{ fingerprint: string; pin: PinCheck }> {
  const fp = await recipientFingerprint(pk)
  return { fingerprint: fp, pin: pins.check(pk.id, fp) }
}

/** A changed key always blocks; a new key needs the user's "I verified it". */
export function shareAllowed(pin: PinCheck, verified: boolean): boolean {
  if (pin === 'changed') return false
  return pin === 'match' || verified
}

export interface ShareInput {
  fileId: string
  myWrappedKey: string
  recipient: PublicKeys
  verified: boolean
  role: ShareRole
  expiresAt?: string
  maxDownloads?: number
  allowReshare: boolean
}

export interface ShareDeps {
  createShare(fileId: string, body: CreateShare): Promise<Share>
  pins: PinStore
}

export async function shareWithPerson(input: ShareInput, privEnc: CryptoKey, deps: ShareDeps): Promise<Share> {
  // Recompute here rather than trusting what the UI showed earlier.
  const { fingerprint: fp, pin } = await checkRecipient(input.recipient, deps.pins)
  if (pin === 'changed') throw new ShareBlocked(`${input.recipient.name}'s keys changed since you last verified them. Sharing is blocked.`)
  if (!shareAllowed(pin, input.verified)) throw new ShareBlocked('Confirm you verified the fingerprint first.')

  const fileKey = await unwrapKey(privEnc, b64uDecode(input.myWrappedKey))
  try {
    // Only the recipient's private key can open this copy (RSA-OAEP-3072).
    const pub = await importPublicEnc(b64uDecode(input.recipient.public_enc_key))
    const wrapped = await wrapKey(pub, fileKey)
    hood.step('Wrapped file key for recipient', `RSA-OAEP with ${input.recipient.name}'s public key`)
    const share = await deps.createShare(input.fileId, {
      recipient_id: input.recipient.id,
      role: input.role,
      wrapped_key: b64uEncode(wrapped),
      expires_at: input.expiresAt,
      max_downloads: input.maxDownloads,
      allow_reshare: input.allowReshare,
    })
    if (pin === 'new') deps.pins.pin(input.recipient.id, fp)
    return share
  } finally {
    fileKey.fill(0)
  }
}

/**
 * Approver side of a 2-of-3 request (FR-APR-04, D-14). Before my share is
 * re-wrapped for the requester, the requester's public keys are checked
 * against my trust-on-first-use pins: a key the server swapped would otherwise
 * receive my share. Changed blocks; new needs my explicit "I verified it".
 */
import type { AccessRequestDetail } from '../api/restricted'
import type { PinCheck, PinStore } from '../files/pins'
import { recipientFingerprint } from '../sharing/people'
import { rewrapShare } from './shares'

export class ApprovalBlocked extends Error {}

export interface RequesterCheck {
  fingerprint: string
  pin: PinCheck
}

export async function checkRequester(detail: AccessRequestDetail, pins: PinStore): Promise<RequesterCheck> {
  const enc = detail.requester_public_enc_key
  const sign = detail.requester_public_sign_key
  if (!enc || !sign) throw new ApprovalBlocked("The requester's public keys are missing.")
  const fp = await recipientFingerprint({ public_enc_key: enc, public_sign_key: sign })
  return { fingerprint: fp, pin: pins.check(detail.requester.id, fp) }
}

/** Pure decision: a changed key always blocks; a new key needs "I verified it". */
export function approveAllowed(pin: PinCheck, verified: boolean): boolean {
  if (pin === 'changed') return false
  return pin === 'match' || verified
}

export interface ApproveDeps {
  approve(requestId: string, rewrapped: string): Promise<unknown>
  pins: PinStore
}

/** Re-check the pin (do not trust what the UI showed), re-wrap, send, then pin. */
export async function approveWithPinCheck(detail: AccessRequestDetail, privEnc: CryptoKey, verified: boolean, deps: ApproveDeps): Promise<void> {
  if (!detail.my_share) throw new ApprovalBlocked('You no longer hold a share for this file.')
  const { fingerprint, pin } = await checkRequester(detail, deps.pins)
  if (pin === 'changed') throw new ApprovalBlocked(`${detail.requester.name}'s keys changed since you last verified them. Approval is blocked.`)
  if (!approveAllowed(pin, verified)) throw new ApprovalBlocked("Confirm you verified the requester's fingerprint first.")
  const rewrapped = await rewrapShare(privEnc, detail.my_share.wrapped_share, detail.requester_public_enc_key!)
  await deps.approve(detail.id, rewrapped)
  if (pin === 'new') deps.pins.pin(detail.requester.id, fingerprint)
}

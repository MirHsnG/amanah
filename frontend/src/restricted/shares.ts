/**
 * Shamir shares for Restricted files (SDS 5.8, FR-APR-*). The file key is split
 * 2-of-3 and each 33-byte share (x || y) is wrapped with RSA-OAEP for one
 * approver, so no single approver (and not the server) can rebuild the key.
 */
import {
  b64uDecode,
  b64uEncode,
  buf,
  CryptoError,
  decodeShare,
  encodeShare,
  importPublicEnc,
  shamirCombine,
  shamirSplit,
  unwrapKey,
} from '../crypto'
import { hood } from '../hood/logger'
import type { ApproverShare } from '../api/restricted'

/** Shares are 33 bytes, so wrapKey (which insists on a 32-byte file key) cannot carry them. */
export async function wrapShareBytes(publicEnc: CryptoKey, share: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicEnc, buf(share)))
}

export async function unwrapShareBytes(privEnc: CryptoKey, wrapped: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privEnc, buf(wrapped)))
  } catch {
    throw new CryptoError('unwrap_failed')
  }
}

export interface ApproverKey {
  id: string
  public_enc_key: string
}

/** Split a file key over exactly three approvers; share i goes to approver i (x = i + 1). */
export async function splitForApprovers(fileKey: Uint8Array, approvers: ApproverKey[]): Promise<ApproverShare[]> {
  if (approvers.length !== 3 || new Set(approvers.map((a) => a.id)).size !== 3) throw new Error('Pick three different approvers.')
  const shares = shamirSplit(fileKey, 3, 2)
  try {
    const out: ApproverShare[] = []
    for (let i = 0; i < 3; i++) {
      const pub = await importPublicEnc(b64uDecode(approvers[i].public_enc_key))
      const bytes = encodeShare(shares[i])
      out.push({ user_id: approvers[i].id, x: shares[i].x, wrapped_share: b64uEncode(await wrapShareBytes(pub, bytes)) })
      bytes.fill(0)
    }
    hood.step('Wrapped each Shamir share for its approver', 'RSA-OAEP, one share per approver')
    return out
  } finally {
    for (const s of shares) s.y.fill(0)
  }
}

/** Approver side: open my share and re-wrap the same bytes for the requester. */
export async function rewrapShare(privEnc: CryptoKey, wrappedShare: string, requesterPublicEnc: string): Promise<string> {
  const bytes = await unwrapShareBytes(privEnc, b64uDecode(wrappedShare))
  try {
    decodeShare(bytes) // sanity check: a malformed share is refused, not forwarded
    const pub = await importPublicEnc(b64uDecode(requesterPublicEnc))
    const out = b64uEncode(await wrapShareBytes(pub, bytes))
    hood.step('Re-wrapped my key share for the requester', 'share opened and re-encrypted in this browser only')
    return out
  } finally {
    bytes.fill(0)
  }
}

/** Requester side: two re-wrapped shares -> the file key (FR-APR-05). */
export async function combineGrantShares(privEnc: CryptoKey, shares: { x: number; rewrapped_share: string }[]): Promise<Uint8Array<ArrayBuffer>> {
  if (shares.length < 2) throw new CryptoError('not_enough_shares')
  const decoded = []
  for (const s of shares.slice(0, 2)) {
    const share = decodeShare(await unwrapShareBytes(privEnc, b64uDecode(s.rewrapped_share)))
    // The x inside the ciphertext must match the label the server sent.
    if (share.x !== s.x) throw new CryptoError('bad_shares')
    decoded.push(share)
  }
  const key = shamirCombine(decoded)
  for (const s of decoded) s.y.fill(0)
  if (key.length !== 32) throw new CryptoError('bad_shares')
  return key
}

/** The owner's own file key, for splitting. */
export function ownerFileKey(privEnc: CryptoKey, myWrappedKey: string): Promise<Uint8Array<ArrayBuffer>> {
  return unwrapKey(privEnc, b64uDecode(myWrappedKey))
}

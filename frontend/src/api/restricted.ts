/**
 * Classification, key rotation, 2-of-3 approvals and account privacy endpoints
 * (SDS 9.2, 9.4, 9.8). Shares and keys only travel RSA-OAEP wrapped.
 */
import { apiJson } from './client'
import type { FileVersion, UserRef } from './files'
import type { Classification } from '../components/ClassificationBadge'

const id = encodeURIComponent

export interface ApproverShare {
  user_id: string
  x: number
  wrapped_share: string
}

export interface RotatedVersion {
  version_id: string
  content_iv: string
  meta_iv: string
  meta_ct: string
  signature: string
}

export interface RotateMeta {
  key_epoch: number
  versions: RotatedVersion[]
  wrapped_keys: { user_id: string; wrapped_key: string }[]
  approver_shares?: ApproverShare[]
}

export interface RotateBlob {
  versionId: string
  ct: Uint8Array<ArrayBuffer>
}

export const setClassification = (fileId: string, classification: Classification, approvers?: ApproverShare[]) =>
  apiJson<{ ok: boolean; classification: Classification }>(`/files/${id(fileId)}/classification`, {
    method: 'PUT',
    body: approvers ? { classification, approvers } : { classification },
  })

export function rotateFile(fileId: string, meta: RotateMeta, blobs: RotateBlob[]) {
  const form = new FormData()
  form.append('meta', JSON.stringify(meta))
  // The server matches each blob to its version by the part's filename.
  for (const b of blobs) form.append('blobs', new Blob([b.ct], { type: 'application/octet-stream' }), b.versionId)
  return apiJson<{ ok: boolean; key_epoch: number }>(`/files/${id(fileId)}/rotate`, { form })
}

export type RequestStatus = 'pending' | 'approved' | 'denied' | 'used' | 'expired'

export interface AccessRequest {
  id: string
  file_id: string
  owner: UserRef | null
  requester: UserRef
  reason: string
  status: RequestStatus
  approvals: number
  denials: number
  my_vote: 'approve' | 'deny' | null
  created_at: string
  decided_at: string | null
  grant_expires_at: string | null
}

export interface AccessRequestDetail extends AccessRequest {
  my_share?: { x: number; wrapped_share: string }
  requester_public_enc_key?: string | null
  requester_public_sign_key?: string | null
}

export interface Grant {
  file_id: string
  shares: { x: number; rewrapped_share: string }[]
  version: FileVersion
  signer: UserRef
  grant_expires_at: string | null
}

export type Box = 'waiting' | 'mine' | 'history'

export const requestAccess = (fileId: string, reason: string) =>
  apiJson<AccessRequest>(`/files/${id(fileId)}/access-requests`, { body: { reason } })
export const listApprovals = (box: Box) => apiJson<AccessRequest[]>('/approvals', { query: { box } })
export const getRequest = (requestId: string) => apiJson<AccessRequestDetail>(`/access-requests/${id(requestId)}`)
export const approveRequest = (requestId: string, rewrapped_share: string) =>
  apiJson<AccessRequest>(`/access-requests/${id(requestId)}/approve`, { body: { rewrapped_share } })
export const denyRequest = (requestId: string) => apiJson<AccessRequest>(`/access-requests/${id(requestId)}/deny`, { method: 'POST' })
export const getGrant = (requestId: string) => apiJson<Grant>(`/access-requests/${id(requestId)}/grant`)

export interface AccountExport {
  format: string
  exported_at: string
  profile: unknown
  folders: unknown[]
  files: { id: string; classification: string; folder_id: string | null; created_at: string; deleted_at: string | null; versions: { id: string; version_no: number; size: number }[] }[]
  shares_given: unknown[]
  shares_received: unknown[]
  links: unknown[]
  activity: unknown[]
}

export const exportAccount = () => apiJson<AccountExport>('/account/export')
export const deleteAccount = (auth_key: string, code: string) => apiJson<void>('/account', { method: 'DELETE', body: { auth_key, code } })

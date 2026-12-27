/**
 * Shares, links and recipient lookup (SDS 9.5, 9.6). Every value sent here is
 * public or wrapped: the file key travels only as RSA-OAEP or AES-GCM ciphertext.
 */
import { apiJson } from './client'
import type { PublicKeys, UserRef } from './files'

export type ShareRole = 'viewer' | 'editor'
export type LinkStatus = 'active' | 'expired' | 'revoked' | 'exhausted'

export interface Share {
  id: string
  file_id: string
  recipient: UserRef
  role: ShareRole | 'owner'
  expires_at: string | null
  max_downloads: number | null
  downloads: number
  allow_reshare: boolean
  granted_by: string
  valid: boolean
  created_at: string
}

export interface CreateShare {
  recipient_id: string
  role: ShareRole
  wrapped_key: string
  expires_at?: string
  max_downloads?: number
  allow_reshare: boolean
}

export interface UpdateShare {
  role?: ShareRole
  expires_at?: string
  clear_expiry?: boolean
  max_downloads?: number
  allow_reshare?: boolean
}

export interface ShareLink {
  id: string
  file_id: string
  kind: string
  has_password: boolean
  expires_at: string
  max_downloads: number | null
  downloads: number
  one_time: boolean
  status: LinkStatus
  created_at: string
}

export interface CreateLink {
  wrapped_key: string
  wrap_iv: string
  link_salt?: string
  has_password: boolean
  access_hash: string
  expires_at: string
  max_downloads?: number
  one_time: boolean
}

const id = encodeURIComponent

export const lookupUser = (email: string) => apiJson<PublicKeys>('/users/lookup', { query: { email } })
export const listShares = (fileId: string) => apiJson<Share[]>(`/files/${id(fileId)}/shares`)
export const createShare = (fileId: string, body: CreateShare) => apiJson<Share>(`/files/${id(fileId)}/shares`, { body })
export const updateShare = (shareId: string, body: UpdateShare) =>
  apiJson<Share>(`/shares/${id(shareId)}`, { method: 'PATCH', body })
export const deleteShare = (shareId: string) =>
  apiJson<{ ok: boolean; rotate_suggested?: boolean }>(`/shares/${id(shareId)}`, { method: 'DELETE' })

export const createLink = (fileId: string, body: CreateLink) => apiJson<ShareLink>(`/files/${id(fileId)}/links`, { body })
export const listLinks = () => apiJson<ShareLink[]>('/links')
export const extendLink = (linkId: string, expiresAt: string) =>
  apiJson<ShareLink>(`/links/${id(linkId)}`, { method: 'PATCH', body: { expires_at: expiresAt } })
export const revokeLink = (linkId: string) => apiJson<unknown>(`/links/${id(linkId)}`, { method: 'DELETE' })

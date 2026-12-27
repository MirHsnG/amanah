/**
 * Files and folders API (SDS 9.4). The server only ever sees ciphertext,
 * wrapped keys and signatures; every value here is either public or encrypted.
 */
import { apiBlob, apiJson } from './client'
import type { EncBlob } from '../crypto'
import type { Classification } from '../components/ClassificationBadge'

export type Scope = 'mine' | 'shared' | 'trash'
export type FileRole = 'owner' | 'editor' | 'viewer'

export interface UserRef {
  id: string
  name: string
  email: string
}

export interface FileVersion {
  id: string
  version_no: number
  uploader_id: string
  signer_id: string
  content_iv: string
  meta_iv: string
  meta_ct: string
  content_sha256: string
  meta_sha256: string
  signature: string
  blob_size: number
  created_at: string
}

export interface ShareInfo {
  id: string
  expires_at: string | null
  max_downloads: number | null
  downloads: number
  allow_reshare: boolean
  granted_by: UserRef | null
}

export interface FileRow {
  id: string
  owner: UserRef
  folder_id: string | null
  classification: Classification
  key_epoch: number
  is_canary: boolean
  created_at: string
  updated_at: string
  deleted_at: string | null
  my_role: FileRole
  my_wrapped_key: string
  share_count: number
  link_count: number
  current_version: FileVersion
  share?: ShareInfo | null
}

export interface ShareEntry {
  id: string
  recipient: UserRef
  role: FileRole
  expires_at: string | null
  max_downloads: number | null
  downloads: number
  allow_reshare: boolean
  valid: boolean
  created_at: string
}

export interface LinkEntry {
  id: string
  expires_at: string | null
  downloads: number
  max_downloads: number | null
  has_password: boolean
  one_time: boolean
  active: boolean
}

export interface FileDetails extends FileRow {
  versions: FileVersion[]
  signers: Record<string, UserRef>
  shares?: ShareEntry[]
  links?: LinkEntry[]
  approvers?: unknown[]
}

export interface Folder {
  id: string
  parent_id: string | null
  name_ct: EncBlob
  created_at: string
}

export interface PublicKeys extends UserRef {
  public_enc_key: string
  public_sign_key: string
}

export interface UploadMeta {
  file_id: string
  version_id: string
  folder_id: string | null
  classification: 'public' | 'internal' | 'confidential'
  content_iv: string
  meta_iv: string
  meta_ct: string
  wrapped_key: string
  signature: string
}

export interface VersionMeta {
  version_id: string
  /** The file's current key epoch; a mismatch is refused with 409 stale_epoch. */
  key_epoch: number
  content_iv: string
  meta_iv: string
  meta_ct: string
  signature: string
}

const f = (id: string) => `/files/${encodeURIComponent(id)}`

function multipart(meta: object, blob: Uint8Array<ArrayBuffer>): FormData {
  const form = new FormData()
  form.append('meta', JSON.stringify(meta))
  form.append('blob', new Blob([blob], { type: 'application/octet-stream' }), 'blob')
  return form
}

export const listFiles = (scope: Scope, folderId?: string | null) =>
  apiJson<FileRow[]>('/files', {
    query: { scope, folder_id: folderId === undefined ? undefined : folderId === null ? 'root' : folderId },
  })
export const getUsage = () => apiJson<{ used: number; quota: number }>('/files/usage')
export const getFile = (id: string) => apiJson<FileDetails>(f(id))
export const uploadFile = (meta: UploadMeta, blob: Uint8Array<ArrayBuffer>) =>
  apiJson<FileRow>('/files', { form: multipart(meta, blob) })
export const uploadVersion = (id: string, meta: VersionMeta, blob: Uint8Array<ArrayBuffer>) =>
  apiJson<FileVersion>(`${f(id)}/versions`, { form: multipart(meta, blob) })
export const moveFile = (id: string, folderId: string | null) =>
  apiJson<unknown>(f(id), { method: 'PATCH', body: { folder_id: folderId } })
export const renameFile = (id: string, body: { meta_iv: string; meta_ct: string; signature: string; key_epoch: number }) =>
  apiJson<FileVersion>(`${f(id)}/meta`, { method: 'PUT', body })
export async function getBlob(id: string, versionId: string): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await apiBlob(`${f(id)}/versions/${encodeURIComponent(versionId)}/blob`)
  return new Uint8Array(await blob.arrayBuffer())
}
export const reportIntegrityFailure = (id: string, versionId: string, reason: string) =>
  apiJson<void>(`${f(id)}/integrity-failure`, { body: { version_id: versionId, reason: reason.slice(0, 100) } })
export const trashFile = (id: string) => apiJson<void>(f(id), { method: 'DELETE' })
export const restoreFile = (id: string) => apiJson<void>(`${f(id)}/restore`, { method: 'POST' })
export const deletePermanent = (id: string) => apiJson<void>(`${f(id)}/permanent`, { method: 'DELETE' })
export const removeShare = (shareId: string) => apiJson<void>(`/shares/${encodeURIComponent(shareId)}`, { method: 'DELETE' })

export const listFolders = () => apiJson<Folder[]>('/folders')
export const createFolder = (body: { id: string; parent_id: string | null; name_ct: EncBlob }) =>
  apiJson<Folder>('/folders', { body })
export const updateFolder = (id: string, body: { name_ct?: EncBlob; parent_id?: string; move_to_root?: boolean }) =>
  apiJson<Folder>(`/folders/${encodeURIComponent(id)}`, { method: 'PATCH', body })
export const deleteFolder = (id: string) => apiJson<void>(`/folders/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const getPublicKeys = (userId: string) => apiJson<PublicKeys>(`/users/${encodeURIComponent(userId)}/public-keys`)

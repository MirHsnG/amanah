/**
 * Public share endpoints (SDS 9.7). They work without a session. The access
 * token is derived from the link secret; the secret itself never leaves the
 * browser (it lives in the URL fragment).
 */
import { apiBlob, apiJson } from './client'

export interface LinkInfo {
  /** link = share link (link token, optional password); quick = quick share (fragment is the file key). */
  kind: 'link' | 'quick'
  has_password: boolean
  link_salt: string | null
}

export interface OpenedShare {
  kind: 'link' | 'quick'
  file_id: string
  version_id: string
  wrapped_key: string | null
  wrap_iv: string | null
  meta_ct: string
  meta_iv: string
  content_iv: string
  content_sha256: string
  meta_sha256: string
  signature: string | null
  signer: { id: string; name: string; public_sign_key: string } | null
  size: number
  expires_at: string
  downloads_left: number | null
}

export interface QuickMeta {
  file_id: string
  version_id: string
  content_iv: string
  meta_iv: string
  meta_ct: string
  access_hash: string
  expires_in_hours: number
  max_downloads: number
}

const p = (linkId: string) => `/public/links/${encodeURIComponent(linkId)}`

export const linkInfo = (linkId: string) => apiJson<LinkInfo>(`${p(linkId)}/info`, { quiet401: true })
export const openLink = (linkId: string, accessToken: string) =>
  apiJson<OpenedShare>(`${p(linkId)}/open`, { body: { access_token: accessToken }, quiet401: true })
export async function downloadLink(linkId: string, accessToken: string): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await apiBlob(`${p(linkId)}/download`, { body: { access_token: accessToken }, quiet401: true })
  return new Uint8Array(await blob.arrayBuffer())
}
export const reportLinkIntegrity = (linkId: string, accessToken: string, reason: string) =>
  apiJson<void>(`${p(linkId)}/integrity-failure`, { body: { access_token: accessToken, reason: reason.slice(0, 100) }, quiet401: true })

export function createQuick(meta: QuickMeta, blob: Uint8Array<ArrayBuffer>) {
  const form = new FormData()
  form.append('meta', JSON.stringify(meta))
  form.append('blob', new Blob([blob], { type: 'application/octet-stream' }), 'blob')
  return apiJson<{ id: string; expires_at: string }>('/public/quick', { form, quiet401: true })
}

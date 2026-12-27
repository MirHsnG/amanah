/**
 * Admin API (SDS 9.9, 10). Admin endpoints never return keys, ciphertext or
 * encrypted metadata (INV-10); everything here is counts, labels and hashes.
 */
import { apiJson, readCookie, CSRF_COOKIE } from './client'
import type { UploadMeta } from './files'

export interface AdminStats {
  users: number
  files: number
  storage_bytes: number
  active_links: number
  failed_signins_24h: number
  locked_accounts: number
  integrity_failures: number
  canary_alerts: number
  audit_entries: number
  signins_7d: { date: string; success: number; failed: number }[]
}

export interface AdminUser {
  id: string
  name: string
  email: string
  role: 'user' | 'admin'
  status: string
  totp_enabled: boolean
  locked: boolean
  last_login_at: string | null
  created_at: string
  file_count: number
  storage_bytes: number
}

export interface AdminFile {
  id: string
  name: string
  classification: string
  size: number
  created_at: string
  deleted: boolean
  content: string
}

export interface AuditEntry {
  seq: number
  ts: string
  event: string
  actor_label: string | null
  actor_id: string | null
  ip: string | null
  device: string | null
  target_type: string | null
  target_id: string | null
  details: unknown
  hash: string
}

export interface AuditPage {
  total: number
  page: number
  page_size: number
  head_hash: string
  entries: AuditEntry[]
}

export interface AuditFilters {
  event?: string
  actor?: string
  from?: string
  to?: string
  page?: number
}

export interface VerifyResult {
  ok: boolean
  checked: number
  first_bad_seq: number | null
  reason: string | null
  head_hash: string
}

export interface Alert {
  id: string
  severity: 'info' | 'warning' | 'high'
  kind: string
  message: string
  ref_id: string | null
  user: { id: string; name: string; email: string } | null
  created_at: string
}

export interface LabState {
  users: Record<'admin' | 'alice' | 'bob' | 'carol' | 'mallory' | 'victim', string>
  lab_file_id: string
  lab_version_id: string
  report_file_id: string
  blob_tampered: boolean
  signature_forged: boolean
  audit_tampered_seq: number | null
}

export interface RawRows {
  table: string
  columns: string[]
  /** One object per row, keyed by column name (values truncated by the server). */
  rows: Record<string, unknown>[]
}

const u = (id: string) => `/admin/users/${encodeURIComponent(id)}`

export const getStats = () => apiJson<AdminStats>('/admin/stats')
export const listUsers = () => apiJson<AdminUser[]>('/admin/users')
export const updateUser = (id: string, body: { role?: 'user' | 'admin'; locked?: boolean }) =>
  apiJson<unknown>(u(id), { method: 'PATCH', body })
export const signOutUser = (id: string) => apiJson<unknown>(`${u(id)}/signout`, { method: 'POST' })
export const deleteUser = (id: string) => apiJson<unknown>(u(id), { method: 'DELETE' })
export const userFiles = (id: string) => apiJson<AdminFile[]>(`${u(id)}/files`)
export const getAudit = (f: AuditFilters) => apiJson<AuditPage>('/admin/audit', { query: { ...f } })
export const verifyAudit = () => apiJson<VerifyResult>('/admin/audit/verify', { method: 'POST' })
export const listAlerts = () => apiJson<Alert[]>('/admin/alerts')

export function plantCanary(meta: UploadMeta, blob: Uint8Array<ArrayBuffer>) {
  const form = new FormData()
  form.append('meta', JSON.stringify(meta))
  form.append('blob', new Blob([blob], { type: 'application/octet-stream' }), 'blob')
  return apiJson<{ id: string }>('/admin/canaries', { form })
}

export const labState = () => apiJson<LabState>('/admin/lab/state')
export const labTamperBlob = () =>
  apiJson<{ file_id: string; version_id: string; offset: number; flipped_bit: number }>('/admin/lab/tamper-blob', { method: 'POST' })
export const labForgeSignature = () =>
  apiJson<{ file_id: string; version_id: string; signed_by: string }>('/admin/lab/forge-signature', { method: 'POST' })
/** `already` is set when the row was already altered by an earlier run. */
export interface TamperResult {
  seq: number
  changed?: string[]
  already?: boolean
}

export const labTamperAudit = () => apiJson<TamperResult>('/admin/lab/tamper-audit', { method: 'POST' })
export const labRestore = () => apiJson<{ ok: boolean }>('/admin/lab/restore', { method: 'POST' })
export const labRawRows = (table: 'users' | 'files' | 'file_versions') =>
  apiJson<RawRows>('/admin/lab/raw-rows', { query: { table } })

export interface ProbeResult {
  status: number
  text: string
}

/**
 * Raw request for the Attack Lab: returns the status instead of throwing, so an
 * attack can show exactly what the server answered. It never triggers the
 * global sign-out handler. `omitCookies` sends the request with no session.
 */
export async function probe(
  method: string,
  path: string,
  body?: unknown,
  omitCookies = false,
): Promise<ProbeResult> {
  const headers: Record<string, string> = {}
  if (method !== 'GET') headers['X-CSRF-Token'] = readCookie(CSRF_COOKIE) ?? ''
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  try {
    const res = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: omitCookies ? 'omit' : 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, text: text.slice(0, 300) }
  } catch {
    return { status: 0, text: 'network error' }
  }
}

import { apiBlob, apiJson } from './client'
import type {
  ActivityEntry,
  Alert,
  DeviceSession,
  KekBlobs,
  PublicUser,
  RecoveryBlobs,
  SecurityScore,
  SettingsData,
  SigninEntry,
  User,
  Vault,
} from './types'

export const listSessions = () => apiJson<DeviceSession[]>('/account/sessions')
export const revokeSession = (id: string) => apiJson<void>(`/account/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const revokeOtherSessions = () => apiJson<void>('/account/sessions/revoke-others', { method: 'POST' })

export type ChangePasswordBody = KekBlobs & {
  auth_key: string
  code: string
  salt: string
  iterations: number
  new_auth_key: string
  password_score: number
}
export const changePassword = (body: ChangePasswordBody) => apiJson<{ user: User; vault: Vault }>('/account/password', { body })

export type RecoveryKeyBody = RecoveryBlobs & { code: string; recovery_auth: string }
export const replaceRecoveryKey = (body: RecoveryKeyBody) => apiJson<void>('/account/recovery-key', { body })

export const regenerateBackupCodes = (code: string) =>
  apiJson<{ backup_codes: string[] }>('/account/backup-codes', { body: { code } })

export const totpResetStart = (auth_key: string, code: string) =>
  apiJson<{ otpauth_uri: string }>('/account/totp/reset/start', { body: { auth_key, code } })
export const totpResetComplete = (code: string) => apiJson<void>('/account/totp/reset/complete', { body: { code } })

export const listSignins = () => apiJson<SigninEntry[]>('/account/signins')
export const disownSignin = (seq: number) => apiJson<void>(`/account/signins/${seq}/not-me`, { method: 'POST' })

export const securityScore = () => apiJson<SecurityScore>('/account/security-score')

export const listAlerts = () => apiJson<Alert[]>('/account/alerts')
export const ackAlert = (id: string) => apiJson<void>(`/account/alerts/${encodeURIComponent(id)}/ack`, { method: 'POST' })

export interface ActivityFilter {
  event?: string
  from?: string
  to?: string
}
export const listActivity = (f: ActivityFilter) =>
  apiJson<ActivityEntry[]>('/account/activity', { query: { ...f, format: 'json' } })
export const exportActivityCsv = (f: ActivityFilter) => apiBlob('/account/activity', { query: { ...f, format: 'csv' } })

export const getSettings = () => apiJson<SettingsData>('/account/settings')
export const putSettings = (body: SettingsData) => apiJson<SettingsData>('/account/settings', { method: 'PUT', body })

export const lookupUser = (email: string) => apiJson<PublicUser>('/users/lookup', { query: { email } })
export const publicKeys = (id: string) => apiJson<PublicUser>(`/users/${encodeURIComponent(id)}/public-keys`)

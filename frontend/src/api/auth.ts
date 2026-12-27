import { apiJson } from './client'
import type { CodeOrBackup, KekBlobs, LoginResult, RegisterBody, SessionInfo, User, Vault, VaultRecovery } from './types'

export const prelogin = (email: string) =>
  apiJson<{ salt: string; iterations: number }>('/auth/prelogin', { body: { email } })

export const register = (body: RegisterBody) => apiJson<{ otpauth_uri: string }>('/auth/register', { body })

export const registerVerify = (code: string) =>
  apiJson<{ user: User; vault: Vault; backup_codes: string[] }>('/auth/register/verify', { body: { code } })

export const login = (email: string, auth_key: string) => apiJson<LoginResult>('/auth/login', { body: { email, auth_key } })

export const loginTotp = (body: CodeOrBackup) => apiJson<SessionInfo>('/auth/login/totp', { body })

export const recoverStart = (email: string, recovery_auth: string) =>
  apiJson<{ vault_recovery: VaultRecovery }>('/auth/recover/start', { body: { email, recovery_auth } })

export type RecoverCompleteBody = CodeOrBackup &
  KekBlobs & { salt: string; iterations: number; auth_key: string; password_score: number }

export const recoverComplete = (body: RecoverCompleteBody) => apiJson<SessionInfo>('/auth/recover/complete', { body })

export const me = () => apiJson<SessionInfo>('/auth/me', { quiet401: true })

export const logout = () => apiJson<void>('/auth/logout', { method: 'POST', quiet401: true })

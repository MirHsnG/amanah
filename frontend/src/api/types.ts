import type { EncBlob } from '../crypto'

export type Role = 'user' | 'admin'
export type Classification = 'public' | 'internal' | 'confidential'

export interface UserSettings {
  default_classification?: Classification
  default_link_expiry_days?: number
  idle_lock_minutes?: number
  security_emails?: boolean
  cookie_notice_ack?: boolean
}

export interface User {
  id: string
  email: string
  name: string
  role: Role
  status: string
  force_password_change: boolean
  recovery_confirmed: boolean
  created_at: string
  settings: UserSettings | null
}

export interface KekBlobs {
  priv_enc_by_kek: EncBlob
  priv_sign_by_kek: EncBlob
  vault_key_by_kek: EncBlob
}

export interface RecoveryBlobs {
  priv_enc_by_recovery: EncBlob
  priv_sign_by_recovery: EncBlob
  vault_key_by_recovery: EncBlob
}

export interface Vault extends KekBlobs {
  salt: string
  iterations: number
  public_enc_key: string
  public_sign_key: string
}

export interface VaultRecovery extends RecoveryBlobs {
  public_enc_key: string
  public_sign_key: string
}

export interface SessionInfo {
  user: User
  vault: Vault
}

export type CodeOrBackup = { code: string } | { backup_code: string }

export interface RegisterBody extends KekBlobs, RecoveryBlobs {
  name: string
  email: string
  salt: string
  iterations: number
  auth_key: string
  recovery_auth: string
  public_enc_key: string
  public_sign_key: string
  password_score: number
}

export type LoginResult = { next: 'totp' } | { next: 'register_totp'; otpauth_uri: string }

export interface DeviceSession {
  id: string
  device: string | null
  ip: string | null
  created_at: string
  last_seen_at: string
  current: boolean
}

export interface SigninEntry {
  seq: number
  ts: string
  event: string
  ip: string | null
  device: string | null
  details: Record<string, unknown> | null
}

export interface ScoreItem {
  id: string
  label: string
  ok: boolean
  weight: number
}

export interface SecurityScore {
  score: number
  items: ScoreItem[]
}

export interface Alert {
  id: string
  severity: string
  kind: string
  message: string
  created_at: string
  acknowledged: boolean
}

export interface ActivityEntry {
  seq: number
  ts: string
  event: string
  actor_label: string | null
  ip: string | null
  device: string | null
  target_type: string | null
  target_id: string | null
  details: Record<string, unknown> | null
}

export interface SettingsData extends UserSettings {
  name?: string
}

export interface PublicUser {
  id: string
  name: string
  email: string
  public_enc_key: string
  public_sign_key: string
}

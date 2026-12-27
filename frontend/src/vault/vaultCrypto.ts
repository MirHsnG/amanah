/**
 * Glue between server vault blobs and the crypto module. Raw private bytes only
 * exist inside these functions and are wiped before returning.
 */
import {
  b64uDecode,
  b64uEncode,
  decryptPrivateRaw,
  deriveFromPassword,
  deriveFromRecovery,
  encryptPrivate,
  fingerprint,
  importUnlocked,
  newRecoveryKey,
  newSalt,
  PBKDF2_ITERATIONS,
  type PrivateBlobs,
  type RawPrivate,
  type UnlockedKeys,
} from '../crypto'
import type { KekBlobs, RecoveryBlobs, Vault } from '../api/types'

export function kekBlobsOf(v: KekBlobs): PrivateBlobs {
  return { priv_enc: v.priv_enc_by_kek, priv_sign: v.priv_sign_by_kek, vault_key: v.vault_key_by_kek }
}

export function recoveryBlobsOf(v: RecoveryBlobs): PrivateBlobs {
  return { priv_enc: v.priv_enc_by_recovery, priv_sign: v.priv_sign_by_recovery, vault_key: v.vault_key_by_recovery }
}

export function toKekBlobs(b: PrivateBlobs): KekBlobs {
  return { priv_enc_by_kek: b.priv_enc, priv_sign_by_kek: b.priv_sign, vault_key_by_kek: b.vault_key }
}

export function toRecoveryBlobs(b: PrivateBlobs): RecoveryBlobs {
  return { priv_enc_by_recovery: b.priv_enc, priv_sign_by_recovery: b.priv_sign, vault_key_by_recovery: b.vault_key }
}

export function wipe(raw: RawPrivate) {
  raw.encPkcs8.fill(0)
  raw.signPkcs8.fill(0)
  raw.vaultKeyRaw.fill(0)
}

export interface Unlocked {
  keys: UnlockedKeys
  fingerprint: string
}

/** Turn raw private bytes into non-extractable CryptoKeys, then wipe the bytes. */
export async function importAndWipe(raw: RawPrivate, publicEnc: string, publicSign: string): Promise<Unlocked> {
  try {
    const encSpki = b64uDecode(publicEnc)
    const signSpki = b64uDecode(publicSign)
    const keys = await importUnlocked(raw, encSpki, signSpki)
    return { keys, fingerprint: await fingerprint(encSpki, signSpki) }
  } finally {
    wipe(raw)
  }
}

/** Decrypt the KEK-encrypted private blobs. AES-GCM fails if the KEK (password) is wrong. */
export async function openVault(kek: CryptoKey, vault: Vault): Promise<Unlocked> {
  const raw = await decryptPrivateRaw(kek, kekBlobsOf(vault))
  return importAndWipe(raw, vault.public_enc_key, vault.public_sign_key)
}

export async function deriveForVault(password: string, vault: Pick<Vault, 'salt' | 'iterations'>) {
  return deriveFromPassword(password, b64uDecode(vault.salt), vault.iterations)
}

/** Fresh salt + PBKDF2 for a new password, then re-encrypt raw private bytes under the new KEK. */
export async function rewrapForNewPassword(password: string, raw: RawPrivate) {
  const salt = newSalt()
  const { authKey, kek } = await deriveFromPassword(password, salt, PBKDF2_ITERATIONS)
  const blobs = await encryptPrivate(kek, raw)
  return {
    kek,
    salt: b64uEncode(salt),
    iterations: PBKDF2_ITERATIONS,
    auth_key: b64uEncode(authKey),
    ...toKekBlobs(blobs),
  }
}

/** A new recovery key and the private bytes encrypted under its KEK. */
export async function wrapForNewRecovery(raw: RawPrivate) {
  const recoveryKey = newRecoveryKey()
  const { recoveryAuth, recoveryKek } = await deriveFromRecovery(recoveryKey)
  const blobs = await encryptPrivate(recoveryKek, raw)
  return { recoveryKey, recovery_auth: b64uEncode(recoveryAuth), ...toRecoveryBlobs(blobs) }
}

/**
 * Re-derive from the current password and decrypt the raw private bytes, for
 * password change or recovery-key replacement. Caller must wipe(raw).
 */
export async function openRawWithPassword(password: string, vault: Vault): Promise<{ authKey: string; raw: RawPrivate }> {
  const { authKey, kek } = await deriveForVault(password, vault)
  try {
    const raw = await decryptPrivateRaw(kek, kekBlobsOf(vault))
    return { authKey: b64uEncode(authKey), raw }
  } catch {
    throw new Error('Current password is wrong.')
  }
}

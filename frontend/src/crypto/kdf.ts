/** Password and recovery key derivation (SDS 5.1, 5.2). */
import { hood } from '../hood/logger'
import { CryptoError } from './errors'
import { buf, crockfordDecode, crockfordEncode, randomBytes, utf8 } from './encoding'

export const PBKDF2_ITERATIONS = 600_000
const EMPTY_SALT = new Uint8Array(0)

/** HKDF-SHA256 to raw bytes. Salt is empty: the input is already uniformly random. */
export async function hkdfBytes(ikm: CryptoKey, info: string, length = 32): Promise<Uint8Array<ArrayBuffer>> {
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: EMPTY_SALT, info: utf8(info) },
    ikm,
    length * 8,
  )
  return new Uint8Array(bits)
}

/** HKDF-SHA256 to a non-extractable AES-GCM-256 key. */
export async function hkdfAesKey(ikm: CryptoKey, info: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: EMPTY_SALT, info: utf8(info) },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function importHkdf(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', buf(raw), 'HKDF', false, ['deriveBits', 'deriveKey'])
}

/** PBKDF2-HMAC-SHA256 to 32 bytes; password normalised with NFKC so the same text always gives the same key. */
export async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array<ArrayBuffer>> {
  const pw = await crypto.subtle.importKey('raw', utf8(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations },
    pw,
    256,
  )
  return new Uint8Array(bits)
}

/**
 * master -> two independent HKDF branches: authKey is sent to the server,
 * kek never leaves the browser. Knowing one says nothing about the other.
 */
export async function deriveFromPassword(
  password: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ authKey: Uint8Array<ArrayBuffer>; kek: CryptoKey }> {
  // The salt and iteration count come from the server (prelogin). A malicious
  // server could send iterations=1 to make the auth key cheap to brute-force,
  // so the browser refuses anything weaker than SDS 5.1.
  if (
    !Number.isInteger(iterations) ||
    iterations < PBKDF2_ITERATIONS ||
    iterations > MAX_ITERATIONS ||
    salt.length !== 16
  ) {
    throw new CryptoError('weak_kdf')
  }
  return deriveFromPasswordUnchecked(password, salt, iterations)
}

export const MAX_ITERATIONS = 2_000_000

/** Same derivation without the parameter floor. Tests only (fast iterations). */
export async function deriveFromPasswordUnchecked(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<{ authKey: Uint8Array<ArrayBuffer>; kek: CryptoKey }> {
  const start = performance.now()
  const master = await pbkdf2(password, salt, iterations)
  const masterKey = await importHkdf(master)
  master.fill(0)
  const authKey = await hkdfBytes(masterKey, 'amanah/v1/auth')
  const kek = await hkdfAesKey(masterKey, 'amanah/v1/kek')
  hood.step(
    `Derived keys with PBKDF2 (${iterations.toLocaleString('en-US')} iterations)`,
    'auth key (32 bytes, sent) and KEK (AES-256, stays in browser) via HKDF',
    Math.round(performance.now() - start),
  )
  return { authKey, kek }
}

export async function deriveFromRecovery(
  recovery: Uint8Array,
): Promise<{ recoveryAuth: Uint8Array<ArrayBuffer>; recoveryKek: CryptoKey }> {
  const start = performance.now()
  const ikm = await importHkdf(recovery)
  const recoveryAuth = await hkdfBytes(ikm, 'amanah/v1/recovery-auth')
  const recoveryKek = await hkdfAesKey(ikm, 'amanah/v1/recovery-kek')
  hood.step('Derived recovery keys with HKDF', 'recovery auth (32 bytes) and recovery KEK', Math.round(performance.now() - start))
  return { recoveryAuth, recoveryKek }
}

export function newSalt(): Uint8Array<ArrayBuffer> {
  return randomBytes(16)
}

export function newRecoveryKey(): Uint8Array<ArrayBuffer> {
  return randomBytes(32)
}

/** 32 bytes -> 52 Crockford base32 characters in groups of 4. */
export function formatRecoveryKey(bytes: Uint8Array): string {
  return crockfordEncode(bytes).match(/.{1,4}/g)!.join(' ')
}

export function parseRecoveryKey(str: string): Uint8Array<ArrayBuffer> {
  const clean = str.replace(/[\s-]/g, '')
  if (clean.length !== 52) throw new CryptoError('bad_recovery_key', 'recovery key must be 52 characters')
  const bytes = crockfordDecode(clean)
  if (bytes.length !== 32) throw new CryptoError('bad_recovery_key', 'recovery key must be 32 bytes')
  return bytes
}

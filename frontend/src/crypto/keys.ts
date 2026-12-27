/** User key pairs and vault key (SDS 5.3). */
import { hood } from '../hood/logger'
import { aesGcmDecrypt, aesGcmEncrypt, importAesKey } from './aead'
import { b64uDecode, b64uEncode, buf, randomBytes } from './encoding'

export const RSA_PARAMS: RsaHashedKeyGenParams = {
  name: 'RSA-OAEP',
  modulusLength: 3072,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
}
const RSA_IMPORT: RsaHashedImportParams = { name: 'RSA-OAEP', hash: 'SHA-256' }
const EC_PARAMS: EcKeyImportParams = { name: 'ECDSA', namedCurve: 'P-256' }

export const AAD_PRIV_ENC = 'amanah/v1/privkey/enc'
export const AAD_PRIV_SIGN = 'amanah/v1/privkey/sign'
export const AAD_PRIV_VAULT = 'amanah/v1/privkey/vault'

export interface EncBlob {
  iv: string
  ct: string
}

export interface PrivateBlobs {
  priv_enc: EncBlob
  priv_sign: EncBlob
  vault_key: EncBlob
}

export interface RawPrivate {
  encPkcs8: Uint8Array
  signPkcs8: Uint8Array
  vaultKeyRaw: Uint8Array
}

export interface UnlockedKeys {
  privEnc: CryptoKey
  privSign: CryptoKey
  vaultKey: CryptoKey
  pubEnc: CryptoKey
  pubSign: CryptoKey
  publicEncSpki: Uint8Array
  publicSignSpki: Uint8Array
}

/**
 * Pairs are extractable only here, once, so the private halves can be exported
 * as PKCS8 and encrypted under the KEK. After unlock they are re-imported non-extractable.
 */
export async function generateUserKeys(): Promise<{
  encPair: CryptoKeyPair
  signPair: CryptoKeyPair
  vaultKeyRaw: Uint8Array<ArrayBuffer>
}> {
  const start = performance.now()
  const encPair = await crypto.subtle.generateKey(RSA_PARAMS, true, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'])
  const signPair = await crypto.subtle.generateKey(EC_PARAMS, true, ['sign', 'verify'])
  const vaultKeyRaw = randomBytes(32)
  hood.step(
    'Generated RSA-OAEP 3072 and ECDSA P-256 key pairs',
    'plus a random 256-bit vault key',
    Math.round(performance.now() - start),
  )
  return { encPair, signPair, vaultKeyRaw }
}

export async function exportPublic(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.exportKey('spki', key))
}

export async function exportPkcs8(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.exportKey('pkcs8', key))
}

async function seal(kek: CryptoKey, data: Uint8Array, aad: string): Promise<EncBlob> {
  const { iv, ct } = await aesGcmEncrypt(kek, data, aad)
  return { iv: b64uEncode(iv), ct: b64uEncode(ct) }
}

async function open(kek: CryptoKey, blob: EncBlob, aad: string): Promise<Uint8Array<ArrayBuffer>> {
  return aesGcmDecrypt(kek, b64uDecode(blob.iv), b64uDecode(blob.ct), aad)
}

/** Each private item gets its own AAD so the three blobs cannot be swapped. */
export async function encryptPrivate(kek: CryptoKey, raw: RawPrivate): Promise<PrivateBlobs> {
  const start = performance.now()
  const blobs = {
    priv_enc: await seal(kek, raw.encPkcs8, AAD_PRIV_ENC),
    priv_sign: await seal(kek, raw.signPkcs8, AAD_PRIV_SIGN),
    vault_key: await seal(kek, raw.vaultKeyRaw, AAD_PRIV_VAULT),
  }
  hood.step('Encrypted private keys under the KEK (AES-256-GCM)', '3 blobs, fresh IV each', Math.round(performance.now() - start))
  return blobs
}

/** Raw bytes, only for re-encryption on password change or recovery. Caller discards them. */
export async function decryptPrivateRaw(kek: CryptoKey, blobs: PrivateBlobs): Promise<RawPrivate> {
  const start = performance.now()
  const raw = {
    encPkcs8: await open(kek, blobs.priv_enc, AAD_PRIV_ENC),
    signPkcs8: await open(kek, blobs.priv_sign, AAD_PRIV_SIGN),
    vaultKeyRaw: await open(kek, blobs.vault_key, AAD_PRIV_VAULT),
  }
  hood.step('Decrypted private keys with the KEK', undefined, Math.round(performance.now() - start))
  return raw
}

export async function importPublicEnc(spki: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', buf(spki), RSA_IMPORT, true, ['encrypt', 'wrapKey'])
}

export async function importPublicSign(spki: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', buf(spki), EC_PARAMS, true, ['verify'])
}

/** Import everything non-extractable: script running later cannot export the private keys. */
export async function importUnlocked(
  raw: RawPrivate,
  publicEncSpki: Uint8Array,
  publicSignSpki: Uint8Array,
): Promise<UnlockedKeys> {
  const start = performance.now()
  const privEnc = await crypto.subtle.importKey('pkcs8', buf(raw.encPkcs8), RSA_IMPORT, false, ['decrypt', 'unwrapKey'])
  const privSign = await crypto.subtle.importKey('pkcs8', buf(raw.signPkcs8), EC_PARAMS, false, ['sign'])
  const vaultKey = await importAesKey(raw.vaultKeyRaw, false)
  const pubEnc = await importPublicEnc(publicEncSpki)
  const pubSign = await importPublicSign(publicSignSpki)
  hood.step('Imported private keys as non-extractable CryptoKeys', 'held in memory only', Math.round(performance.now() - start))
  return { privEnc, privSign, vaultKey, pubEnc, pubSign, publicEncSpki, publicSignSpki }
}

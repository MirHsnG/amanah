/** Share links and Quick Share (SDS 5.7). */
import { hood } from '../hood/logger'
import { aesGcmDecrypt, aesGcmEncrypt } from './aead'
import { CryptoError } from './errors'
import { b64uDecode, b64uEncode, concat, randomBytes, sha256 } from './encoding'
import { hkdfAesKey, hkdfBytes, importHkdf, pbkdf2, PBKDF2_ITERATIONS } from './kdf'

const linkAad = (fileId: string) => `amanah/v1/link/${fileId}`

/**
 * ikm = link_secret || pw_part. The secret lives only in the URL fragment,
 * which browsers never send to the server.
 */
async function deriveRaw(linkSecret: Uint8Array, password?: string, linkSalt?: Uint8Array) {
  let pwPart: Uint8Array = new Uint8Array(0)
  if (password) {
    if (!linkSalt) throw new CryptoError('bad_link', 'password link needs a salt')
    pwPart = await pbkdf2(password, linkSalt, PBKDF2_ITERATIONS)
  }
  const ikm = await importHkdf(concat(linkSecret, pwPart))
  const linkKey = await hkdfAesKey(ikm, 'amanah/v1/link-key')
  const accessToken = await hkdfBytes(ikm, 'amanah/v1/link-access')
  return { linkKey, accessToken }
}

export async function createLinkSecrets(fileKey: Uint8Array, fileId: string, password?: string) {
  const start = performance.now()
  const linkSecret = randomBytes(32)
  const salt = password ? randomBytes(16) : undefined
  const { linkKey, accessToken } = await deriveRaw(linkSecret, password, salt)
  const { iv, ct } = await aesGcmEncrypt(linkKey, fileKey, linkAad(fileId))
  const accessHash = b64uEncode(await sha256(accessToken))
  hood.step(
    'Created share link secrets',
    password ? 'link secret + PBKDF2 password part -> HKDF' : 'link secret -> HKDF',
    Math.round(performance.now() - start),
  )
  return {
    linkSecret,
    fragment: b64uEncode(linkSecret),
    linkSalt: salt ? b64uEncode(salt) : undefined,
    hasPassword: !!password,
    wrappedKey: b64uEncode(ct),
    wrapIv: b64uEncode(iv),
    accessHash,
  }
}

export async function deriveLinkAccess(linkSecret: Uint8Array, password?: string, linkSalt?: Uint8Array) {
  const start = performance.now()
  const { linkKey, accessToken } = await deriveRaw(linkSecret, password, linkSalt)
  hood.step('Derived link key and access token', undefined, Math.round(performance.now() - start))
  return { accessToken: b64uEncode(accessToken), linkKey }
}

export async function unwrapLinkKey(
  linkKey: CryptoKey,
  wrapIv: string,
  wrappedKey: string,
  fileId: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const fileKey = await aesGcmDecrypt(linkKey, b64uDecode(wrapIv), b64uDecode(wrappedKey), linkAad(fileId))
  if (fileKey.length !== 32) throw new CryptoError('unwrap_failed')
  hood.step('Unwrapped file key from link')
  return fileKey
}

export async function quickAccessToken(fileKey: Uint8Array): Promise<string> {
  const ikm = await importHkdf(fileKey)
  return b64uEncode(await hkdfBytes(ikm, 'amanah/v1/quick-access'))
}

export async function quickAccessHash(fileKey: Uint8Array): Promise<string> {
  const token = b64uDecode(await quickAccessToken(fileKey))
  return b64uEncode(await sha256(token))
}

/** Parse "#k=..." into 32 bytes, or null if absent or malformed. */
export function parseFragment(hash: string): Uint8Array<ArrayBuffer> | null {
  const m = /^#?k=([A-Za-z0-9_-]+)$/.exec(hash)
  if (!m) return null
  try {
    const bytes = b64uDecode(m[1])
    return bytes.length === 32 ? bytes : null
  } catch {
    return null
  }
}

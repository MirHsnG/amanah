/** Upload manifest signatures (SDS 5.6, INV-06). */
import { hood } from '../hood/logger'
import { b64uEncode, buf, sha256, toHex, utf8 } from './encoding'

const ECDSA_SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const

export async function manifestHashes(contentCt: Uint8Array, metaCt: Uint8Array) {
  return {
    contentSha256: b64uEncode(await sha256(contentCt)),
    metaSha256: b64uEncode(await sha256(metaCt)),
  }
}

/** Exact bytes from SDS 5.6: six lines joined by "\n", no trailing newline. */
export async function buildManifest(
  fileId: string,
  versionId: string,
  signerId: string,
  contentCt: Uint8Array,
  metaCt: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const h = await manifestHashes(contentCt, metaCt)
  return utf8(['amanah/v1/manifest', fileId, versionId, signerId, h.contentSha256, h.metaSha256].join('\n'))
}

/** Raw 64-byte r||s as Web Crypto outputs; the server converts to DER. */
export async function signManifest(privSign: CryptoKey, manifest: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const start = performance.now()
  const sig = new Uint8Array(await crypto.subtle.sign(ECDSA_SIGN, privSign, buf(manifest)))
  hood.step('Signed manifest with ECDSA P-256', `signature ${toHex(sig).slice(0, 8)}...`, Math.round(performance.now() - start))
  return sig
}

export async function verifyManifest(pubSign: CryptoKey, manifest: Uint8Array, sig: Uint8Array): Promise<boolean> {
  const start = performance.now()
  let ok = false
  try {
    ok = await crypto.subtle.verify(ECDSA_SIGN, pubSign, buf(sig), buf(manifest))
  } catch {
    ok = false
  }
  hood.step(ok ? 'Signature verified (ECDSA P-256)' : 'Signature check FAILED', undefined, Math.round(performance.now() - start))
  return ok
}

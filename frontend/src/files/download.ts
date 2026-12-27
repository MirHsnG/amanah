/**
 * Verified download (SDS 5.6, INV-06, FR-FILE-07/08). Order matters: we check
 * the signer's key pin and the signature over the ciphertext before trusting
 * anything, then let AES-GCM check its tag while decrypting. Nothing is saved
 * unless every check passes.
 */
import {
  b64uDecode,
  buildManifest,
  decryptContent,
  decryptMeta,
  detectType,
  fingerprint,
  importPublicSign,
  unwrapKey,
  verifyManifest,
  type FileMeta,
  type UnlockedKeys,
} from '../crypto'
import { hood } from '../hood/logger'
import { formatBytes } from '../lib/format'
import type { FileVersion, PublicKeys, UserRef } from '../api/files'
import type { PinStore } from './pins'

export type IntegrityReason = 'signature_invalid' | 'decrypt_failed' | 'key_changed' | 'signer_unknown'

export const REASON_TEXT: Record<IntegrityReason, string> = {
  signature_invalid: 'The signature does not match the file. It may have been altered after upload.',
  decrypt_failed: 'The file could not be decrypted: the ciphertext or its key was altered.',
  key_changed: "This person's keys changed since you last verified them. Confirm their fingerprint before trusting new files.",
  signer_unknown: 'The signer of this file could not be identified.',
}

export interface DownloadDeps {
  getBlob(fileId: string, versionId: string): Promise<Uint8Array<ArrayBuffer>>
  getPublicKeys(userId: string): Promise<PublicKeys>
  reportIntegrityFailure(fileId: string, versionId: string, reason: string): Promise<void>
  pins: PinStore
}

export type DownloadResult =
  | {
      ok: true
      bytes: Uint8Array<ArrayBuffer>
      meta: FileMeta
      signer: UserRef
      signerFingerprint: string
      firstSeen: boolean
      typeWarning?: string
    }
  | { ok: false; reason: IntegrityReason; message: string }

/** Public keys are public; caching them in memory only saves round trips. */
const keyCache = new Map<string, Promise<PublicKeys>>()

function signerKeys(deps: DownloadDeps, userId: string): Promise<PublicKeys> {
  let p = keyCache.get(userId)
  if (!p) {
    p = deps.getPublicKeys(userId)
    keyCache.set(userId, p)
    p.catch(() => keyCache.delete(userId))
  }
  return p
}

export function clearKeyCache() {
  keyCache.clear()
}

async function fail(deps: DownloadDeps, fileId: string, versionId: string, reason: IntegrityReason): Promise<DownloadResult> {
  hood.step('Download blocked', reason)
  try {
    await deps.reportIntegrityFailure(fileId, versionId, reason)
  } catch {
    // Reporting is best effort; the download stays blocked either way.
  }
  return { ok: false, reason, message: REASON_TEXT[reason] }
}

/** Fetch, verify and decrypt one version. Does not save anything. */
export async function fetchVerified(
  fileId: string,
  wrappedKey: string,
  version: FileVersion,
  keys: UnlockedKeys,
  deps: DownloadDeps,
): Promise<DownloadResult> {
  let fileKey: Uint8Array<ArrayBuffer>
  try {
    fileKey = await unwrapKey(keys.privEnc, b64uDecode(wrappedKey))
  } catch {
    return fail(deps, fileId, version.id, 'decrypt_failed')
  }
  try {
    const contentCt = await deps.getBlob(fileId, version.id)
    hood.step(`Downloaded ${formatBytes(contentCt.length)} of ciphertext`, 'decryption happens here in the browser')
    const metaCt = b64uDecode(version.meta_ct)

    // 1. Who signed it, and is that still the key we pinned the first time?
    let pk: PublicKeys
    try {
      pk = await signerKeys(deps, version.signer_id)
    } catch {
      return await fail(deps, fileId, version.id, 'signer_unknown')
    }
    if (pk.id !== version.signer_id) return await fail(deps, fileId, version.id, 'signer_unknown')
    const fp = await fingerprint(b64uDecode(pk.public_enc_key), b64uDecode(pk.public_sign_key))
    const pin = deps.pins.check(pk.id, fp)
    if (pin === 'changed') return await fail(deps, fileId, version.id, 'key_changed')

    // 2. Rebuild the manifest from what we actually received and verify the signature.
    const manifest = await buildManifest(fileId, version.id, version.signer_id, contentCt, metaCt)
    let pub: CryptoKey
    try {
      pub = await importPublicSign(b64uDecode(pk.public_sign_key))
    } catch {
      return await fail(deps, fileId, version.id, 'signer_unknown')
    }
    const sigOk = await verifyManifest(pub, manifest, b64uDecode(version.signature))
    if (!sigOk) return await fail(deps, fileId, version.id, 'signature_invalid')
    if (pin === 'new') {
      deps.pins.pin(pk.id, fp)
      hood.step('Pinned signer key fingerprint (trust on first use)', fp)
    }

    // 3. Decrypt: the GCM tag and the AAD (file id + version id) are checked here.
    let bytes: Uint8Array<ArrayBuffer>
    let meta: FileMeta
    try {
      bytes = await decryptContent(fileKey, b64uDecode(version.content_iv), contentCt, fileId, version.id)
      meta = await decryptMeta(fileKey, b64uDecode(version.meta_iv), metaCt, fileId, version.id)
    } catch {
      return await fail(deps, fileId, version.id, 'decrypt_failed')
    }

    // 4. Post-decryption type check warns but does not block (FR-FILE-08).
    const check = detectType(bytes, meta.name)
    return {
      ok: true,
      bytes,
      meta,
      signer: { id: pk.id, name: pk.name, email: pk.email },
      signerFingerprint: fp,
      firstSeen: pin === 'new',
      typeWarning: check.ok ? undefined : check.reason,
    }
  } finally {
    fileKey.fill(0)
  }
}

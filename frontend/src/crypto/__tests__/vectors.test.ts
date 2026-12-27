// @vitest-environment node
/// <reference types="node" />
// T-FMT: the browser crypto reproduces the known-answer vectors that the
// Python twin also checks (backend/tests/test_formats.py), so formats agree.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { aesGcmDecrypt } from '../aead'
import { b64uDecode, fromUtf8 } from '../encoding'
import { decryptContent, decryptMeta } from '../files'
import { fingerprint } from '../fingerprint'
import { deriveFromPassword, deriveFromRecovery, formatRecoveryKey } from '../kdf'
import { importPublicSign } from '../keys'
import { deriveLinkAccess, quickAccessHash, quickAccessToken, unwrapLinkKey } from '../links'
import { buildManifest, verifyManifest } from '../sign'
import { unwrapKey } from '../wrap'

const V = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../backend/tests/fixtures/vectors.json'), 'utf8'),
)
const I = V.inputs
const E = V.expected
const P = V.python_made
const d = b64uDecode

describe('T-FMT known-answer vectors', () => {
  it('FR-AUTH-01: password derivation matches the Python twin', async () => {
    const { authKey, kek } = await deriveFromPassword(I.password, d(I.salt), I.iterations)
    expect(authKey).toEqual(d(E.auth_key))
    const blob = P.vault_blob_under_kek
    const pt = await aesGcmDecrypt(kek, d(blob.iv), d(blob.ct), 'amanah/v1/privkey/vault')
    expect(fromUtf8(pt)).toBe('vault-key-material-32-bytes-long')
  }, 30_000)

  it('FR-AUTH-10: recovery derivation and formatting match', async () => {
    const { recoveryAuth, recoveryKek } = await deriveFromRecovery(d(I.recovery))
    expect(recoveryAuth).toEqual(d(E.recovery_auth))
    expect(formatRecoveryKey(d(I.recovery))).toBe(E.recovery_formatted)
    const b = P.rec_kek_check
    expect(fromUtf8(await aesGcmDecrypt(recoveryKek, d(b.iv), d(b.ct), 'amanah/v1/privkey/enc'))).toBe('recovery-ok')
  })

  it('FR-FILE-02: manifest bytes and a Python signature verify', async () => {
    const m = await buildManifest(I.file_id, I.version_id, I.signer_id, d(P.content_ct), d(P.meta_ct))
    expect(fromUtf8(m)).toBe(E.manifest)
    const pub = await importPublicSign(d(P.spki_sign))
    expect(await verifyManifest(pub, m, d(P.signature))).toBe(true)
  })

  it('FR-KEY-05: fingerprint matches', async () => {
    expect(await fingerprint(d(P.spki_enc), d(P.spki_sign))).toBe(E.fingerprint)
  })

  it('FR-SHR-02: Python-wrapped key unwraps and the file decrypts', async () => {
    const priv = await crypto.subtle.importKey(
      'pkcs8', d(P.pkcs8_enc), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'],
    )
    const fileKey = await unwrapKey(priv, d(P.wrapped_key))
    expect(fileKey).toEqual(d(I.file_key))
    const pt = await decryptContent(fileKey, d(P.content_iv), d(P.content_ct), I.file_id, I.version_id)
    expect(fromUtf8(pt)).toBe('known answer content')
    const meta = await decryptMeta(fileKey, d(P.meta_iv), d(P.meta_ct), I.file_id, I.version_id)
    expect(meta.name).toBe('vector.txt')
  })

  it('FR-LNK-02/06: link and quick-share tokens match', async () => {
    const { accessToken, linkKey } = await deriveLinkAccess(d(I.link_secret), I.link_password, d(I.link_salt))
    expect(accessToken).toBe(E.link_access_token)
    expect(await unwrapLinkKey(linkKey, P.link_wrap_iv, P.link_wrapped, I.file_id)).toEqual(d(I.file_key))
    expect(await quickAccessToken(d(I.file_key))).toBe(E.quick_access_token)
    expect(await quickAccessHash(d(I.file_key))).toBe(E.quick_access_hash)
  })
})

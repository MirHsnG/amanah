// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import {
  buildManifest,
  CryptoError,
  decryptContent,
  decryptFolderName,
  decryptMeta,
  decryptPrivateRaw,
  deriveFromPassword,
  deriveFromPasswordUnchecked,
  encryptFile,
  encryptFolderName,
  encryptPrivate,
  exportPkcs8,
  exportPublic,
  fingerprint,
  generateUserKeys,
  importUnlocked,
  manifestHashes,
  randomBytes,
  signManifest,
  unwrapKey,
  utf8,
  verifyManifest,
  wrapKey,
  type UnlockedKeys,
} from '..'

let alice: UnlockedKeys
let bob: UnlockedKeys

async function makeUser(): Promise<UnlockedKeys> {
  const { encPair, signPair, vaultKeyRaw } = await generateUserKeys()
  const raw = {
    encPkcs8: await exportPkcs8(encPair.privateKey),
    signPkcs8: await exportPkcs8(signPair.privateKey),
    vaultKeyRaw,
  }
  return importUnlocked(raw, await exportPublic(encPair.publicKey), await exportPublic(signPair.publicKey))
}

beforeAll(async () => {
  alice = await makeUser()
  bob = await makeUser()
}, 60_000)

describe('keys', () => {
  it('FR-KEY-01: private keys round trip under the KEK', async () => {
    const { encPair, signPair, vaultKeyRaw } = await generateUserKeys()
    const raw = {
      encPkcs8: await exportPkcs8(encPair.privateKey),
      signPkcs8: await exportPkcs8(signPair.privateKey),
      vaultKeyRaw,
    }
    const { kek } = await deriveFromPasswordUnchecked('pw', randomBytes(16), 1000)
    const blobs = await encryptPrivate(kek, raw)
    const back = await decryptPrivateRaw(kek, blobs)
    expect(back.encPkcs8).toEqual(raw.encPkcs8)
    expect(back.signPkcs8).toEqual(raw.signPkcs8)
    expect(back.vaultKeyRaw).toEqual(raw.vaultKeyRaw)
    // Swapping blobs breaks the AAD binding.
    await expect(decryptPrivateRaw(kek, { ...blobs, priv_enc: blobs.priv_sign })).rejects.toThrow(CryptoError)
    const { kek: wrong } = await deriveFromPasswordUnchecked('nope', randomBytes(16), 1000)
    await expect(decryptPrivateRaw(wrong, blobs)).rejects.toThrow(CryptoError)
  }, 30_000)

  it('INV-01: unlocked private keys are non-extractable', () => {
    expect(alice.privEnc.extractable).toBe(false)
    expect(alice.privSign.extractable).toBe(false)
    expect(alice.vaultKey.extractable).toBe(false)
  })

  it('FR-KEY-05: fingerprint is 10 groups of 4 uppercase hex', async () => {
    const fp = await fingerprint(alice.publicEncSpki, alice.publicSignSpki)
    expect(fp).toMatch(/^([0-9A-F]{4} ){9}[0-9A-F]{4}$/)
    expect(await fingerprint(bob.publicEncSpki, bob.publicSignSpki)).not.toBe(fp)
  })
})

describe('wrap', () => {
  it('FR-SHR-02: wrap/unwrap round trip, 384 bytes, wrong key fails', async () => {
    const fk = randomBytes(32)
    const w = await wrapKey(alice.pubEnc, fk)
    expect(w).toHaveLength(384)
    expect(await unwrapKey(alice.privEnc, w)).toEqual(fk)
    await expect(unwrapKey(bob.privEnc, w)).rejects.toThrow(CryptoError)
  })

  it('FR-FLD-01: folder names round trip and bind to folder id', async () => {
    const blob = await encryptFolderName(alice.vaultKey, 'f1', 'Taxes 2026')
    expect(await decryptFolderName(alice.vaultKey, 'f1', blob)).toBe('Taxes 2026')
    await expect(decryptFolderName(alice.vaultKey, 'f2', blob)).rejects.toThrow(CryptoError)
  })
})

describe('files', () => {
  it('INV-02: encryptFile round trip and fresh IV each call', async () => {
    const pt = utf8('secret report')
    const meta = { name: 'report.txt', type: 'text/plain', size: pt.length }
    const a = await encryptFile(pt, meta, 'file1', 'v1')
    const b = await encryptFile(pt, meta, 'file1', 'v1', a.fileKey)
    expect(a.contentIv).not.toEqual(b.contentIv)
    expect(a.metaIv).not.toEqual(a.contentIv)
    expect(await decryptContent(a.fileKey, a.contentIv, a.contentCt, 'file1', 'v1')).toEqual(pt)
    expect(await decryptMeta(a.fileKey, a.metaIv, a.metaCt, 'file1', 'v1')).toEqual(meta)
  })

  it('INV-02: swapping version id in AAD fails', async () => {
    const a = await encryptFile(utf8('x'), { name: 'a', type: 't', size: 1 }, 'file1', 'v1')
    await expect(decryptContent(a.fileKey, a.contentIv, a.contentCt, 'file1', 'v2')).rejects.toThrow('decrypt_failed')
    await expect(decryptMeta(a.fileKey, a.metaIv, a.metaCt, 'file2', 'v1')).rejects.toThrow('decrypt_failed')
  })
})

describe('sign', () => {
  it('FR-FILE-02: manifest has the exact SDS 5.6 bytes', async () => {
    const c = utf8('content')
    const m = utf8('meta')
    const h = await manifestHashes(c, m)
    const manifest = await buildManifest('F', 'V', 'S', c, m)
    expect(new TextDecoder().decode(manifest)).toBe(
      `amanah/v1/manifest\nF\nV\nS\n${h.contentSha256}\n${h.metaSha256}`,
    )
    expect(h.contentSha256).toBe('7XACtDnprIRfIjV9giusFERzD722AW0-yUMil7nsn3M')
  })

  it('INV-06: sign/verify, tamper and wrong key fail', async () => {
    const c = randomBytes(100)
    const m = randomBytes(30)
    const manifest = await buildManifest('F', 'V', 'S', c, m)
    const sig = await signManifest(alice.privSign, manifest)
    expect(sig).toHaveLength(64)
    expect(await verifyManifest(alice.pubSign, manifest, sig)).toBe(true)
    const c2 = new Uint8Array(c)
    c2[5] ^= 1
    expect(await verifyManifest(alice.pubSign, await buildManifest('F', 'V', 'S', c2, m), sig)).toBe(false)
    expect(await verifyManifest(bob.pubSign, manifest, sig)).toBe(false)
  })
})

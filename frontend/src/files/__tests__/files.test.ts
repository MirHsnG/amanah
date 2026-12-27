// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import {
  b64uDecode,
  b64uEncode,
  buildManifest,
  exportPkcs8,
  exportPublic,
  fingerprint,
  generateUserKeys,
  importUnlocked,
  newUuid,
  randomBytes,
  sha256,
  type UnlockedKeys,
} from '../../crypto'
import { manifestFromHashes, renameManifest } from '../manifest'
import { createPinStore } from '../pins'
import { ApiError } from '../../api/client'
import { uploadNewFile, type UploadDeps } from '../upload'
import { fetchVerified, clearKeyCache, type DownloadDeps } from '../download'
import type { FileRow, FileVersion, PublicKeys, UploadMeta } from '../../api/files'

async function makeUser() {
  const { encPair, signPair, vaultKeyRaw } = await generateUserKeys()
  const raw = { encPkcs8: await exportPkcs8(encPair.privateKey), signPkcs8: await exportPkcs8(signPair.privateKey), vaultKeyRaw }
  return importUnlocked(raw, await exportPublic(encPair.publicKey), await exportPublic(signPair.publicKey))
}

describe('manifest helper', () => {
  it('FR-FILE-02: rename manifest matches upload manifest', async () => {
    const [f, v, s] = [newUuid(), newUuid(), newUuid()]
    const contentCt = randomBytes(100)
    const metaCt = randomBytes(40)
    const expected = await buildManifest(f, v, s, contentCt, metaCt)
    const contentSha = b64uEncode(await sha256(contentCt))
    expect(await renameManifest(f, v, s, contentSha, metaCt)).toEqual(expected)
    expect(manifestFromHashes(f, v, s, contentSha, b64uEncode(await sha256(metaCt)))).toEqual(expected)
  })
})

describe('pins', () => {
  it('FR-KEY-05/D-14: pin on first use, flag change', () => {
    const store = createPinStore()
    expect(store.check('u1', 'AAAA')).toBe('new')
    store.pin('u1', 'AAAA')
    expect(store.check('u1', 'AAAA')).toBe('match')
    expect(store.check('u1', 'BBBB')).toBe('changed')
    expect(store.check('u2', 'AAAA')).toBe('new')
  })
})

describe('upload and verified download', () => {
  let alice: UnlockedKeys
  let mallory: UnlockedKeys
  const aliceId = newUuid()

  beforeAll(async () => {
    alice = await makeUser()
    mallory = await makeUser()
  })

  /** A fake server that stores exactly what the browser sends. */
  function fakeServer(keysOf: Record<string, UnlockedKeys>) {
    const blobs = new Map<string, Uint8Array<ArrayBuffer>>()
    const rows: FileRow[] = []
    const failures: { fileId: string; reason: string }[] = []
    const upload: UploadDeps = {
      async uploadFile(meta: UploadMeta, blob) {
        blobs.set(meta.version_id, blob)
        const version: FileVersion = {
          id: meta.version_id,
          version_no: 1,
          uploader_id: aliceId,
          signer_id: aliceId,
          content_iv: meta.content_iv,
          meta_iv: meta.meta_iv,
          meta_ct: meta.meta_ct,
          content_sha256: b64uEncode(await sha256(blob)),
          meta_sha256: b64uEncode(await sha256(b64uDecode(meta.meta_ct))),
          signature: meta.signature,
          blob_size: blob.length,
          created_at: '',
        }
        const row = { id: meta.file_id, my_wrapped_key: meta.wrapped_key, current_version: version } as FileRow
        rows.push(row)
        return row
      },
      uploadVersion: () => Promise.reject(new Error('unused')),
      getFile: () => Promise.reject(new Error('unused')),
    }
    const download: DownloadDeps = {
      getBlob: async (_f, vid) => blobs.get(vid)!.slice(),
      async getPublicKeys(id): Promise<PublicKeys> {
        const k = keysOf[id]
        return { id, name: 'Alice', email: 'alice@amanah.test', public_enc_key: b64uEncode(k.publicEncSpki), public_sign_key: b64uEncode(k.publicSignSpki) }
      },
      reportIntegrityFailure: async (fileId, _v, reason) => void failures.push({ fileId, reason }),
      pins: createPinStore(),
    }
    return { blobs, rows, failures, upload, download }
  }

  it('INV-06: tampered ciphertext blocked', async () => {
    clearKeyCache()
    const srv = fakeServer({ [aliceId]: alice })
    const text = 'quarterly report: synthetic data only\n'
    const file = new File([text], 'report.txt', { type: 'text/plain' })
    const stages: string[] = []
    const row = await uploadNewFile(file, alice, aliceId, { folderId: null, classification: 'internal', stripMeta: false, onStage: (s) => stages.push(s) }, srv.upload)
    expect(stages).toEqual(['Checking', 'Encrypting', 'Signing', 'Uploading', 'Done'])
    // The server never received the plaintext.
    expect(new TextDecoder().decode(srv.blobs.get(row.current_version.id))).not.toContain('quarterly')

    const ok = await fetchVerified(row.id, row.my_wrapped_key, row.current_version, alice, srv.download)
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(new TextDecoder().decode(ok.bytes)).toBe(text)
      expect(ok.meta.name).toBe('report.txt')
      expect(ok.firstSeen).toBe(true)
    }

    // Flip one byte of the stored ciphertext.
    srv.blobs.get(row.current_version.id)![5] ^= 0x01
    const bad = await fetchVerified(row.id, row.my_wrapped_key, row.current_version, alice, srv.download)
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.reason).toBe('signature_invalid')
    expect(srv.failures).toEqual([{ fileId: row.id, reason: 'signature_invalid' }])
  })

  it('FR-KEY-05: a changed signer key blocks the download', async () => {
    clearKeyCache()
    const keysOf: Record<string, UnlockedKeys> = { [aliceId]: alice }
    const srv = fakeServer(keysOf)
    const row = await uploadNewFile(new File(['hello'], 'a.txt', { type: 'text/plain' }), alice, aliceId, { folderId: null, classification: 'internal', stripMeta: false }, srv.upload)
    expect((await fetchVerified(row.id, row.my_wrapped_key, row.current_version, alice, srv.download)).ok).toBe(true)
    expect(srv.download.pins.get(aliceId)).toBe(await fingerprint(alice.publicEncSpki, alice.publicSignSpki))
    // The server swaps in another key for Alice.
    keysOf[aliceId] = mallory
    clearKeyCache()
    const res = await fetchVerified(row.id, row.my_wrapped_key, row.current_version, alice, srv.download)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toBe('key_changed')
  })

  it('FR-FILE-07: a deleted signer blocks the download without an integrity report', async () => {
    clearKeyCache()
    const srv = fakeServer({ [aliceId]: alice })
    const row = await uploadNewFile(new File(['hi'], 'a.txt', { type: 'text/plain' }), alice, aliceId, { folderId: null, classification: 'internal', stripMeta: false }, srv.upload)
    const deps = { ...srv.download, getPublicKeys: () => Promise.reject(new ApiError(404, 'not_found', 'Not found')) }
    const res = await fetchVerified(row.id, row.my_wrapped_key, row.current_version, alice, deps)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.reason).toBe('signer_deleted')
      expect(res.message).toMatch(/account was deleted/)
      expect(res.reported).toBe(false)
    }
    expect(srv.failures).toEqual([])
  })

  it('FR-FILE-03: blocked file types are refused before encryption', async () => {
    const srv = fakeServer({})
    const exe = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'tool.exe')
    await expect(uploadNewFile(exe, alice, aliceId, { folderId: null, classification: 'internal', stripMeta: false }, srv.upload)).rejects.toThrow()
    expect(srv.rows).toHaveLength(0)
  })
})

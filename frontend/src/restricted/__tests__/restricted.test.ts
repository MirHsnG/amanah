// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest'
import {
  b64uDecode,
  b64uEncode,
  buildManifest,
  decryptContent,
  encryptFile,
  exportPublic,
  importPublicSign,
  randomBytes,
  RSA_PARAMS,
  unwrapKey,
  verifyManifest,
  wrapKey,
} from '../../crypto'
import type { FileDetails, FileVersion, PublicKeys } from '../../api/files'
import type { RotateBlob, RotateMeta } from '../../api/restricted'
import { combineGrantShares, rewrapShare, splitForApprovers } from '../shares'
import { buildRotation, rotateFileKey } from '../rotate'

// 2048-bit keys keep the tests fast; the code paths are identical.
async function rsa() {
  return crypto.subtle.generateKey({ ...RSA_PARAMS, modulusLength: 2048 }, true, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'])
}

interface Person {
  id: string
  pair: CryptoKeyPair
  sign: CryptoKeyPair
  pk: PublicKeys
}

async function person(id: string): Promise<Person> {
  const pair = await rsa()
  const sign = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return {
    id,
    pair,
    sign,
    pk: {
      id,
      name: id,
      email: `${id}@amanah.test`,
      public_enc_key: b64uEncode(await exportPublic(pair.publicKey)),
      public_sign_key: b64uEncode(await exportPublic(sign.publicKey)),
    },
  }
}

let owner: Person, a1: Person, a2: Person, a3: Person, requester: Person, bob: Person

beforeAll(async () => {
  ;[owner, a1, a2, a3, requester, bob] = await Promise.all(['owner', 'a1', 'a2', 'a3', 'req', 'bob'].map(person))
}, 60_000)

describe('restricted approvals', () => {
  it('FR-APR-05: grant shares combine to the file key', async () => {
    const fileKey = randomBytes(32)
    const shares = await splitForApprovers(fileKey, [a1.pk, a2.pk, a3.pk])
    expect(shares.map((s) => s.x)).toEqual([1, 2, 3])
    // Approvers 1 and 3 approve: each re-wraps its own share for the requester.
    const grant = await Promise.all(
      [0, 2].map(async (i) => ({
        x: shares[i].x,
        rewrapped_share: await rewrapShare([a1, a2, a3][i].pair.privateKey, shares[i].wrapped_share, requester.pk.public_enc_key),
      })),
    )
    expect(await combineGrantShares(requester.pair.privateKey, grant)).toEqual(fileKey)
    // A mislabelled x is refused.
    await expect(combineGrantShares(requester.pair.privateKey, [{ ...grant[0], x: 2 }, grant[1]])).rejects.toThrow()
  })
})

describe('key rotation', () => {
  it('FR-SHR-07: rotation payload includes every version and the owner key', async () => {
    const fileId = 'f1'
    const oldKey = randomBytes(32)
    const blobs = new Map<string, Uint8Array<ArrayBuffer>>()
    const versions: FileVersion[] = []
    for (const [n, vid] of ['v1', 'v2'].entries()) {
      const enc = await encryptFile(new TextEncoder().encode(`content ${vid}`), { name: `${vid}.txt`, type: 'text/plain', size: 10 }, fileId, vid, oldKey)
      blobs.set(vid, enc.contentCt)
      versions.push({
        id: vid,
        version_no: n + 1,
        uploader_id: owner.id,
        signer_id: owner.id,
        content_iv: b64uEncode(enc.contentIv),
        meta_iv: b64uEncode(enc.metaIv),
        meta_ct: b64uEncode(enc.metaCt),
        content_sha256: '',
        meta_sha256: '',
        signature: '',
        blob_size: enc.contentCt.length,
        created_at: '',
      })
    }
    const file = {
      id: fileId,
      classification: 'internal',
      key_epoch: 3,
      my_wrapped_key: b64uEncode(await wrapKey(owner.pair.publicKey, oldKey)),
      versions,
    } as unknown as FileDetails
    const keys = { privEnc: owner.pair.privateKey, privSign: owner.sign.privateKey, pubEnc: owner.pair.publicKey }
    const sent: { meta?: RotateMeta; blobs?: RotateBlob[] } = {}
    const deps = {
      getFile: async () => file,
      getBlob: async (_f: string, vid: string) => blobs.get(vid)!,
      getPublicKeys: async (id: string) => [bob, a1].find((p) => p.id === id)!.pk,
      rotate: async (_id: string, meta: RotateMeta, b: RotateBlob[]) => {
        sent.meta = meta
        sent.blobs = b
        return { ok: true, key_epoch: 4 }
      },
    }

    const { meta, blobs: out } = await buildRotation({ fileId, me: owner.id, keep: ['bob'], keys }, deps)
    expect(meta.key_epoch).toBe(3)
    expect(meta.versions.map((v) => v.version_id)).toEqual(['v1', 'v2'])
    expect(out.map((b) => b.versionId)).toEqual(['v1', 'v2'])
    expect(meta.wrapped_keys.map((k) => k.user_id)).toEqual(['owner', 'bob'])
    expect(meta.approver_shares).toBeUndefined()

    // The owner's new copy opens the re-encrypted content, with a new IV and a fresh signature.
    const newKey = await unwrapKey(owner.pair.privateKey, b64uDecode(meta.wrapped_keys[0].wrapped_key))
    expect(newKey).not.toEqual(oldKey)
    expect(meta.versions[0].content_iv).not.toBe(versions[0].content_iv)
    const pt = await decryptContent(newKey, b64uDecode(meta.versions[0].content_iv), out[0].ct, fileId, 'v1')
    expect(new TextDecoder().decode(pt)).toBe('content v1')
    const manifest = await buildManifest(fileId, 'v1', owner.id, out[0].ct, b64uDecode(meta.versions[0].meta_ct))
    const pub = await importPublicSign(b64uDecode(owner.pk.public_sign_key))
    expect(await verifyManifest(pub, manifest, b64uDecode(meta.versions[0].signature))).toBe(true)

    // Restricted: no recipients, and a fresh split for the approvers.
    const restricted = { ...file, classification: 'restricted', approvers: [{ user: { id: 'a1' }, x: 1 }, { user: { id: 'bob' }, x: 2 }, { user: { id: 'owner' }, x: 3 }] } as unknown as FileDetails
    const rdeps = { ...deps, getFile: async () => restricted, getPublicKeys: async (id: string) => [bob, a1, owner].find((p) => p.id === id)!.pk }
    const r = await buildRotation({ fileId, me: owner.id, keep: ['bob'], keys }, rdeps)
    expect(r.meta.wrapped_keys.map((k) => k.user_id)).toEqual(['owner'])
    expect(r.meta.approver_shares?.map((s) => [s.user_id, s.x])).toEqual([['a1', 1], ['bob', 2], ['owner', 3]])

    expect(await rotateFileKey({ fileId, me: owner.id, keep: [], keys }, deps)).toBe(4)
    expect(sent.meta?.wrapped_keys).toHaveLength(1)
  }, 60_000)
})

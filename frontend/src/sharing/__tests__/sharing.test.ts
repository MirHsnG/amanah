// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  b64uDecode,
  b64uEncode,
  exportPkcs8,
  exportPublic,
  generateUserKeys,
  importUnlocked,
  parseFragment,
  sha256,
  utf8,
  wrapKey,
} from '../../crypto'
import { ApiError } from '../../api/client'
import type { OpenedShare, QuickMeta } from '../../api/public'
import type { PublicKeys } from '../../api/files'
import type { CreateShare, Share } from '../../api/sharing'
import { createPinStore } from '../../files/pins'
import { buildShareUrl } from '../url'
import { createQuickShare } from '../quick'
import { downloadShare, openShare, Tampered, type PublicDeps } from '../open'
import { ShareBlocked, recipientFingerprint, shareWithPerson } from '../people'

async function makeUser() {
  const { encPair, signPair, vaultKeyRaw } = await generateUserKeys()
  const raw = { encPkcs8: await exportPkcs8(encPair.privateKey), signPkcs8: await exportPkcs8(signPair.privateKey), vaultKeyRaw }
  return importUnlocked(raw, await exportPublic(encPair.publicKey), await exportPublic(signPair.publicKey))
}

describe('share URLs', () => {
  it('FR-LNK-02: link URL keeps the secret only in the fragment', () => {
    const secret = b64uEncode(new Uint8Array(32).fill(7))
    const url = new URL(buildShareUrl('https://amanah.test', 'link-1', secret))
    expect(url.pathname).toBe('/s/link-1')
    expect(url.search).toBe('')
    expect(url.pathname + url.search).not.toContain(secret)
    expect(parseFragment(url.hash)).toEqual(new Uint8Array(32).fill(7))
  })
})

/** A fake server that stores what Quick Share uploads and gates it by access hash. */
function fakeQuickServer() {
  const store = new Map<string, { meta: QuickMeta; blob: Uint8Array<ArrayBuffer> }>()
  const notFound = () => new ApiError(404, 'not_found', 'Not found')
  async function check(id: string, token: string) {
    const row = store.get(id)
    if (!row || b64uEncode(await sha256(b64uDecode(token))) !== row.meta.access_hash) throw notFound()
    return row
  }
  const deps: PublicDeps = {
    linkInfo: () => Promise.resolve({ kind: 'quick', has_password: false, link_salt: null }),
    async openLink(id, token): Promise<OpenedShare> {
      const { meta, blob } = await check(id, token)
      return {
        kind: 'quick', file_id: meta.file_id, version_id: meta.version_id, wrapped_key: null, wrap_iv: null,
        meta_ct: meta.meta_ct, meta_iv: meta.meta_iv, content_iv: meta.content_iv, content_sha256: '', meta_sha256: '',
        signature: null, signer: null, size: blob.length, expires_at: new Date().toISOString(), downloads_left: meta.max_downloads,
      }
    },
    downloadLink: async (id, token) => (await check(id, token)).blob,
    reportLinkIntegrity: () => Promise.resolve(),
  }
  const create = (meta: QuickMeta, blob: Uint8Array<ArrayBuffer>) => {
    store.set('q1', { meta, blob })
    return Promise.resolve({ id: 'q1', expires_at: new Date().toISOString() })
  }
  return { store, deps, create }
}

describe('quick share', () => {
  it('FR-LNK-06: quick share round trip', async () => {
    const server = fakeQuickServer()
    const plain = utf8('hello quick share')
    const res = await createQuickShare(plain, { name: 'note.txt', type: 'text/plain', size: plain.length }, { expiresInHours: 24, maxDownloads: 5 }, 'https://amanah.test', server.create)
    const url = new URL(res.url)
    const secret = parseFragment(url.hash)!
    expect(secret).not.toBeNull()
    // The server never got the key.
    expect(JSON.stringify(server.store.get('q1')!.meta)).not.toContain(url.hash.slice(3))

    const st = await openShare('q1', secret, { kind: 'quick', has_password: false, link_salt: null }, undefined, server.deps)
    expect(st.opened.kind).toBe('quick')
    expect(st.meta.name).toBe('note.txt')
    const out = await downloadShare('q1', st, server.deps)
    expect(out.bytes).toEqual(plain)
  })

  it('INV-06: tampered quick share ciphertext is blocked', async () => {
    const server = fakeQuickServer()
    const plain = utf8('hello')
    const res = await createQuickShare(plain, { name: 'a.txt', type: 'text/plain', size: plain.length }, { expiresInHours: 1, maxDownloads: 1 }, 'https://x.test', server.create)
    server.store.get('q1')!.blob[0] ^= 1
    const st = await openShare('q1', parseFragment(new URL(res.url).hash)!, { kind: 'quick', has_password: false, link_salt: null }, undefined, server.deps)
    await expect(downloadShare('q1', st, server.deps)).rejects.toBeInstanceOf(Tampered)
  })
})

describe('share with a person', () => {
  it('FR-SHR-03: changed fingerprint blocks sharing', async () => {
    const owner = await makeUser()
    const bob = await makeUser()
    const mallory = await makeUser()
    const pins = createPinStore()
    const bobKeys: PublicKeys = { id: 'bob', name: 'Bob', email: 'bob@amanah.test', public_enc_key: b64uEncode(bob.publicEncSpki), public_sign_key: b64uEncode(bob.publicSignSpki) }
    pins.pin('bob', await recipientFingerprint(bobKeys))

    const fileKey = new Uint8Array(32).fill(3)
    const myWrapped = b64uEncode(await wrapKey(owner.pubEnc, fileKey))
    const calls: CreateShare[] = []
    const deps = { pins, createShare: (_f: string, body: CreateShare) => (calls.push(body), Promise.resolve({ id: 's1' } as Share)) }
    // The server swaps in a different key for "bob".
    const swapped = { ...bobKeys, public_enc_key: b64uEncode(mallory.publicEncSpki), public_sign_key: b64uEncode(mallory.publicSignSpki) }
    const input = { fileId: 'f1', myWrappedKey: myWrapped, verified: true, role: 'viewer' as const, allowReshare: false }
    await expect(shareWithPerson({ ...input, recipient: swapped }, owner.privEnc, deps)).rejects.toBeInstanceOf(ShareBlocked)
    expect(calls).toHaveLength(0)

    // The genuine key still works and needs no re-verification.
    await shareWithPerson({ ...input, verified: false, recipient: bobKeys }, owner.privEnc, deps)
    expect(calls).toHaveLength(1)
    expect(b64uDecode(calls[0].wrapped_key)).toHaveLength(384)
  })

  it('FR-SHR-02: a new recipient needs explicit verification and is pinned on share', async () => {
    const owner = await makeUser()
    const carol = await makeUser()
    const pins = createPinStore()
    const keys: PublicKeys = { id: 'carol', name: 'Carol', email: 'carol@amanah.test', public_enc_key: b64uEncode(carol.publicEncSpki), public_sign_key: b64uEncode(carol.publicSignSpki) }
    const myWrapped = b64uEncode(await wrapKey(owner.pubEnc, new Uint8Array(32).fill(1)))
    const deps = { pins, createShare: () => Promise.resolve({ id: 's' } as Share) }
    const input = { fileId: 'f', myWrappedKey: myWrapped, recipient: keys, role: 'viewer' as const, allowReshare: false }
    await expect(shareWithPerson({ ...input, verified: false }, owner.privEnc, deps)).rejects.toBeInstanceOf(ShareBlocked)
    await shareWithPerson({ ...input, verified: true }, owner.privEnc, deps)
    expect(pins.get('carol')).toBe(await recipientFingerprint(keys))
  })
})

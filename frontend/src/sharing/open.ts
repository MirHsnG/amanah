/**
 * Open a share from its public page (SDS 5.7, FR-LNK-04/05, INV-06). The
 * fragment secret never leaves the browser: only a derived access token is
 * sent. Nothing is saved unless the signature (link kind) and the GCM tag check.
 */
import {
  b64uDecode,
  buildManifest,
  decryptContent,
  decryptMeta,
  deriveLinkAccess,
  detectType,
  importPublicSign,
  quickAccessToken,
  unwrapLinkKey,
  verifyManifest,
  type FileMeta,
} from '../crypto'
import { ApiError } from '../api/client'
import type { LinkInfo, OpenedShare } from '../api/public'

export interface PublicDeps {
  linkInfo(id: string): Promise<LinkInfo>
  openLink(id: string, accessToken: string): Promise<OpenedShare>
  downloadLink(id: string, accessToken: string): Promise<Uint8Array<ArrayBuffer>>
  reportLinkIntegrity(id: string, accessToken: string, reason: string): Promise<void>
}

export interface OpenState {
  opened: OpenedShare
  accessToken: string
  fileKey: Uint8Array<ArrayBuffer>
  meta: FileMeta
}

export class NotAvailable extends Error {}
export class Tampered extends Error {
  constructor(public reason: string) {
    super(reason)
  }
}

const is404 = (e: unknown) => e instanceof ApiError && e.status === 404

async function tryOpen(deps: PublicDeps, id: string, token: string): Promise<OpenedShare | null> {
  try {
    return await deps.openLink(id, token)
  } catch (e) {
    if (is404(e)) return null
    throw e
  }
}

async function report(deps: PublicDeps, id: string, token: string, reason: string) {
  try {
    await deps.reportLinkIntegrity(id, token, reason)
  } catch {
    // Best effort; the download stays blocked either way.
  }
}

/**
 * info.kind says whether this is a share link or a quick share, so only the
 * matching access token is derived and tried.
 */
export async function openShare(id: string, secret: Uint8Array<ArrayBuffer>, info: LinkInfo, password: string | undefined, deps: PublicDeps): Promise<OpenState> {
  let opened: OpenedShare | null
  let accessToken: string
  let fileKey: Uint8Array<ArrayBuffer>
  if (info.kind === 'link') {
    const salt = info.link_salt ? b64uDecode(info.link_salt) : undefined
    const link = await deriveLinkAccess(secret, info.has_password ? password : undefined, info.has_password ? salt : undefined)
    accessToken = link.accessToken
    opened = await tryOpen(deps, id, accessToken)
    if (!opened || opened.kind !== 'link') throw new NotAvailable()
    if (!opened.wrap_iv || !opened.wrapped_key) throw new Tampered('missing_wrapped_key')
    try {
      fileKey = await unwrapLinkKey(link.linkKey, opened.wrap_iv, opened.wrapped_key, opened.file_id)
    } catch {
      await report(deps, id, accessToken, 'decrypt_failed')
      throw new Tampered('decrypt_failed')
    }
  } else {
    accessToken = await quickAccessToken(secret)
    opened = await tryOpen(deps, id, accessToken)
    if (!opened || opened.kind !== 'quick') throw new NotAvailable()
    // For a quick share the fragment is the file key itself.
    fileKey = new Uint8Array(secret)
  }
  try {
    const meta = await decryptMeta(fileKey, b64uDecode(opened.meta_iv), b64uDecode(opened.meta_ct), opened.file_id, opened.version_id)
    return { opened, accessToken, fileKey, meta }
  } catch {
    fileKey.fill(0)
    await report(deps, id, accessToken, 'decrypt_failed')
    throw new Tampered('decrypt_failed')
  }
}

export interface DownloadedShare {
  bytes: Uint8Array<ArrayBuffer>
  meta: FileMeta
  typeWarning?: string
}

/** Download (counts against the limit), verify, decrypt. Throws Tampered on any failed check. */
export async function downloadShare(id: string, st: OpenState, deps: PublicDeps): Promise<DownloadedShare> {
  const o = st.opened
  const contentCt = await deps.downloadLink(id, st.accessToken)
  const metaCt = b64uDecode(o.meta_ct)
  const fail = async (reason: string): Promise<never> => {
    await report(deps, id, st.accessToken, reason)
    throw new Tampered(reason)
  }
  if (o.kind === 'link') {
    // Rebuild the manifest from the bytes we received; the signature must cover exactly these.
    if (!o.signer || !o.signature) return fail('signature_invalid')
    let ok = false
    try {
      const manifest = await buildManifest(o.file_id, o.version_id, o.signer.id, contentCt, metaCt)
      const pub = await importPublicSign(b64uDecode(o.signer.public_sign_key))
      ok = await verifyManifest(pub, manifest, b64uDecode(o.signature))
    } catch {
      ok = false
    }
    if (!ok) return fail('signature_invalid')
  }
  let bytes: Uint8Array<ArrayBuffer>
  let meta: FileMeta
  try {
    bytes = await decryptContent(st.fileKey, b64uDecode(o.content_iv), contentCt, o.file_id, o.version_id)
    meta = await decryptMeta(st.fileKey, b64uDecode(o.meta_iv), metaCt, o.file_id, o.version_id)
  } catch {
    return fail('decrypt_failed')
  }
  const check = detectType(bytes, meta.name)
  return { bytes, meta, typeWarning: check.ok ? undefined : check.reason }
}

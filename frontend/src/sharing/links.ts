/** Create a share link for a file we hold a wrapped key for (SDS 5.7, FR-LNK-01..03). */
import { b64uDecode, createLinkSecrets, unwrapKey } from '../crypto'
import type { CreateLink, ShareLink } from '../api/sharing'
import { buildShareUrl } from './url'

export interface LinkOptions {
  expiresAt: string
  maxDownloads?: number
  oneTime: boolean
  password?: string
}

export async function createFileLink(
  fileId: string,
  myWrappedKey: string,
  privEnc: CryptoKey,
  opts: LinkOptions,
  origin: string,
  createLink: (fileId: string, body: CreateLink) => Promise<ShareLink>,
): Promise<{ link: ShareLink; url: string }> {
  const fileKey = await unwrapKey(privEnc, b64uDecode(myWrappedKey))
  try {
    const s = await createLinkSecrets(fileKey, fileId, opts.password || undefined)
    // The server gets the wrapped key and a hash of the access token, never the secret.
    const link = await createLink(fileId, {
      wrapped_key: s.wrappedKey,
      wrap_iv: s.wrapIv,
      link_salt: s.linkSalt,
      has_password: s.hasPassword,
      access_hash: s.accessHash,
      expires_at: opts.expiresAt,
      max_downloads: opts.maxDownloads,
      one_time: opts.oneTime,
    })
    const url = buildShareUrl(origin, link.id, s.fragment)
    s.linkSecret.fill(0)
    return { link, url }
  } finally {
    fileKey.fill(0)
  }
}

/** Real bindings for the Attack Lab, using the admin's own unlocked keys for throwaway uploads. */
import * as admin from '../api/admin'
import { deletePermanent } from '../api/files'
import { createLink } from '../api/sharing'
import { b64uDecode, b64uEncode, createLinkSecrets, deriveLinkAccess, detectType, randomBytes, unwrapKey, type UnlockedKeys } from '../crypto'
import { decryptTargetMeta } from '../files/names'
import { uploadDeps } from '../files/deps'
import { uploadNewFile } from '../files/upload'
import type { LabApi } from './attacks'

export function makeLabApi(keys: UnlockedKeys, meId: string, renderUntrusted: (text: string) => Promise<boolean>): LabApi {
  return {
    labState: admin.labState,
    tamperBlob: admin.labTamperBlob,
    forgeSignature: admin.labForgeSignature,
    tamperAudit: admin.labTamperAudit,
    verifyAudit: admin.verifyAudit,
    rawRows: admin.labRawRows,
    probe: admin.probe,
    async uploadTemp(name, bytes) {
      const file = new File([bytes], name, { type: 'text/plain' })
      const row = await uploadNewFile(file, keys, meId, { folderId: null, classification: 'internal', stripMeta: false }, uploadDeps)
      // Read the name back through the normal decrypt path, as the files page would.
      const meta = await decryptTargetMeta({ fileId: row.id, wrappedKey: row.my_wrapped_key, version: row.current_version }, keys)
      return { fileId: row.id, wrappedKey: row.my_wrapped_key, readBackName: meta.name }
    },
    async createOneTimeLink(fileId, wrappedKey) {
      const fileKey = await unwrapKey(keys.privEnc, b64uDecode(wrappedKey))
      try {
        const s = await createLinkSecrets(fileKey, fileId)
        const link = await createLink(fileId, {
          wrapped_key: s.wrappedKey,
          wrap_iv: s.wrapIv,
          has_password: false,
          access_hash: s.accessHash,
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          one_time: true,
        })
        const { accessToken } = await deriveLinkAccess(s.linkSecret)
        s.linkSecret.fill(0)
        return { linkId: link.id, accessToken }
      } finally {
        fileKey.fill(0)
      }
    },
    async deleteFile(fileId) {
      // Permanent delete may require the file to be in the trash first.
      try {
        await deletePermanent(fileId)
      } catch {
        await admin.probe('DELETE', `/files/${encodeURIComponent(fileId)}`)
        await deletePermanent(fileId)
      }
    },
    detectType,
    randomB64u: (n) => b64uEncode(randomBytes(n)),
    renderUntrusted,
  }
}

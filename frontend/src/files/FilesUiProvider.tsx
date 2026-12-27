import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useToast } from '../components/Toast'
import { UploadModal } from '../components/files/UploadModal'
import { IntegrityModal, type IntegrityProblem } from '../components/files/IntegrityModal'
import { useVault } from '../vault/useVault'
import { errorText } from '../api/client'
import { downloadBlob } from '../lib/download'
import type { FileRow, FileVersion } from '../api/files'
import { FilesUiContext, type FilesUi, type UploadTarget } from './context'
import { fetchVerified } from './download'
import { downloadDeps } from './deps'
import { decryptTargetMeta } from './names'

export function FilesUiProvider({ children }: { children: ReactNode }) {
  const { keys, user } = useVault()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [currentFolder, setCurrentFolder] = useState<string | null>(null)
  const [uploadTarget, setUploadTarget] = useState<UploadTarget | null>(null)
  const [problem, setProblem] = useState<IntegrityProblem | null>(null)

  const openUpload = useCallback(
    (target?: UploadTarget) => setUploadTarget(target ?? { kind: 'new', folderId: currentFolder }),
    [currentFolder],
  )

  const download = useCallback(
    async (row: FileRow, version?: FileVersion, opts: { save?: boolean; quiet?: boolean } = {}) => {
      const save = opts.save ?? true
      if (!keys || !user) return null
      const v = version ?? row.current_version
      try {
        const res = await fetchVerified(row.id, row.my_wrapped_key, v, keys, downloadDeps(user.id))
        if (!res.ok) {
          let fileName = 'This file'
          try {
            fileName = (await decryptTargetMeta({ fileId: row.id, wrappedKey: row.my_wrapped_key, version: v }, keys)).name
          } catch {
            // Name unreadable too; keep the generic label.
          }
          setProblem({ fileName, reason: res.reason, message: res.message, reported: res.reported })
          return res
        }
        if (save) downloadBlob(new Blob([res.bytes], { type: res.meta.type || 'application/octet-stream' }), res.meta.name)
        if (!opts.quiet) toast(`Verified sender: ${res.signer.name}`, 'success')
        if (res.typeWarning) toast(`Warning: ${res.typeWarning}. Open it with care.`, 'warning')
        return res
      } catch (err) {
        toast(errorText(err), 'error')
        return null
      }
    },
    [keys, user, toast],
  )

  const value = useMemo<FilesUi>(
    () => ({ query, setQuery, currentFolder, setCurrentFolder, openUpload, download }),
    [query, currentFolder, openUpload, download],
  )

  return (
    <FilesUiContext.Provider value={value}>
      {children}
      <UploadModal target={uploadTarget} onClose={() => setUploadTarget(null)} />
      <IntegrityModal problem={problem} onClose={() => setProblem(null)} />
    </FilesUiContext.Provider>
  )
}

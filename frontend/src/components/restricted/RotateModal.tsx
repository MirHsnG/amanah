/**
 * Rotate a file key (WORKFLOW 6.2, FR-SHR-07). The owner picks who keeps
 * access; everyone else, and every link, is cut off from future reads.
 */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound } from 'lucide-react'
import { Button } from '../Button'
import { Modal } from '../Modal'
import { Spinner } from '../Spinner'
import { useToast } from '../Toast'
import * as sharingApi from '../../api/sharing'
import type { FileRow } from '../../api/files'
import { ApiError, errorText } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { rotateFileKey } from '../../restricted/rotate'
import { rotateDeps } from '../../restricted/deps'

export interface RotateModalProps {
  file: Pick<FileRow, 'id' | 'classification'> | null
  name: string
  onClose: () => void
  onDone?: () => void
}

export function RotateModal({ file, name, onClose, onDone }: RotateModalProps) {
  const { keys, user } = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const restricted = file?.classification === 'restricted'
  const shares = useQuery({
    queryKey: ['shares', file?.id],
    queryFn: () => sharingApi.listShares(file!.id),
    enabled: !!file && !restricted,
  })
  const [keep, setKeep] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  // Default: keep everyone who still has a valid share.
  useEffect(() => {
    setKeep(new Set((shares.data ?? []).filter((s) => s.valid).map((s) => s.recipient.id)))
  }, [shares.data])

  async function run() {
    if (!file || !keys || !user) return
    setBusy(true)
    try {
      await rotateFileKey({ fileId: file.id, me: user.id, keep: [...keep], keys }, rotateDeps(user.id))
      toast('File key rotated. Old keys and all links no longer work.', 'success')
      void qc.invalidateQueries({ queryKey: ['files'] })
      void qc.invalidateQueries({ queryKey: ['file', file.id] })
      void qc.invalidateQueries({ queryKey: ['shares', file.id] })
      void qc.invalidateQueries({ queryKey: ['links'] })
      onDone?.()
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'stale_epoch') {
        toast('The file changed meanwhile. Reloaded; please try again.', 'warning')
        void qc.invalidateQueries({ queryKey: ['file', file.id] })
      } else toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!file}
      onClose={busy ? () => undefined : onClose}
      title={`Rotate key for "${name}"`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={<KeyRound className="h-4 w-4" />} loading={busy} onClick={() => void run()}>
            Rotate key
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-body">
        <p>
          Your browser downloads every version, decrypts it, and encrypts it again under a new random key. Only the people you keep get the new key. All
          share links are revoked.
        </p>
        <p className="rounded-xl bg-amber-50 p-3 text-amber-700">Anyone who already downloaded a copy keeps that copy. Rotation protects future access.</p>
        {restricted ? (
          <p>Restricted files have no direct recipients. The three approvers receive new key shares.</p>
        ) : shares.isLoading ? (
          <Spinner />
        ) : !shares.data?.length ? (
          <p className="text-muted">Nobody else has access. Only you will hold the new key.</p>
        ) : (
          <fieldset>
            <legend className="mb-2 font-medium text-ink">Keep access for</legend>
            <ul className="space-y-1">
              {shares.data.map((s) => (
                <li key={s.id}>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={keep.has(s.recipient.id)}
                      onChange={(e) => {
                        const next = new Set(keep)
                        if (e.target.checked) next.add(s.recipient.id)
                        else next.delete(s.recipient.id)
                        setKeep(next)
                      }}
                    />
                    <span className="text-ink">{s.recipient.name}</span>
                    <span className="text-xs text-muted">{s.recipient.email}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </div>
    </Modal>
  )
}

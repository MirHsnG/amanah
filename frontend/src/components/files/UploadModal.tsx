import { ALLOWED_TYPES_MESSAGE } from '../../crypto'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Button } from '../Button'
import { Dropzone } from '../Dropzone'
import { Modal } from '../Modal'
import { Spinner } from '../Spinner'
import { Toggle } from '../Toggle'
import { useVault } from '../../vault/useVault'
import { errorText } from '../../api/client'
import { formatBytes } from '../../lib/format'
import { uploadNewFile, uploadNewVersion, MAX_FILE_BYTES, type UploadStage } from '../../files/upload'
import { uploadDeps } from '../../files/deps'
import type { UploadTarget } from '../../files/context'
import type { UploadMeta } from '../../api/files'

type Level = UploadMeta['classification']

interface Row {
  key: number
  name: string
  size: number
  stage: UploadStage
  note?: string
}

let nextKey = 1

export function UploadModal({ target, onClose }: { target: UploadTarget | null; onClose: () => void }) {
  const { keys, user } = useVault()
  const qc = useQueryClient()
  const [strip, setStrip] = useState(true)
  const defaultLevel = user?.settings?.default_classification
  const [level, setLevel] = useState<Level>(
    defaultLevel === 'public' || defaultLevel === 'confidential' ? defaultLevel : 'internal',
  )
  const [rows, setRows] = useState<Row[]>([])
  const busy = rows.some((r) => !['Done', 'Error', 'Queued'].includes(r.stage))

  function update(key: number, stage: UploadStage, note?: string) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, stage, note: note ?? r.note } : r)))
  }

  async function onFiles(files: File[]) {
    if (!keys || !user || !target) return
    const list = target.kind === 'version' ? files.slice(0, 1) : files
    const added = list.map((f) => ({ key: nextKey++, name: f.name, size: f.size, stage: 'Queued' as UploadStage }))
    setRows((rs) => [...rs, ...added])
    // One at a time keeps memory low on small laptops (NFR-PERF-01).
    for (let i = 0; i < list.length; i++) {
      const key = added[i].key
      const onStage = (s: UploadStage, note?: string) => update(key, s, note)
      try {
        if (target.kind === 'new') {
          await uploadNewFile(list[i], keys, user.id, { folderId: target.folderId, classification: level, stripMeta: strip, onStage }, uploadDeps)
        } else {
          await uploadNewVersion(list[i], target.row, keys, user.id, { stripMeta: strip, onStage }, uploadDeps)
        }
      } catch (err) {
        update(key, 'Error', errorText(err))
      }
    }
    void qc.invalidateQueries({ queryKey: ['files'] })
    void qc.invalidateQueries({ queryKey: ['file'] })
    void qc.invalidateQueries({ queryKey: ['usage'] })
  }

  // Files dropped onto the page arrive with the target: start them right away.
  const started = useRef<UploadTarget | null>(null)
  useEffect(() => {
    if (target && target !== started.current && target.kind === 'new' && target.files?.length) {
      started.current = target
      void onFiles(target.files)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  function close() {
    if (busy) return
    setRows([])
    onClose()
  }

  const title = target?.kind === 'version' ? `Upload new version of ${target.name}` : 'Upload files'

  return (
    <Modal
      open={target !== null}
      onClose={close}
      title={title}
      footer={
        <Button variant="outline" onClick={close} disabled={busy}>
          {rows.length && !busy ? 'Done' : 'Close'}
        </Button>
      }
    >
      <div className="space-y-4">
        <Dropzone
          onFiles={(f) => void onFiles(f)}
          multiple={target?.kind !== 'version'}
          hint={`Encrypted in your browser before upload. Up to ${formatBytes(MAX_FILE_BYTES)} per file.`}
        />
        <p className="mt-2 text-xs text-muted">{ALLOWED_TYPES_MESSAGE}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Toggle checked={strip} onChange={setStrip} label="Remove hidden metadata" disabled={busy} />
            <p className="mt-1 pl-[3.25rem] text-xs text-muted">Camera details and GPS location in JPEG, PNG and WebP photos; author and title in PDFs.</p>
          </div>
          {target?.kind === 'new' && (
            <label className="flex items-center gap-2 text-sm text-body">
              Classification
              <select className="field h-9 w-auto py-1" value={level} onChange={(e) => setLevel(e.target.value as Level)} disabled={busy}>
                <option value="public">Public</option>
                <option value="internal">Internal</option>
                <option value="confidential">Confidential</option>
              </select>
            </label>
          )}
        </div>
        {rows.length > 0 && (
          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.key} className="rounded-xl border border-slate-100 p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-ink">{r.name}</span>
                  <span className="text-xs text-muted">{formatBytes(r.size)}</span>
                  {r.stage === 'Done' ? (
                    <CheckCircle2 className="h-4 w-4 text-success" aria-label="Done" />
                  ) : r.stage === 'Error' ? (
                    <XCircle className="h-4 w-4 text-danger" aria-label="Error" />
                  ) : r.stage === 'Queued' ? null : (
                    <Spinner className="h-4 w-4" />
                  )}
                  <span className={r.stage === 'Error' ? 'text-xs text-danger' : 'text-xs text-muted'}>{r.stage}</span>
                </div>
                {r.note && <p className={r.stage === 'Error' ? 'mt-1 text-xs text-danger' : 'mt-1 text-xs text-muted'}>{r.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}

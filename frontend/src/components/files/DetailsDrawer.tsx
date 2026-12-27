import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Download, KeyRound, ShieldCheck, Upload } from 'lucide-react'
import { Avatar } from '../Avatar'
import { Button } from '../Button'
import { ClassificationBadge } from '../ClassificationBadge'
import { Drawer } from '../Drawer'
import { FileIcon } from '../FileIcon'
import { Pill } from '../Pill'
import { Spinner } from '../Spinner'
import { VerifiedBadge } from '../VerifiedBadge'
import { useToast } from '../Toast'
import { getFile, type FileVersion } from '../../api/files'
import { b64uDecode, toHex } from '../../crypto'
import { useVault } from '../../vault/useVault'
import { useFilesUi } from '../../files/context'
import { metaName, useDecryptedMetas, type MetaTarget } from '../../files/names'
import { formatBytes, formatDate } from '../../lib/format'
import { RotateModal } from '../restricted/RotateModal'

interface ApproverRef {
  user: { id: string; name: string; email: string }
  x: number
}

const AUTO_VERIFY_LIMIT = 5 * 1024 * 1024

type SigState = { kind: 'idle' } | { kind: 'running' } | { kind: 'ok'; signer: string; fp: string } | { kind: 'bad'; reason: string }

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2.5 text-sm last:border-0">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-ink">{children}</dd>
    </div>
  )
}

function hexOf(b64u: string): string {
  try {
    return toHex(b64uDecode(b64u))
  } catch {
    return b64u
  }
}

export function DetailsDrawer({ fileId, onClose }: { fileId: string | null; onClose: () => void }) {
  const { keys } = useVault()
  const ui = useFilesUi()
  const toast = useToast()
  const { data: file, isLoading } = useQuery({ queryKey: ['file', fileId], queryFn: () => getFile(fileId!), enabled: fileId !== null })
  const [sig, setSig] = useState<SigState>({ kind: 'idle' })
  const [rotateOpen, setRotateOpen] = useState(false)

  const targets = useMemo<MetaTarget[]>(
    () => (file ? file.versions.map((v) => ({ fileId: file.id, wrappedKey: file.my_wrapped_key, version: v })) : []),
    [file],
  )
  const metaOf = useDecryptedMetas(targets, keys)
  const current = file?.current_version
  const meta = current ? metaOf(current) : undefined
  const name = metaName(meta)

  async function verify() {
    if (!file) return
    setSig({ kind: 'running' })
    const res = await ui.download(file, undefined, { save: false, quiet: true })
    if (res?.ok) setSig({ kind: 'ok', signer: res.signer.name, fp: res.signerFingerprint })
    else setSig({ kind: 'bad', reason: res && !res.ok ? res.reason : 'error' })
  }

  // Small files are verified as soon as the drawer opens; big ones on demand.
  const autoId = file && file.current_version.blob_size <= AUTO_VERIFY_LIMIT && !file.deleted_at ? `${file.id}:${file.current_version.id}` : null
  useEffect(() => {
    setSig({ kind: 'idle' })
    if (autoId) void verify()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoId])

  const canUploadVersion = file && !file.deleted_at && (file.my_role === 'owner' || file.my_role === 'editor')
  const hash = current ? hexOf(current.content_sha256) : ''

  return (
    <Drawer open={fileId !== null} onClose={onClose} title="File details">
      {isLoading || !file || !current ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <FileIcon name={meta && !('error' in meta) ? meta.name : ''} mime={meta && !('error' in meta) ? meta.type : undefined} className="h-12 w-12" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{name}</p>
              <ClassificationBadge level={file.classification} />
            </div>
          </div>
          <dl>
            <Row label="Owner">{file.owner.name}</Row>
            <Row label="Size">{meta && !('error' in meta) ? formatBytes(meta.size) : formatBytes(current.blob_size)}</Row>
            <Row label="Created">{formatDate(file.created_at)}</Row>
            <Row label="Modified">{formatDate(file.updated_at)}</Row>
            <Row label="Version">v{current.version_no}</Row>
            <Row label="Ciphertext SHA-256">
              <span className="inline-flex items-center gap-1">
                <span className="font-mono text-xs" title={hash}>
                  {hash.slice(0, 16)}…{hash.slice(-8)}
                </span>
                <button
                  type="button"
                  aria-label="Copy hash"
                  className="rounded p-1 text-muted hover:bg-slate-100"
                  onClick={() => void navigator.clipboard?.writeText(hash).then(() => toast('Hash copied'))}
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </span>
            </Row>
            <Row label="Signed by">{file.signers[current.signer_id]?.name ?? 'Unknown'}</Row>
            <Row label="Signature">
              {sig.kind === 'ok' ? (
                <span className="inline-flex flex-col items-end gap-1">
                  <VerifiedBadge state="verified" />
                  <span className="font-mono text-[10px] text-muted">{sig.fp}</span>
                </span>
              ) : sig.kind === 'bad' ? (
                <Pill tone="red">Failed: {sig.reason}</Pill>
              ) : sig.kind === 'running' ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <Button size="sm" variant="outline" icon={<ShieldCheck className="h-4 w-4" />} onClick={() => void verify()} disabled={!!file.deleted_at}>
                  Verify signature
                </Button>
              )}
            </Row>
          </dl>

          {file.my_role === 'owner' && !file.deleted_at && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-sm">
              <span className="text-body">Key epoch {file.key_epoch}. Rotate after removing someone.</span>
              <Button size="sm" variant="outline" icon={<KeyRound className="h-4 w-4" />} onClick={() => setRotateOpen(true)}>
                Rotate key
              </Button>
            </div>
          )}

          {file.classification === 'restricted' && file.my_role === 'owner' && (
            <div className="space-y-2 rounded-xl border border-red-100 bg-red-50/50 p-3 text-sm">
              <p className="font-medium text-ink">Restricted: 2 of 3 approvers must agree</p>
              <p className="text-body">Send this file id to someone who needs access; they request it on their Approvals page.</p>
              <span className="flex items-center gap-1">
                <code className="break-all font-mono text-xs text-ink">{file.id}</code>
                <button
                  type="button"
                  aria-label="Copy file id"
                  className="rounded p-1 text-muted hover:bg-slate-100"
                  onClick={() => void navigator.clipboard?.writeText(file.id).then(() => toast('File id copied'))}
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </span>
              <ul className="space-y-1">
                {((file.approvers ?? []) as ApproverRef[]).map((a) => (
                  <li key={a.user.id} className="flex items-center gap-2">
                    <Avatar name={a.user.name} />
                    <span className="flex-1 truncate text-ink">{a.user.name}</span>
                    <Pill tone="gray">share {a.x}</Pill>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {file.shares && (
            <div>
              <h3 className="mb-2 text-sm">Who has access</h3>
              <ul className="space-y-2">
                <li className="flex items-center gap-3 text-sm">
                  <Avatar name={file.owner.name} />
                  <span className="flex-1 truncate text-ink">{file.owner.name}</span>
                  <Pill tone="violet">owner</Pill>
                </li>
                {file.shares.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 text-sm">
                    <Avatar name={s.recipient.name} />
                    <span className="flex-1 truncate text-ink">{s.recipient.name}</span>
                    <Pill tone={s.valid ? 'gray' : 'amber'}>{s.valid ? s.role : `${s.role} (expired)`}</Pill>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Active links: {(file.links ?? []).filter((l) => l.active).length}</p>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm">Version history</h3>
              {canUploadVersion && (
                <Button size="sm" variant="outline" icon={<Upload className="h-4 w-4" />} onClick={() => ui.openUpload({ kind: 'version', row: file, name })}>
                  Upload new version
                </Button>
              )}
            </div>
            <ul className="space-y-2">
              {file.versions.map((v: FileVersion) => (
                <li key={v.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-2 text-sm">
                  <Pill tone={v.id === current.id ? 'blue' : 'gray'}>v{v.version_no}</Pill>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-ink">{metaName(metaOf(v))}</p>
                    <p className="text-xs text-muted">
                      {formatDate(v.created_at)} · {file.signers[v.signer_id]?.name ?? 'Unknown'} · {formatBytes(v.blob_size)}
                    </p>
                  </div>
                  {!file.deleted_at && (
                    <button type="button" aria-label={`Download version ${v.version_no}`} className="rounded-lg p-1.5 text-muted hover:bg-slate-100" onClick={() => void ui.download(file, v)}>
                      <Download className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <RotateModal file={rotateOpen && file ? file : null} name={name} onClose={() => setRotateOpen(false)} />
    </Drawer>
  )
}

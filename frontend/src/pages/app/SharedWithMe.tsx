import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Info, Share2, ShieldCheck, Upload, Users2, XCircle } from 'lucide-react'
import { ClassificationBadge, EmptyState, FileIcon, GlassCard, Pill, Spinner, Table, VerifiedBadge, useToast, type Column } from '../../components'
import { RowMenu, type MenuItem } from '../../components/files/RowMenu'
import { ConfirmModal } from '../../components/files/Dialogs'
import { DetailsDrawer } from '../../components/files/DetailsDrawer'
import { ShareModal } from '../../components/sharing/ShareModal'
import * as api from '../../api/files'
import type { FileRow } from '../../api/files'
import { errorText } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { useFilesUi } from '../../files/context'
import { metaName, useDecryptedMetas } from '../../files/names'
import { formatBytes, formatDate } from '../../lib/format'

type Verify = 'running' | 'verified' | 'failed'

function shareLimits(row: FileRow): string {
  const s = row.share
  if (!s) return '-'
  const parts: string[] = []
  if (s.expires_at) parts.push(`until ${formatDate(s.expires_at)}`)
  if (s.max_downloads !== null) parts.push(`${Math.max(0, s.max_downloads - s.downloads)} downloads left`)
  return parts.length ? parts.join(' · ') : 'No limit'
}

export default function SharedWithMe() {
  const { keys } = useVault()
  const ui = useFilesUi()
  const toast = useToast()
  const [sharing, setSharing] = useState<{ row: FileRow; name: string } | null>(null)
  const qc = useQueryClient()
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [removing, setRemoving] = useState<{ row: FileRow; name: string } | null>(null)
  // Verification state is per version, in memory only.
  const [verified, setVerified] = useState<Record<string, Verify>>({})

  const q = useQuery({ queryKey: ['files', 'shared'], queryFn: () => api.listFiles('shared') })
  const rows = useMemo(() => q.data ?? [], [q.data])
  const targets = useMemo(() => rows.map((r) => ({ fileId: r.id, wrappedKey: r.my_wrapped_key, version: r.current_version })), [rows])
  const metaOf = useDecryptedMetas(targets, keys)
  const search = ui.query.trim().toLowerCase()
  const visible = rows.filter((r) => !search || metaName(metaOf(r.current_version)).toLowerCase().includes(search))

  const [confirmVerify, setConfirmVerify] = useState<FileRow | null>(null)

  async function run(row: FileRow, save: boolean) {
    const vid = row.current_version.id
    // Already verified this session: no second fetch (each fetch counts as a download).
    if (!save && verified[vid] === 'verified') return
    setVerified((v) => ({ ...v, [vid]: 'running' }))
    const res = await ui.download(row, undefined, { save, quiet: !save })
    setVerified((v) => ({ ...v, [vid]: res?.ok ? 'verified' : 'failed' }))
    // A download counts against the share limit.
    if (save) void qc.invalidateQueries({ queryKey: ['files', 'shared'] })
  }

  /** With a download limit, verifying uses up one download: ask first (FR-SHR-04). */
  function verifyFor(row: FileRow) {
    if (verified[row.current_version.id] === 'verified') return
    if (row.share && row.share.max_downloads !== null) setConfirmVerify(row)
    else void run(row, false)
  }

  function menu(row: FileRow, name: string): MenuItem[] {
    const items: MenuItem[] = [
      { label: 'Download', icon: Download, onSelect: () => void run(row, true) },
      { label: 'Verify sender', icon: ShieldCheck, onSelect: () => verifyFor(row) },
      { label: 'Details', icon: Info, onSelect: () => setDetailsId(row.id) },
    ]
    if (row.share?.allow_reshare && row.classification !== 'restricted') items.push({ label: 'Share', icon: Share2, onSelect: () => setSharing({ row, name }) })
    if (row.my_role === 'editor') items.push({ label: 'Upload new version', icon: Upload, onSelect: () => ui.openUpload({ kind: 'version', row, name }) })
    if (row.share) items.push({ label: 'Remove from my list', icon: XCircle, danger: true, onSelect: () => setRemoving({ row, name }) })
    return items
  }

  function badge(row: FileRow) {
    const s = verified[row.current_version.id]
    if (s === 'running') return <Spinner className="h-4 w-4" />
    if (s === 'verified') return <VerifiedBadge state="verified" />
    if (s === 'failed') return <Pill tone="red">Check failed</Pill>
    return (
      <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={(e) => (e.stopPropagation(), verifyFor(row))}>
        Verify
      </button>
    )
  }

  const columns: Column<FileRow>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (r) => {
        const m = metaOf(r.current_version)
        const ok = m && !('error' in m) ? m : undefined
        return (
          <div className="flex min-w-0 items-center gap-3">
            <FileIcon name={ok?.name ?? ''} mime={ok?.type} />
            <span className="truncate font-medium text-ink">{metaName(m)}</span>
          </div>
        )
      },
    },
    { key: 'from', header: 'From', render: (r) => <span className="text-ink">{r.owner.name}</span> },
    { key: 'sender', header: 'Sender', render: badge },
    { key: 'role', header: 'Role', render: (r) => <Pill tone={r.my_role === 'editor' ? 'violet' : 'gray'}>{r.my_role}</Pill> },
    { key: 'size', header: 'Size', render: (r) => formatBytes(r.current_version.blob_size) },
    { key: 'class', header: 'Classification', render: (r) => <ClassificationBadge level={r.classification} /> },
    { key: 'limits', header: 'Access', render: (r) => <span className="text-xs text-muted">{shareLimits(r)}</span> },
    { key: 'menu', header: '', className: 'w-10', render: (r) => <RowMenu label={metaName(metaOf(r.current_version))} items={menu(r, metaName(metaOf(r.current_version)))} /> },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Shared with me</h1>
        <p className="text-sm text-muted">Every download checks the sender's signature before anything is saved.</p>
      </div>
      <GlassCard className="p-2">
        {q.isLoading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : q.isError ? (
          <EmptyState title="Could not load shared files" description={errorText(q.error)} />
        ) : (
          <Table
            columns={columns}
            rows={visible}
            rowKey={(r) => r.id}
            onRowClick={(r) => setDetailsId(r.id)}
            empty={<EmptyState icon={Users2} title={search ? 'No matches' : 'Nothing here yet'} description="Files other people share with you will appear here." />}
          />
        )}
      </GlassCard>
      <DetailsDrawer fileId={detailsId} onClose={() => setDetailsId(null)} />
      <ShareModal row={sharing?.row ?? null} name={sharing?.name ?? ''} onClose={() => setSharing(null)} />
      <ConfirmModal
        open={confirmVerify !== null}
        title="Verify the sender?"
        confirm="Verify"
        onConfirm={async () => {
          if (!confirmVerify) return
          await run(confirmVerify, false)
          void qc.invalidateQueries({ queryKey: ['files', 'shared'] })
        }}
        onClose={() => setConfirmVerify(null)}
      >
        <p>
          Verifying downloads the encrypted file and counts as one of your{' '}
          {confirmVerify?.share?.max_downloads != null ? Math.max(0, confirmVerify.share.max_downloads - confirmVerify.share.downloads) : 0} remaining downloads.
        </p>
      </ConfirmModal>
      <ConfirmModal
        open={removing !== null}
        title="Remove from your list?"
        confirm="Remove"
        danger
        onConfirm={async () => {
          if (!removing?.row.share) return
          try {
            await api.removeShare(removing.row.share.id)
            toast('Removed from your list', 'success')
            void qc.invalidateQueries({ queryKey: ['files', 'shared'] })
          } catch (err) {
            toast(errorText(err), 'error')
          }
        }}
        onClose={() => setRemoving(null)}
      >
        <p>
          Your wrapped copy of the key for <span className="font-medium text-ink">{removing?.name}</span> is deleted. The owner can share it again.
        </p>
      </ConfirmModal>
    </div>
  )
}

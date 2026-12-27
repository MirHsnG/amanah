/**
 * My share links (WORKFLOW 6.4, FR-LNK-07). Link secrets are never stored, so
 * existing links can be extended or revoked but not copied again.
 */
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Link2 } from 'lucide-react'
import { Button, EmptyState, GlassCard, Modal, Pill, Spinner, Table, useToast, type Column } from '../../components'
import { ConfirmModal } from '../../components/files/Dialogs'
import { LINK_STATUS_TONE } from '../../sharing/status'
import * as api from '../../api/files'
import * as sharingApi from '../../api/sharing'
import type { ShareLink } from '../../api/sharing'
import { errorText } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { metaName, useDecryptedMetas, type MetaTarget } from '../../files/names'
import { expiryFromNow } from '../../sharing/url'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'

type Tab = 'active' | 'history'

const EXTEND_CHOICES = [
  { hours: 1, label: '1 hour from now' },
  { hours: 24, label: '1 day from now' },
  { hours: 24 * 7, label: '7 days from now' },
  { hours: 24 * 30, label: '30 days from now' },
]

export default function Links() {
  const { keys } = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('active')
  const [extending, setExtending] = useState<ShareLink | null>(null)
  const [extendHours, setExtendHours] = useState('168')
  const [busy, setBusy] = useState(false)
  const [revoking, setRevoking] = useState<ShareLink | null>(null)

  const links = useQuery({ queryKey: ['links'], queryFn: sharingApi.listLinks })
  const files = useQuery({ queryKey: ['files', 'mine', 'all'], queryFn: () => api.listFiles('mine') })

  const rowsById = useMemo(() => new Map((files.data ?? []).map((r) => [r.id, r])), [files.data])
  const targets = useMemo<MetaTarget[]>(
    () => (files.data ?? []).map((r) => ({ fileId: r.id, wrappedKey: r.my_wrapped_key, version: r.current_version })),
    [files.data],
  )
  const metaOf = useDecryptedMetas(targets, keys)

  const all = links.data ?? []
  const shown = all.filter((l) => (tab === 'active' ? l.status === 'active' : l.status !== 'active'))

  function fileName(l: ShareLink) {
    const row = rowsById.get(l.file_id)
    return row ? metaName(metaOf(row.current_version)) : 'File not in My Files'
  }

  async function extend() {
    if (!extending) return
    setBusy(true)
    try {
      await sharingApi.extendLink(extending.id, expiryFromNow(Number(extendHours)))
      toast('Expiry updated', 'success')
      setExtending(null)
      void qc.invalidateQueries({ queryKey: ['links'] })
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const columns: Column<ShareLink>[] = [
    { key: 'file', header: 'File', render: (l) => <span className="font-medium text-ink">{fileName(l)}</span> },
    { key: 'created', header: 'Created', render: (l) => formatDate(l.created_at) },
    { key: 'expires', header: 'Expires', render: (l) => formatDate(l.expires_at) },
    { key: 'downloads', header: 'Downloads', render: (l) => `${l.downloads} / ${l.max_downloads ?? '∞'}${l.one_time ? ' (one-time)' : ''}` },
    { key: 'pw', header: 'Password', render: (l) => (l.has_password ? 'Yes' : 'No') },
    { key: 'status', header: 'Status', render: (l) => <Pill tone={LINK_STATUS_TONE[l.status]}>{l.status}</Pill> },
    {
      key: 'actions',
      header: '',
      render: (l) => (
        <div className="flex items-center justify-end gap-1">
          <span title="The link's key was never stored, so it cannot be copied again. Create a new link instead.">
            <Button size="sm" variant="ghost" disabled icon={<Copy className="h-3.5 w-3.5" />} aria-label="Copy not available">
              Copy
            </Button>
          </span>
          {l.status === 'active' && (
            <>
              <Button size="sm" variant="ghost" onClick={() => setExtending(l)}>
                Extend
              </Button>
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRevoking(l)}>
                Revoke
              </Button>
            </>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Share links</h1>
        <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-medium" role="tablist">
          {(['active', 'history'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn('rounded-lg px-4 py-1.5', tab === t ? 'bg-white text-ink shadow-sm' : 'text-body')}
            >
              {t === 'active' ? 'Active' : 'History'}
            </button>
          ))}
        </div>
      </div>
      <GlassCard>
        {links.isLoading ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : links.isError ? (
          <EmptyState title="Could not load links" description={errorText(links.error)} />
        ) : (
          <Table
            columns={columns}
            rows={shown}
            rowKey={(l) => l.id}
            empty={
              <EmptyState
                icon={Link2}
                title={tab === 'active' ? 'No active links' : 'No past links'}
                description="Create a link from a file's Share menu. Its key lives only in the link itself."
              />
            }
          />
        )}
      </GlassCard>

      <Modal
        open={!!extending}
        onClose={() => setExtending(null)}
        title="Extend link"
        footer={
          <>
            <Button variant="ghost" onClick={() => setExtending(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => void extend()}>
              Save
            </Button>
          </>
        }
      >
        <label className="space-y-1 text-sm">
          <span className="font-medium text-ink">New expiry (at most 30 days)</span>
          <select className="field" value={extendHours} onChange={(e) => setExtendHours(e.target.value)}>
            {EXTEND_CHOICES.map((c) => (
              <option key={c.hours} value={String(c.hours)}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </Modal>

      <ConfirmModal
        open={!!revoking}
        title="Revoke link?"
        confirm="Revoke"
        danger
        onClose={() => setRevoking(null)}
        onConfirm={async () => {
          if (!revoking) return
          try {
            await sharingApi.revokeLink(revoking.id)
            toast('Link revoked', 'success')
            void qc.invalidateQueries({ queryKey: ['links'] })
          } catch (err) {
            toast(errorText(err), 'error')
          }
        }}
      >
        Anyone holding the link for <span className="font-medium text-ink">{revoking ? fileName(revoking) : ''}</span> loses access immediately.
      </ConfirmModal>
    </div>
  )
}

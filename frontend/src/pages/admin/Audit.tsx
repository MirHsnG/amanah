import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, ShieldCheck, ShieldX } from 'lucide-react'
import { getAudit, plantCanary, verifyAudit, type AuditEntry, type AuditFilters, type VerifyResult } from '../../api/admin'
import { errorText } from '../../api/client'
import type { FileRow } from '../../api/files'
import { Button, Dropzone, GlassCard, Input, Spinner, useToast } from '../../components'
import { uploadNewFile } from '../../files/upload'
import { EVENT_NAMES, eventLabel } from '../../lib/events'
import { formatDate } from '../../lib/format'
import { cn } from '../../lib/cn'
import { useVault } from '../../vault/useVault'

function detailsText(d: unknown): string {
  if (d === null || d === undefined) return ''
  try {
    return JSON.stringify(d)
  } catch {
    return String(d)
  }
}

/** A decoy that looks valuable; the bytes are fake. */
function decoyFile(): File {
  const csv = 'site,username,password\nbank.example,admin,Winter2026!\nmail.example,ops,Hunter2-fake\n'
  return new File([csv], 'passwords-backup.csv', { type: 'text/csv' })
}

function CanaryCard() {
  const { keys, user } = useVault()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const plant = async (file: File) => {
    if (!keys || !user) return
    setBusy(true)
    try {
      // Same encrypt, wrap and sign pipeline as a normal upload; only the endpoint differs.
      await uploadNewFile(file, keys, user.id, { folderId: null, classification: 'confidential', stripMeta: false }, {
        uploadFile: async (meta, blob) => (await plantCanary(meta, blob)) as unknown as FileRow,
      })
      toast(`Canary ${file.name} planted`, 'success')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <GlassCard className="space-y-3 p-5">
      <h2 className="text-lg">Canary files</h2>
      <p className="text-sm text-body">
        A canary is a decoy file nobody should ever touch. Any access to it by someone other than the admin raises a
        high-severity alert, which catches an insider or a stolen account browsing where it should not.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button loading={busy} onClick={() => plant(decoyFile())}>
          Plant passwords-backup.csv
        </Button>
        <span className="text-xs text-muted">or drop your own decoy:</span>
      </div>
      <Dropzone onFiles={(fs) => fs[0] && plant(fs[0])} hint="Encrypted in this browser like any upload" />
    </GlassCard>
  )
}

export default function Audit() {
  const toast = useToast()
  const [filters, setFilters] = useState<AuditFilters>({ page: 1 })
  const [verify, setVerify] = useState<VerifyResult | null>(null)
  const [verifying, setVerifying] = useState(false)
  const audit = useQuery({
    queryKey: ['admin', 'audit', filters],
    // The "To" day is inclusive: send its last second, like Activity does.
    queryFn: () => getAudit({ ...filters, to: filters.to ? `${filters.to}T23:59:59` : undefined }),
  })
  const set = (patch: AuditFilters) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }))
  const data = audit.data
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1

  const runVerify = async () => {
    setVerifying(true)
    try {
      setVerify(await verifyAudit())
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setVerifying(false)
    }
  }

  const row = (e: AuditEntry) => {
    const bad = verify && !verify.ok && verify.first_bad_seq === e.seq
    return (
      <tr key={e.seq} className={cn('border-b border-slate-100 align-top', bad && 'bg-red-50 text-danger')}>
        <td className="px-3 py-2 font-mono">{e.seq}</td>
        <td className="whitespace-nowrap px-3 py-2">{formatDate(e.ts)}</td>
        <td className="px-3 py-2">{eventLabel(e.event)}</td>
        <td className="px-3 py-2">{e.actor_label ?? '-'}</td>
        <td className="px-3 py-2 font-mono text-xs">{e.ip ?? ''}</td>
        <td className="max-w-[10rem] truncate px-3 py-2 text-xs" title={e.device ?? ''}>
          {e.device ?? ''}
        </td>
        <td className="px-3 py-2 text-xs">{e.target_type ? `${e.target_type} ${e.target_id?.slice(0, 8) ?? ''}` : ''}</td>
        <td className="max-w-xs break-all px-3 py-2 font-mono text-xs">{detailsText(e.details)}</td>
      </tr>
    )
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Audit log</h1>

      <GlassCard className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-4">
          <Button size="lg" loading={verifying} onClick={runVerify} icon={<ShieldCheck className="h-5 w-5" />}>
            Verify chain
          </Button>
          {verify?.ok && (
            <span className="flex items-center gap-2 rounded-full bg-green-50 px-4 py-2 font-semibold text-success">
              <ShieldCheck className="h-5 w-5" /> Chain intact ({verify.checked} entries)
            </span>
          )}
          {verify && !verify.ok && (
            <span className="flex items-center gap-2 rounded-full bg-red-50 px-4 py-2 font-semibold text-danger">
              <ShieldX className="h-5 w-5" /> Chain broken at entry #{verify.first_bad_seq}: {verify.reason}
            </span>
          )}
        </div>
        {data && (
          <p className="flex items-center gap-2 text-xs text-muted">
            Head hash: <code className="break-all font-mono text-ink">{data.head_hash}</code>
            <button
              type="button"
              aria-label="Copy head hash"
              className="rounded p-1 hover:bg-slate-100"
              onClick={() => navigator.clipboard.writeText(data.head_hash).then(() => toast('Copied', 'success'))}
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </p>
        )}
      </GlassCard>

      <GlassCard className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm">
            <span className="mb-1 block text-muted">Event</span>
            <select
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2"
              value={filters.event ?? ''}
              onChange={(e) => set({ event: e.target.value || undefined })}
            >
              <option value="">All events</option>
              {EVENT_NAMES.map((n) => (
                <option key={n} value={n}>
                  {eventLabel(n)}
                </option>
              ))}
            </select>
          </label>
          <Input label="Actor id" value={filters.actor ?? ''} onChange={(e) => set({ actor: e.target.value || undefined })} />
          <Input label="From" type="date" value={filters.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
          <Input label="To" type="date" value={filters.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
        </div>
        {audit.isLoading && <Spinner />}
        {audit.error && <p className="text-sm text-danger">{errorText(audit.error)}</p>}
        {data && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-muted">
                    {['#', 'Time', 'Event', 'Actor', 'IP', 'Device', 'Target', 'Details'].map((h) => (
                      <th key={h} className="px-3 py-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>{data.entries.map(row)}</tbody>
              </table>
            </div>
            <div className="flex items-center justify-between text-sm text-muted">
              <span>
                {data.total} entries · page {data.page} of {pages}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => set({ page: data.page - 1 })}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={data.page >= pages} onClick={() => set({ page: data.page + 1 })}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </GlassCard>

      <CanaryCard />
    </div>
  )
}

/**
 * Approvals (WORKFLOW 6.5, FR-APR-*). Approvers re-wrap their Shamir share for
 * the requester; the requester rebuilds the key from two shares and downloads
 * the Restricted file once. Request reasons are untrusted text (INV-14).
 */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CheckSquare, Download, Send, X } from 'lucide-react'
import { Button, EmptyState, GlassCard, Input, Pill, Spinner, useToast, type PillTone } from '../../components'
import * as api from '../../api/restricted'
import type { AccessRequest, Box, RequestStatus } from '../../api/restricted'
import { errorText } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { rewrapShare } from '../../restricted/shares'
import { openGrant } from '../../restricted/grant'
import { grantDeps } from '../../restricted/deps'
import { downloadBlob } from '../../lib/download'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'

const TABS: { box: Box; label: string }[] = [
  { box: 'waiting', label: 'Waiting for me' },
  { box: 'mine', label: 'My requests' },
  { box: 'history', label: 'History' },
]

const TONE: Record<RequestStatus, PillTone> = { pending: 'amber', approved: 'green', denied: 'red', used: 'gray', expired: 'gray' }

export default function Approvals() {
  const [box, setBox] = useState<Box>('waiting')
  const q = useQuery({ queryKey: ['approvals', box], queryFn: () => api.listApprovals(box) })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Approvals</h1>
      <RequestForm />
      <GlassCard className="p-0">
        <div className="flex gap-1 border-b border-slate-100 p-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.box}
              type="button"
              role="tab"
              aria-selected={box === t.box}
              onClick={() => setBox(t.box)}
              className={cn('rounded-lg px-3 py-1.5 text-sm font-medium', box === t.box ? 'bg-primary-50 text-primary' : 'text-body hover:bg-slate-50')}
            >
              {t.label}
            </button>
          ))}
        </div>
        {q.isLoading ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : q.isError ? (
          <p className="p-6 text-sm text-danger">{errorText(q.error)}</p>
        ) : !q.data?.length ? (
          <EmptyState icon={CheckSquare} title="Nothing here" description="Requests to open Restricted files (2-of-3 approval) appear here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {q.data.map((r) => (
              <RequestRow key={r.id} req={r} box={box} />
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  )
}

function RequestRow({ req, box }: { req: AccessRequest; box: Box }) {
  const { keys } = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<'approve' | 'deny' | 'download' | null>(null)

  const refresh = () => void qc.invalidateQueries({ queryKey: ['approvals'] })

  async function approve() {
    if (!keys) return
    setBusy('approve')
    try {
      const detail = await api.getRequest(req.id)
      if (!detail.my_share || !detail.requester_public_enc_key) throw new Error('You no longer hold a share for this file.')
      const rewrapped = await rewrapShare(keys.privEnc, detail.my_share.wrapped_share, detail.requester_public_enc_key)
      await api.approveRequest(req.id, rewrapped)
      toast('Approved. Your share was re-wrapped for the requester.', 'success')
      refresh()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  async function deny() {
    setBusy('deny')
    try {
      await api.denyRequest(req.id)
      toast('Denied', 'success')
      refresh()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  async function downloadOnce() {
    if (!keys) return
    setBusy('download')
    try {
      const { bytes, meta, signer } = await openGrant(req.id, keys.privEnc, grantDeps)
      downloadBlob(new Blob([bytes], { type: meta.type || 'application/octet-stream' }), meta.name)
      toast(`Verified and decrypted. Signed by ${signer}.`, 'success')
      refresh()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium text-ink">
          {box === 'mine' ? `File owned by ${req.owner?.name ?? 'unknown'}` : `${req.requester.name} (${req.requester.email})`}
        </p>
        {/* Rendered as plain text: React escapes it (INV-14). */}
        <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-sm text-body">{req.reason}</p>
        <p className="text-xs text-muted">
          File <span className="font-mono">{req.file_id.slice(0, 8)}</span> · {formatDate(req.created_at)} · {req.approvals}/2 approvals, {req.denials} denials
          {req.grant_expires_at && req.status === 'approved' ? ` · download before ${formatDate(req.grant_expires_at)}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Pill tone={TONE[req.status]}>{req.status}</Pill>
        {req.my_vote && <Pill tone="gray">you: {req.my_vote}</Pill>}
        {box === 'waiting' && req.status === 'pending' && !req.my_vote && (
          <>
            <Button size="sm" icon={<Check className="h-4 w-4" />} loading={busy === 'approve'} disabled={!!busy} onClick={() => void approve()}>
              Approve
            </Button>
            <Button size="sm" variant="outline" icon={<X className="h-4 w-4" />} loading={busy === 'deny'} disabled={!!busy} onClick={() => void deny()}>
              Deny
            </Button>
          </>
        )}
        {box === 'mine' && req.status === 'approved' && (
          <Button size="sm" icon={<Download className="h-4 w-4" />} loading={busy === 'download'} onClick={() => void downloadOnce()}>
            Download once
          </Button>
        )}
      </div>
    </li>
  )
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function RequestForm() {
  const toast = useToast()
  const qc = useQueryClient()
  const [fileId, setFileId] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const idOk = UUID.test(fileId.trim())

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.requestAccess(fileId.trim(), reason.trim())
      toast('Request sent to the approvers', 'success')
      setFileId('')
      setReason('')
      void qc.invalidateQueries({ queryKey: ['approvals'] })
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <h2 className="text-base">Request access by file id</h2>
        <p className="text-sm text-body">Restricted files are not listed to others. Ask the owner for the file id, then explain why you need it.</p>
        <Input
          label="File id"
          placeholder="xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx"
          value={fileId}
          onChange={(e) => setFileId(e.target.value)}
          error={fileId && !idOk ? 'Paste the full file id' : undefined}
        />
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-ink">Reason</span>
          <textarea className="field min-h-20" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <span className="text-xs text-muted">{reason.length}/500</span>
        </label>
        <Button type="submit" icon={<Send className="h-4 w-4" />} loading={busy} disabled={!idOk || !reason.trim()}>
          Send request
        </Button>
      </form>
    </GlassCard>
  )
}

/**
 * Share modal (WORKFLOW 6.2/6.3, FR-SHR-*, FR-LNK-*). People: re-wrap the file
 * key for a verified recipient. Link: create a link whose secret lives only in
 * the URL fragment and in this component's state.
 */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Link2, Search, ShieldCheck, Trash2, Users2 } from 'lucide-react'
import { Button } from '../Button'
import { Input } from '../Input'
import { Modal } from '../Modal'
import { Pill } from '../Pill'
import { Spinner } from '../Spinner'
import { Toggle } from '../Toggle'
import { useToast } from '../Toast'
import { ConfirmModal } from '../files/Dialogs'
import { LinkResult } from './LinkResult'
import * as sharingApi from '../../api/sharing'
import type { Share, ShareRole } from '../../api/sharing'
import { LINK_STATUS_TONE } from '../../sharing/status'
import type { FileRow, PublicKeys } from '../../api/files'
import { getFile } from '../../api/files'
import { ApiError, errorText, netStep } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { pinsFor } from '../../files/pins'
import { checkRecipient, shareWithPerson } from '../../sharing/people'
import { createFileLink } from '../../sharing/links'
import { expiryFromNow } from '../../sharing/url'
import type { PinCheck } from '../../files/pins'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'

export interface ShareModalProps {
  row: FileRow | null
  name: string
  onClose: () => void
  /** "Rotate key now" after removing someone when the server suggests rotating the file key. */
  onRotateSuggested?: (fileId: string) => void
}

type Tab = 'people' | 'link'

export function ShareModal({ row, name, onClose, onRotateSuggested }: ShareModalProps) {
  const [tab, setTab] = useState<Tab>('people')
  const isOwner = row?.my_role === 'owner'
  return (
    <Modal open={!!row} onClose={onClose} title={`Share "${name}"`} className="max-w-xl">
      {row && (
        <>
          {isOwner && (
            <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-medium" role="tablist">
              {(['people', 'link'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn('flex items-center justify-center gap-2 rounded-lg py-1.5', tab === t ? 'bg-white text-ink shadow-sm' : 'text-body')}
                >
                  {t === 'people' ? <Users2 className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                  {t === 'people' ? 'People' : 'Link'}
                </button>
              ))}
            </div>
          )}
          {tab === 'people' || !isOwner ? (
            <PeopleTab row={row} onRotateSuggested={onRotateSuggested} />
          ) : (
            <LinkTab row={row} />
          )}
        </>
      )}
    </Modal>
  )
}

/* ---------------- People ---------------- */

interface Found {
  keys: PublicKeys
  fingerprint: string
  pin: PinCheck
}

function PeopleTab({ row, onRotateSuggested }: { row: FileRow; onRotateSuggested?: (fileId: string) => void }) {
  const { keys, user } = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const isOwner = row.my_role === 'owner'
  const [email, setEmail] = useState('')
  const [looking, setLooking] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [verified, setVerified] = useState(false)
  const [role, setRole] = useState<ShareRole>('viewer')
  const [expiry, setExpiry] = useState('')
  const [limit, setLimit] = useState('')
  const [reshare, setReshare] = useState(false)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<Share | null>(null)
  const [rotateNotice, setRotateNotice] = useState(false)

  const shares = useQuery({ queryKey: ['shares', row.id], queryFn: () => sharingApi.listShares(row.id), enabled: isOwner })

  async function lookup(e: FormEvent) {
    e.preventDefault()
    setLookupError('')
    setFound(null)
    setVerified(false)
    setLooking(true)
    try {
      const pk = await sharingApi.lookupUser(email.trim())
      if (!user) return
      const check = await checkRecipient(pk, pinsFor(user.id))
      setFound({ keys: pk, ...check })
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setLookupError('No Amanah account uses this email.')
      else if (err instanceof ApiError && err.status === 429) setLookupError('Too many lookups. Wait a minute and try again.')
      else setLookupError(errorText(err))
    } finally {
      setLooking(false)
    }
  }

  async function share() {
    if (!found || !keys || !user) return
    setBusy(true)
    try {
      // Fresh wrapped key: the cached row may predate a key rotation (FR-SHR-07).
      const fresh = await getFile(row.id)
      const max = limit ? Number(limit) : undefined
      await shareWithPerson(
        {
          fileId: row.id,
          myWrappedKey: fresh.my_wrapped_key,
          recipient: found.keys,
          verified,
          role: isOwner ? role : 'viewer',
          expiresAt: expiry ? new Date(expiry).toISOString() : undefined,
          maxDownloads: max,
          allowReshare: isOwner && reshare,
        },
        keys.privEnc,
        { createShare: sharingApi.createShare, pins: pinsFor(user.id) },
      )
      netStep('Shared file', 'file key re-wrapped for the recipient in the browser')
      toast(`Shared with ${found.keys.name}`, 'success')
      setFound(null)
      setEmail('')
      setVerified(false)
      setExpiry('')
      setLimit('')
      setReshare(false)
      void qc.invalidateQueries({ queryKey: ['shares', row.id] })
      void qc.invalidateQueries({ queryKey: ['files'] })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'already_shared') toast('This person already has access.', 'warning')
      else toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function changeRole(s: Share, next: ShareRole) {
    try {
      await sharingApi.updateShare(s.id, { role: next })
      void qc.invalidateQueries({ queryKey: ['shares', row.id] })
      toast('Role updated', 'success')
    } catch (err) {
      toast(errorText(err), 'error')
    }
  }

  const blocked = found?.pin === 'changed'
  const canShare = !!found && !blocked && (found.pin === 'match' || verified)
  const limitOk = !limit || (Number.isInteger(Number(limit)) && Number(limit) >= 1 && Number(limit) <= 1000)

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => void lookup(e)} className="flex items-end gap-2">
        <Input
          className="flex-1"
          label="Share with"
          type="email"
          icon={Search}
          placeholder="name@amanah.test"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={lookupError || undefined}
        />
        <Button type="submit" variant="outline" loading={looking} disabled={!email.trim()}>
          Find
        </Button>
      </form>

      {found && (
        <div className={cn('space-y-4 rounded-2xl border p-4', blocked ? 'border-danger bg-red-50' : 'border-slate-200 bg-white')}>
          <div>
            <p className="font-medium text-ink">{found.keys.name}</p>
            <p className="text-xs text-muted">{found.keys.email}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Key fingerprint</p>
            <p className="mt-1 break-words font-mono text-sm text-ink">{found.fingerprint}</p>
          </div>
          {blocked ? (
            <p className="flex items-start gap-2 text-sm text-danger">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {found.keys.name}&apos;s keys changed since you last verified them. Sharing is blocked. Ask them to confirm their fingerprint
              in person before trusting the new key.
            </p>
          ) : found.pin === 'match' ? (
            <Pill tone="green">
              <ShieldCheck className="h-3.5 w-3.5" /> Verified before
            </Pill>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-body">Verify this matches what {found.keys.name} sees in their Security Center.</p>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />I verified it
              </label>
            </div>
          )}

          {!blocked && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-sm">
                  <span className="font-medium text-ink">Role</span>
                  <select className="field" value={isOwner ? role : 'viewer'} disabled={!isOwner} onChange={(e) => setRole(e.target.value as ShareRole)}>
                    <option value="viewer">Viewer</option>
                    {isOwner && <option value="editor">Editor</option>}
                  </select>
                </label>
                <Input
                  label="Download limit"
                  type="number"
                  min={1}
                  max={1000}
                  placeholder="No limit"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  error={limitOk ? undefined : '1 to 1000'}
                />
                <Input className="col-span-2" label="Expires (optional)" type="datetime-local" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </div>
              {isOwner && <Toggle checked={reshare} onChange={setReshare} label="Allow re-sharing" />}
              <Button className="w-full" loading={busy} disabled={!canShare || !limitOk} onClick={() => void share()}>
                Share with {found.keys.name}
              </Button>
            </>
          )}
        </div>
      )}

      {rotateNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-700">
          <span>They may have kept a copy of the file key. Rotate it so their copy stops working.</span>
          {onRotateSuggested && (
            <Button size="sm" variant="outline" onClick={() => onRotateSuggested(row.id)}>
              Rotate key now
            </Button>
          )}
        </div>
      )}

      {isOwner && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">People with access</h3>
          {shares.isLoading ? (
            <Spinner />
          ) : !shares.data?.length ? (
            <p className="text-sm text-muted">Only you.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {shares.data.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {s.recipient.name} {!s.valid && <Pill tone="gray">inactive</Pill>}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {s.recipient.email}
                      {s.expires_at ? ` · until ${formatDate(s.expires_at)}` : ''}
                      {s.max_downloads ? ` · ${s.downloads}/${s.max_downloads} downloads` : ''}
                      {s.allow_reshare ? ' · can re-share' : ''}
                    </p>
                  </div>
                  <select
                    aria-label={`Role for ${s.recipient.name}`}
                    className="field w-28"
                    value={s.role === 'editor' ? 'editor' : 'viewer'}
                    onChange={(e) => void changeRole(s, e.target.value as ShareRole)}
                  >
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove ${s.recipient.name}`}
                    onClick={() => setRemoving(s)}
                    className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmModal
        open={!!removing}
        title="Remove access?"
        confirm="Remove"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          try {
            const res = await sharingApi.deleteShare(removing.id)
            toast(`Removed ${removing.recipient.name}`, 'success')
            if (res?.rotate_suggested) {
              setRotateNotice(true)
            }
            void qc.invalidateQueries({ queryKey: ['shares', row.id] })
            void qc.invalidateQueries({ queryKey: ['files'] })
          } catch (err) {
            toast(errorText(err), 'error')
          }
        }}
      >
        <span className="font-medium text-ink">{removing?.recipient.name}</span> loses access and their wrapped copy of the key is deleted.
      </ConfirmModal>
    </div>
  )
}

/* ---------------- Link ---------------- */

const EXPIRY_CHOICES = [
  { days: 1 / 24, label: '1 hour' },
  { days: 1, label: '1 day' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
]

function LinkTab({ row }: { row: FileRow }) {
  const { keys, user } = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const defaultDays = user?.settings?.default_link_expiry_days
  const [days, setDays] = useState(() => String(EXPIRY_CHOICES.some((c) => c.days === defaultDays) ? defaultDays : 7))
  const [maxChoice, setMaxChoice] = useState('none')
  const [customMax, setCustomMax] = useState('')
  const [oneTime, setOneTime] = useState(false)
  const [protect, setProtect] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)

  const links = useQuery({ queryKey: ['links'], queryFn: sharingApi.listLinks })
  const mine = (links.data ?? []).filter((l) => l.file_id === row.id)

  if (row.classification === 'restricted')
    return <p className="text-sm text-body">Restricted files cannot be shared by link. Only named people, with approvals, can open them.</p>

  const maxDownloads = oneTime ? 1 : maxChoice === 'none' ? undefined : maxChoice === 'custom' ? Number(customMax) : Number(maxChoice)
  const maxOk = maxDownloads === undefined || (Number.isInteger(maxDownloads) && maxDownloads >= 1 && maxDownloads <= 1000)
  const pwOk = !protect || password.length >= 8

  async function create() {
    if (!keys) return
    setBusy(true)
    try {
      const fresh = await getFile(row.id)
      const res = await createFileLink(
        row.id,
        fresh.my_wrapped_key,
        keys.privEnc,
        { expiresAt: expiryFromNow(Number(days) * 24), maxDownloads, oneTime, password: protect ? password : undefined },
        location.origin,
        sharingApi.createLink,
      )
      netStep('Created share link', 'secret stays in the URL fragment; server got a wrapped key and an access hash')
      setUrl(res.url)
      setPassword('')
      void qc.invalidateQueries({ queryKey: ['links'] })
      void qc.invalidateQueries({ queryKey: ['files'] })
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {url ? (
        <div className="space-y-3">
          <LinkResult url={url} note="Copy it now: the link cannot be shown again later." />
          <Button variant="ghost" onClick={() => setUrl(null)}>
            Create another link
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-sm">
              <span className="font-medium text-ink">Expires in</span>
              <select className="field" value={days} onChange={(e) => setDays(e.target.value)}>
                {EXPIRY_CHOICES.map((c) => (
                  <option key={c.label} value={String(c.days)}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium text-ink">Max downloads</span>
              <select className="field" value={oneTime ? '1' : maxChoice} disabled={oneTime} onChange={(e) => setMaxChoice(e.target.value)}>
                <option value="none">No limit</option>
                <option value="1">1</option>
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            {maxChoice === 'custom' && !oneTime && (
              <Input
                className="col-span-2"
                label="Custom limit"
                type="number"
                min={1}
                max={1000}
                value={customMax}
                onChange={(e) => setCustomMax(e.target.value)}
                error={maxOk ? undefined : '1 to 1000'}
              />
            )}
          </div>
          <Toggle checked={oneTime} onChange={setOneTime} label="One-time link (dies after the first download)" />
          <Toggle checked={protect} onChange={setProtect} label="Password protect" />
          {protect && (
            <Input
              type="password"
              label="Link password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={password && !pwOk ? 'At least 8 characters' : undefined}
            />
          )}
          <Button className="w-full" icon={<Link2 className="h-4 w-4" />} loading={busy} disabled={!maxOk || !pwOk} onClick={() => void create()}>
            Create link
          </Button>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">Links for this file</h3>
        {links.isLoading ? (
          <Spinner />
        ) : !mine.length ? (
          <p className="text-sm text-muted">No links yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {mine.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2 text-sm">
                <Pill tone={LINK_STATUS_TONE[l.status]}>{l.status}</Pill>
                <span className="flex-1 text-xs text-muted">
                  until {formatDate(l.expires_at)} · {l.downloads}/{l.max_downloads ?? '∞'} downloads
                  {l.has_password ? ' · password' : ''}
                  {l.one_time ? ' · one-time' : ''}
                </span>
                {l.status === 'active' && (
                  <Button size="sm" variant="ghost" onClick={() => setRevoking(l.id)}>
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmModal
        open={!!revoking}
        title="Revoke link?"
        confirm="Revoke"
        danger
        onClose={() => setRevoking(null)}
        onConfirm={async () => {
          if (!revoking) return
          try {
            await sharingApi.revokeLink(revoking)
            toast('Link revoked', 'success')
            void qc.invalidateQueries({ queryKey: ['links'] })
            void qc.invalidateQueries({ queryKey: ['files'] })
          } catch (err) {
            toast(errorText(err), 'error')
          }
        }}
      >
        Anyone holding this link loses access immediately.
      </ConfirmModal>
    </div>
  )
}

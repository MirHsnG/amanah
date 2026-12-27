/**
 * Public share page (WORKFLOW 3.5, FR-LNK-04/05/06). The key is read from the
 * URL fragment and used only here; it is never sent, stored or logged. Only a
 * derived access token goes to the server.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { AlertTriangle, Clock, Download, KeyRound, Link2Off, Lock, ShieldAlert } from 'lucide-react'
import { Button, FileIcon, GlassCard, Input, Spinner, VerifiedBadge } from '../../components'
import { ApiError } from '../../api/client'
import * as publicApi from '../../api/public'
import type { LinkInfo } from '../../api/public'
import { parseFragment } from '../../crypto'
import { downloadShare, NotAvailable, openShare, Tampered, type OpenState, type PublicDeps } from '../../sharing/open'
import { downloadBlob } from '../../lib/download'
import { formatBytes } from '../../lib/format'

const deps: PublicDeps = publicApi

type View =
  | { kind: 'no-key' }
  | { kind: 'loading' }
  | { kind: 'password'; info: LinkInfo; wrong: boolean }
  | { kind: 'unavailable' }
  | { kind: 'rate-limited' }
  | { kind: 'ready'; st: OpenState }
  | { kind: 'done'; st: OpenState; warning?: string }
  | { kind: 'tampered' }
  | { kind: 'error' }

function errorView(err: unknown): View {
  if (err instanceof Tampered) return { kind: 'tampered' }
  if (err instanceof NotAvailable) return { kind: 'unavailable' }
  if (err instanceof ApiError && err.status === 404) return { kind: 'unavailable' }
  if (err instanceof ApiError && err.status === 429) return { kind: 'rate-limited' }
  return { kind: 'error' }
}

function useCountdown(iso: string | undefined) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  if (!iso) return ''
  const ms = new Date(iso).getTime() - now
  if (ms <= 0) return 'Expired'
  const h = Math.floor(ms / 3600_000)
  const m = Math.floor((ms % 3600_000) / 60_000)
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h > 0 ? `${h} h ${m} min left` : `${m} min left`
}

export default function SharePage() {
  const { id = '' } = useParams()
  // Read once; the fragment stays in the address bar so the link can be reopened.
  const secret = useMemo(() => parseFragment(window.location.hash), [])
  const [view, setView] = useState<View>(() => (secret ? { kind: 'loading' } : { kind: 'no-key' }))
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const stRef = useRef<OpenState | null>(null)

  useEffect(() => {
    if (!secret) return
    let alive = true
    void (async () => {
      try {
        const info = await deps.linkInfo(id)
        if (!alive) return
        if (info.has_password) {
          setView({ kind: 'password', info, wrong: false })
          return
        }
        const st = await openShare(id, secret, info, undefined, deps)
        if (!alive) {
          st.fileKey.fill(0)
          return
        }
        stRef.current = st
        setView({ kind: 'ready', st })
      } catch (err) {
        if (alive) setView(errorView(err))
      }
    })()
    return () => {
      alive = false
    }
  }, [id, secret])

  // Wipe the file key when the visitor leaves the page.
  useEffect(
    () => () => {
      stRef.current?.fileKey.fill(0)
    },
    [],
  )

  async function unlock(e: FormEvent, info: LinkInfo) {
    e.preventDefault()
    if (!secret) return
    setBusy(true)
    try {
      const st = await openShare(id, secret, info, password, deps)
      stRef.current = st
      setPassword('')
      setView({ kind: 'ready', st })
    } catch (err) {
      const v = errorView(err)
      setView(v.kind === 'unavailable' ? { kind: 'password', info, wrong: true } : v)
    } finally {
      setBusy(false)
    }
  }

  async function download(st: OpenState) {
    setBusy(true)
    try {
      const out = await downloadShare(id, st, deps)
      downloadBlob(new Blob([out.bytes], { type: out.meta.type || 'application/octet-stream' }), out.meta.name)
      out.bytes.fill(0)
      setView({ kind: 'done', st, warning: out.typeWarning })
    } catch (err) {
      setView(errorView(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-xl px-6 py-16">
      <GlassCard className="p-8">
        <Body view={view} busy={busy} password={password} setPassword={setPassword} onUnlock={unlock} onDownload={download} />
      </GlassCard>
      <p className="mt-4 text-center text-xs text-muted">
        Decryption happens in your browser. The key after # in the link never reaches our server.
      </p>
    </section>
  )
}

function Message({ icon: Icon, tone, title, text }: { icon: typeof Lock; tone: 'red' | 'gray' | 'amber'; title: string; text: string }) {
  const color = tone === 'red' ? 'bg-red-50 text-danger' : tone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-body'
  return (
    <div className="text-center">
      <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${color}`}>
        <Icon className="h-7 w-7" />
      </div>
      <h1 className="mb-2 text-xl">{title}</h1>
      <p className="text-sm text-body">{text}</p>
    </div>
  )
}

interface BodyProps {
  view: View
  busy: boolean
  password: string
  setPassword: (v: string) => void
  onUnlock: (e: FormEvent, info: LinkInfo) => Promise<void>
  onDownload: (st: OpenState) => Promise<void>
}

function Body({ view, busy, password, setPassword, onUnlock, onDownload }: BodyProps) {
  switch (view.kind) {
    case 'no-key':
      return <Message icon={KeyRound} tone="amber" title="The key is missing from this link" text="Ask the sender for the full link, including the part after #." />
    case 'loading':
      return (
        <div className="flex flex-col items-center gap-3 py-6 text-sm text-body">
          <Spinner /> Opening the link…
        </div>
      )
    case 'unavailable':
      return <Message icon={Link2Off} tone="gray" title="Link not available" text="This link is not available. It may have expired, been revoked, or used up." />
    case 'rate-limited':
      return <Message icon={Clock} tone="amber" title="Too many attempts" text="Please wait a few minutes and try again." />
    case 'error':
      return <Message icon={AlertTriangle} tone="amber" title="Something went wrong" text="Could not reach the server. Check your connection and reload the page." />
    case 'tampered':
      return (
        <div className="rounded-2xl border border-danger bg-red-50 p-6">
          <Message icon={ShieldAlert} tone="red" title="Download blocked" text="This file was modified after it was shared. Download blocked." />
        </div>
      )
    case 'password':
      return (
        <form onSubmit={(e) => void onUnlock(e, view.info)} className="space-y-4">
          <Message icon={Lock} tone="gray" title="Password required" text="The sender protected this file with a password." />
          <Input
            type="password"
            label="Password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={view.wrong ? 'Wrong password or link not available.' : undefined}
          />
          <Button type="submit" className="w-full" loading={busy} disabled={!password}>
            Unlock
          </Button>
        </form>
      )
    case 'ready':
    case 'done':
      return <ReadyCard st={view.st} busy={busy} done={view.kind === 'done'} warning={view.kind === 'done' ? view.warning : undefined} onDownload={onDownload} />
  }
}

function ReadyCard({ st, busy, done, warning, onDownload }: { st: OpenState; busy: boolean; done: boolean; warning?: string; onDownload: (st: OpenState) => Promise<void> }) {
  const o = st.opened
  const left = useCountdown(o.expires_at)
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <FileIcon name={st.meta.name} mime={st.meta.type} />
        <div className="min-w-0">
          <h1 className="truncate text-lg">{st.meta.name}</h1>
          <p className="text-xs text-muted">{formatBytes(st.meta.size)}</p>
        </div>
      </div>
      <dl className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted">From</dt>
          <dd className="flex items-center gap-2 text-ink">
            {o.kind === 'link' && o.signer ? (
              <>
                {o.signer.name} {done && <VerifiedBadge state="verified" />}
              </>
            ) : (
              <>
                <VerifiedBadge state="anonymous" /> <span className="text-xs text-muted">unsigned</span>
              </>
            )}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Expires</dt>
          <dd className="text-ink">{left}</dd>
        </div>
        {o.downloads_left !== null && (
          <div className="flex justify-between">
            <dt className="text-muted">Downloads left</dt>
            <dd className="text-ink">{o.downloads_left}</dd>
          </div>
        )}
      </dl>
      {o.kind === 'link' && <p className="text-xs text-muted">The sender&apos;s signature is checked against the file before it is saved.</p>}
      {done ? (
        <div className="space-y-2">
          <p className="rounded-xl bg-green-50 p-3 text-sm text-success">{o.kind === 'link' ? 'Signature and integrity checked.' : 'Integrity checked.'} The file was decrypted and saved.</p>
          {warning && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-700">Careful: {warning}</p>}
        </div>
      ) : (
        <Button className="w-full" size="lg" loading={busy} icon={<Download className="h-4 w-4" />} onClick={() => void onDownload(st)}>
          Decrypt &amp; Download
        </Button>
      )}
    </div>
  )
}

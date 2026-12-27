import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Check, Fingerprint, KeyRound, LogOut, Monitor, ShieldCheck, Smartphone, X } from 'lucide-react'
import { Button, GlassCard, Input, Modal, Pill, Table, useToast } from '../../components'
import { BackupCodesView, CodeField, ErrorNote, RecoveryKeyView, TotpQr } from '../../components/auth/Secrets'
import { ChangePasswordForm } from '../../components/auth/ChangePasswordForm'
import * as account from '../../api/account'
import { errorText, netStep } from '../../api/client'
import type { DeviceSession, SigninEntry } from '../../api/types'
import { formatRecoveryKey } from '../../crypto'
import { eventLabel } from '../../lib/events'
import { formatDate } from '../../lib/format'
import { openRawWithPassword, wipe, wrapForNewRecovery } from '../../vault/vaultCrypto'
import { useVault } from '../../vault/useVault'

function Section({ title, icon: Icon, children }: { title: string; icon: typeof ShieldCheck; children: ReactNode }) {
  return (
    <GlassCard className="space-y-4 p-6">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 text-primary" />
        <h2 className="text-lg">{title}</h2>
      </div>
      {children}
    </GlassCard>
  )
}

function ScoreCard() {
  const { data } = useQuery({ queryKey: ['security-score'], queryFn: account.securityScore })
  const score = data?.score ?? 0
  const r = 40
  const c = 2 * Math.PI * r
  return (
    <Section title="Security score" icon={ShieldCheck}>
      <div className="flex flex-col items-center gap-6 sm:flex-row">
        <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0" role="img" aria-label={`Security score ${score} percent`}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${(score / 100) * c} ${c}`}
            transform="rotate(-90 50 50)"
            className={score >= 80 ? 'text-success' : score >= 50 ? 'text-amber-500' : 'text-danger'}
          />
          <text x="50" y="56" textAnchor="middle" className="fill-ink text-[20px] font-semibold">
            {score}%
          </text>
        </svg>
        <ul className="space-y-1.5 text-sm">
          {data?.items.map((i) => (
            <li key={i.id} className={`flex items-center gap-2 ${i.ok ? 'text-success' : 'text-muted'}`}>
              {i.ok ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
              <span className="text-ink">{i.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

function BackupCodesRegen() {
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState<string[] | null>(null)
  const regen = useMutation({ mutationFn: account.regenerateBackupCodes, onSuccess: (r) => setCodes(r.backup_codes) })
  if (codes)
    return (
      <div className="space-y-3">
        <BackupCodesView codes={codes} />
        <Button variant="ghost" size="sm" onClick={() => setCodes(null)}>
          Done
        </Button>
      </div>
    )
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        regen.mutate(code)
        setCode('')
      }}
    >
      <div className="w-40">
        <CodeField value={code} onChange={setCode} />
      </div>
      <Button type="submit" variant="outline" loading={regen.isPending} disabled={code.length !== 6}>
        Regenerate backup codes
      </Button>
      <div className="w-full">
        <ErrorNote message={regen.error ? `${errorText(regen.error)} Old codes still work until new ones are made.` : null} />
      </div>
    </form>
  )
}

function TotpReset() {
  const vault = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const [stage, setStage] = useState<'idle' | 'auth' | 'scan'>('idle')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [uri, setUri] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function start(e: FormEvent) {
    e.preventDefault()
    if (!vault.vault) return
    setBusy(true)
    setError(null)
    try {
      const { authKey, raw } = await openRawWithPassword(password, vault.vault)
      wipe(raw)
      const res = await account.totpResetStart(authKey, code)
      netStep('Sent auth key and current code to start authenticator reset')
      setUri(res.otpauth_uri)
      setPassword('')
      setCode('')
      setStage('scan')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function complete(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await account.totpResetComplete(code)
      toast('Authenticator replaced. The old one no longer works.', 'success')
      setStage('idle')
      setCode('')
      void qc.invalidateQueries({ queryKey: ['security-score'] })
    } catch (err) {
      setError(`${errorText(err)} Use a code from the new authenticator.`)
    } finally {
      setBusy(false)
    }
  }

  if (stage === 'idle')
    return (
      <Button variant="outline" icon={<Smartphone className="h-4 w-4" />} onClick={() => setStage('auth')}>
        Reset authenticator
      </Button>
    )
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <ErrorNote message={error} />
      {stage === 'auth' ? (
        <form onSubmit={start} className="space-y-3">
          <p className="text-sm text-body">Confirm with your password and a code from your current authenticator.</p>
          <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <CodeField value={code} onChange={setCode} label="Current code" />
          <div className="flex gap-2">
            <Button type="submit" loading={busy} disabled={!password || code.length !== 6}>
              Continue
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStage('idle')}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={complete} className="space-y-3">
          <TotpQr uri={uri} />
          <CodeField value={code} onChange={setCode} label="Code from the new authenticator" />
          <Button type="submit" loading={busy} disabled={code.length !== 6}>
            Confirm new authenticator
          </Button>
        </form>
      )}
    </div>
  )
}

function RecoveryKeyRegen() {
  const vault = useVault()
  const toast = useToast()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [shown, setShown] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!vault.vault) return
    setBusy(true)
    setError(null)
    try {
      const { raw } = await openRawWithPassword(password, vault.vault)
      let wrapped
      try {
        wrapped = await wrapForNewRecovery(raw)
      } finally {
        wipe(raw)
      }
      const { recoveryKey, ...body } = wrapped
      await account.replaceRecoveryKey({ code, ...body })
      netStep('Sent private keys encrypted under the new recovery key', 'the old recovery key stops working')
      setShown(formatRecoveryKey(recoveryKey))
      recoveryKey.fill(0)
      setPassword('')
      setCode('')
      void qc.invalidateQueries({ queryKey: ['security-score'] })
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  function close() {
    setOpen(false)
    setShown(null)
    setSaved(false)
    setError(null)
  }

  return (
    <>
      <p className="text-sm text-body">A new recovery key replaces the old one, which stops working immediately.</p>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Regenerate recovery key
      </Button>
      <Modal open={open} onClose={shown && !saved ? () => undefined : close} title="New recovery key">
        {shown ? (
          <div className="space-y-4">
            <p className="text-sm text-body">Shown once. Without it, a lost password means lost files.</p>
            <RecoveryKeyView formatted={shown} email={vault.user?.email ?? ''} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I saved my recovery key
            </label>
            <Button
              disabled={!saved}
              onClick={() => {
                toast('Recovery key replaced', 'success')
                close()
              }}
            >
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <ErrorNote message={error} />
            <p className="text-sm text-body">Your password decrypts your private keys in this browser so they can be encrypted under the new key.</p>
            <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <CodeField value={code} onChange={setCode} label="Code from your authenticator" />
            <Button type="submit" loading={busy} disabled={!password || code.length !== 6}>
              Generate new key
            </Button>
          </form>
        )}
      </Modal>
    </>
  )
}

function Sessions() {
  const qc = useQueryClient()
  const toast = useToast()
  const { data = [] } = useQuery({ queryKey: ['sessions'], queryFn: account.listSessions })
  const refresh = () => qc.invalidateQueries({ queryKey: ['sessions'] })
  const revoke = useMutation({ mutationFn: account.revokeSession, onSuccess: refresh, onError: (e) => toast(errorText(e), 'error') })
  const others = useMutation({
    mutationFn: account.revokeOtherSessions,
    onSuccess: () => {
      toast('Signed out everywhere else', 'success')
      void refresh()
    },
    onError: (e) => toast(errorText(e), 'error'),
  })
  return (
    <Section title="Active sessions" icon={Monitor}>
      <Table<DeviceSession>
        rows={data}
        rowKey={(s) => s.id}
        columns={[
          { key: 'device', header: 'Device', render: (s) => <span className="text-ink">{s.device ?? 'Unknown device'}</span> },
          { key: 'ip', header: 'IP', render: (s) => s.ip ?? '-' },
          { key: 'seen', header: 'Last active', render: (s) => formatDate(s.last_seen_at) },
          {
            key: 'act',
            header: '',
            render: (s) =>
              s.current ? (
                <Pill tone="green">This device</Pill>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)}>
                  Sign out
                </Button>
              ),
          },
        ]}
      />
      <Button variant="outline" icon={<LogOut className="h-4 w-4" />} loading={others.isPending} onClick={() => others.mutate()}>
        Sign out everywhere else
      </Button>
    </Section>
  )
}

function Signins() {
  const vault = useVault()
  const navigate = useNavigate()
  const { data = [] } = useQuery({ queryKey: ['signins'], queryFn: account.listSignins })
  const [target, setTarget] = useState<SigninEntry | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function disown() {
    if (!target) return
    setBusy(true)
    try {
      await account.disownSignin(target.seq)
      await vault.logout('All sessions were signed out. Sign in and choose a new password.')
      navigate('/login')
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Section title="Recent sign-ins" icon={Bell}>
      <ul className="divide-y divide-slate-100">
        {data.map((s) => (
          <li key={s.seq} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div>
              <p className="text-ink">{eventLabel(s.event)}</p>
              <p className="text-xs text-muted">
                {formatDate(s.ts)} · {s.ip ?? 'unknown IP'} · {s.device ?? 'unknown device'}
              </p>
            </div>
            {s.event === 'signin_success' && (
              <Button size="sm" variant="outline" className="border-red-200 text-danger hover:bg-red-50" onClick={() => setTarget(s)}>
                This wasn&apos;t me
              </Button>
            )}
          </li>
        ))}
        {data.length === 0 && <li className="py-2 text-sm text-muted">No sign-ins yet.</li>}
      </ul>
      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title="This wasn't me"
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={disown}>
              Sign out everything
            </Button>
          </>
        }
      >
        <ErrorNote message={error} />
        <p className="text-sm text-body">
          Every session, including this one, will be signed out and you will have to choose a new password at your next sign-in. Your files
          stay encrypted; nobody with only your session could read them without your password.
        </p>
      </Modal>
    </Section>
  )
}

function AlertsList() {
  const qc = useQueryClient()
  const { data = [] } = useQuery({ queryKey: ['alerts'], queryFn: account.listAlerts })
  const ack = useMutation({ mutationFn: account.ackAlert, onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }) })
  return (
    <Section title="Security alerts" icon={Bell}>
      <ul className="divide-y divide-slate-100">
        {data.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div>
              <p className="text-ink">
                <Pill tone={a.severity === 'high' ? 'red' : a.severity === 'warning' ? 'amber' : 'blue'} className="mr-2">
                  {a.severity}
                </Pill>
                {a.message}
              </p>
              <p className="text-xs text-muted">{formatDate(a.created_at)}</p>
            </div>
            {a.acknowledged ? (
              <span className="text-xs text-muted">Acknowledged</span>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => ack.mutate(a.id)}>
                Acknowledge
              </Button>
            )}
          </li>
        ))}
        {data.length === 0 && <li className="py-2 text-sm text-muted">No alerts.</li>}
      </ul>
    </Section>
  )
}

export default function SecurityCenter() {
  const { fingerprint } = useVault()
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Security Center</h1>
      <div className="grid gap-6 xl:grid-cols-2">
        <ScoreCard />
        <Section title="My key fingerprint" icon={Fingerprint}>
          <p className="text-sm text-body">Others can compare this with what they see when sharing with you, to be sure the key is really yours.</p>
          <p className="break-all rounded-xl bg-slate-50 p-4 font-mono text-sm tracking-wider text-ink">{fingerprint}</p>
        </Section>
        <Section title="Two-factor login" icon={Smartphone}>
          <p className="text-sm">
            Status: <Pill tone="green">On — cannot be turned off</Pill>
          </p>
          <BackupCodesRegen />
          <TotpReset />
        </Section>
        <Section title="Recovery key" icon={KeyRound}>
          <RecoveryKeyRegen />
        </Section>
        <Section title="Change password" icon={KeyRound}>
          <p className="text-sm text-body">Only your private keys are re-wrapped, so this is quick. No file is re-encrypted.</p>
          <ChangePasswordForm />
        </Section>
        <AlertsList />
      </div>
      <Sessions />
      <Signins />
    </div>
  )
}

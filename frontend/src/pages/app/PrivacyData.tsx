/**
 * Privacy & Data (WORKFLOW 6.8, FR-PRV-*). Export builds a ZIP in the browser
 * with your files decrypted locally; deletion crypto-shreds the account.
 */
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Trash2 } from 'lucide-react'
import { Button, GlassCard, Input, Table, Toggle, useToast, type Column } from '../../components'
import { exportAccount, deleteAccount } from '../../api/restricted'
import { listFiles } from '../../api/files'
import { getSettings, putSettings } from '../../api/account'
import { errorText } from '../../api/client'
import { useVault } from '../../vault/useVault'
import { fetchVerified } from '../../files/download'
import { downloadDeps } from '../../files/deps'
import { openRawWithPassword, wipe } from '../../vault/vaultCrypto'
import { buildZip, uniqueName, type ZipEntry } from '../../lib/zip'
import { downloadBlob } from '../../lib/download'
import { hood } from '../../hood/logger'
import { INVENTORY, type InventoryRow } from '../../privacy/inventory'

export default function PrivacyData() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Privacy & Data</h1>
      <ExportCard />
      <ConsentCard />
      <InventoryCard />
      <DeleteCard />
    </div>
  )
}

function ExportCard() {
  const { keys, user } = useVault()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')

  async function run() {
    if (!keys || !user) return
    setBusy(true)
    try {
      setProgress('Fetching account data')
      const data = await exportAccount()
      const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v, null, 2))
      const entries: ZipEntry[] = [
        { name: 'profile.json', data: json({ format: data.format, exported_at: data.exported_at, profile: data.profile, folders: data.folders }) },
        { name: 'activity.json', data: json(data.activity) },
        { name: 'files.json', data: json(data.files) },
        { name: 'shares.json', data: json({ given: data.shares_given, received: data.shares_received }) },
        { name: 'links.json', data: json(data.links) },
      ]
      const owned = (await listFiles('mine')).filter((r) => r.my_role === 'owner' && !r.deleted_at)
      const used = new Set<string>()
      let failed = 0
      for (const [i, row] of owned.entries()) {
        setProgress(`Decrypting file ${i + 1} of ${owned.length}`)
        // Same checks as a normal download: signature, pin and GCM tag.
        const res = await fetchVerified(row.id, row.my_wrapped_key, row.current_version, keys, downloadDeps(user.id))
        if (res.ok) entries.push({ name: `files/${uniqueName(res.meta.name, used)}`, data: res.bytes })
        else failed++
      }
      setProgress('Building ZIP')
      const zip = buildZip(entries)
      hood.step('Built export ZIP in the browser', `${entries.length} entries; decrypted files never left this device`)
      downloadBlob(new Blob([zip], { type: 'application/zip' }), 'amanah-export.zip')
      toast(failed ? `Export saved; ${failed} file(s) failed verification and were left out.` : 'Export saved', failed ? 'warning' : 'success')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <GlassCard className="space-y-3">
      <h2 className="text-base">Export my data</h2>
      <p className="text-sm text-body">
        A ZIP with your profile, activity, shares and links as JSON, plus every file you own, decrypted here in your browser (right of access and
        portability).
      </p>
      <div className="flex items-center gap-3">
        <Button icon={<Download className="h-4 w-4" />} loading={busy} onClick={() => void run()}>
          Export my data
        </Button>
        {progress && <span className="text-sm text-muted">{progress}…</span>}
      </div>
    </GlassCard>
  )
}

function ConsentCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['settings'], queryFn: getSettings })

  async function set(patch: { security_emails?: boolean; cookie_notice_ack?: boolean }) {
    try {
      const saved = await putSettings(patch)
      qc.setQueryData(['settings'], saved)
      toast('Saved', 'success')
    } catch (err) {
      toast(errorText(err), 'error')
    }
  }

  return (
    <GlassCard className="space-y-4">
      <h2 className="text-base">Consent</h2>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink">Security emails</p>
          <p className="text-sm text-body">New sign-ins, lockouts and key changes.</p>
        </div>
        <Toggle checked={!!data?.security_emails} onChange={(v) => void set({ security_emails: v })} label="Security emails" />
      </div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink">Cookie notice acknowledged</p>
          <p className="text-sm text-body">Only strictly necessary cookies: session, CSRF, device, sign-in step. No tracking or analytics.</p>
        </div>
        <Toggle checked={!!data?.cookie_notice_ack} onChange={(v) => void set({ cookie_notice_ack: v })} label="Cookie notice acknowledged" />
      </div>
    </GlassCard>
  )
}

const invColumns: Column<InventoryRow>[] = [
  { key: 'table', header: 'Stored as', render: (r) => <span className="font-mono text-xs text-ink">{r.table}</span> },
  { key: 'fields', header: 'Fields', render: (r) => <span className="text-xs">{r.fields}</span> },
  { key: 'purpose', header: 'Purpose', render: (r) => <span className="text-xs">{r.purpose}</span> },
  { key: 'retention', header: 'Retention', render: (r) => <span className="text-xs">{r.retention}</span> },
]

function InventoryCard() {
  return (
    <GlassCard className="space-y-3">
      <h2 className="text-base">What we store</h2>
      <p className="text-sm text-body">The server never holds a readable file, file name, key or password. This is everything it does hold.</p>
      <Table columns={invColumns} rows={INVENTORY} rowKey={(r) => r.table} />
    </GlassCard>
  )
}

function ShredDiagram() {
  const box = 'rounded-xl border px-3 py-2 text-center text-xs'
  return (
    <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]" aria-label="Crypto-shredding diagram">
      <div className="space-y-2">
        <div className={`${box} border-red-200 bg-red-50 text-danger line-through`}>Your private keys</div>
        <div className={`${box} border-red-200 bg-red-50 text-danger line-through`}>Wrapped file keys</div>
      </div>
      <span className="text-center text-muted" aria-hidden="true">
        →
      </span>
      <div className={`${box} border-slate-200 bg-slate-50 text-body`}>Destroyed: no copy of any file key remains</div>
      <span className="text-center text-muted" aria-hidden="true">
        →
      </span>
      <div className={`${box} border-slate-200 bg-white font-mono text-muted`}>Ciphertext everywhere, backups included: unreadable noise</div>
    </div>
  )
}

function DeleteCard() {
  const vault = useVault()
  const toast = useToast()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const emailOk = !!vault.user && email.trim().toLowerCase() === vault.user.email.toLowerCase()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!vault.vault || !emailOk) return
    setBusy(true)
    try {
      // The auth key proves the password without sending it.
      const { authKey, raw } = await openRawWithPassword(password, vault.vault)
      wipe(raw)
      await deleteAccount(authKey, code.trim())
      hood.step('Account crypto-shredded', 'private keys and every wrapped key destroyed on the server')
      navigate('/', { replace: true })
      await vault.logout()
      toast('Your account was deleted. Your files can no longer be decrypted by anyone.', 'success')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard className="space-y-4 border border-red-100">
      <h2 className="text-base text-danger">Delete my account</h2>
      <p className="text-sm text-body">
        Deletion is crypto-shredding: we destroy your encrypted private keys and every wrapped copy of your file keys. Without keys, any remaining
        ciphertext, even in backups, is permanently unreadable. Files others shared with you stay with them.
      </p>
      <ShredDiagram />
      <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-3">
        <Input label="Type your email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        <Input label="Authenticator code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
        <div className="sm:col-span-3">
          <Button type="submit" variant="danger" icon={<Trash2 className="h-4 w-4" />} loading={busy} disabled={!emailOk || !password || !/^\d{6}$/.test(code.trim())}>
            Delete my account forever
          </Button>
        </div>
      </form>
    </GlassCard>
  )
}

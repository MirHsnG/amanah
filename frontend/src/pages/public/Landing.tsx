import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Download,
  FileKey2,
  FileLock2,
  FileSignature,
  KeyRound,
  Link2,
  Lock,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  type LucideIcon,
} from 'lucide-react'
import { Button, Dropzone, FileIcon, GlassCard, Input, Pill, Toggle, useToast } from '../../components'
import { cn } from '../../lib/cn'
import { formatBytes } from '../../lib/format'

const facts: Array<{ icon: LucideIcon; label: string }> = [
  { icon: Lock, label: 'AES-256-GCM' },
  { icon: ShieldCheck, label: 'End-to-end encrypted' },
  { icon: Smartphone, label: '2FA' },
]

function QuickShareCard() {
  const toast = useToast()
  const [tab, setTab] = useState<'file' | 'folder'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [expires, setExpires] = useState('1d')
  const [maxDownloads, setMaxDownloads] = useState('5')
  const [protect, setProtect] = useState(false)
  const [password, setPassword] = useState('')

  return (
    <GlassCard className="w-full max-w-md p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg">Quick Share</h2>
        <Pill tone="green">
          <Lock className="h-3 w-3" /> No account needed
        </Pill>
      </div>
      <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-medium" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'file'}
          onClick={() => setTab('file')}
          className={cn('rounded-lg py-1.5', tab === 'file' ? 'bg-white text-ink shadow-sm' : 'text-body')}
        >
          Add File
        </button>
        <button type="button" role="tab" aria-selected={false} disabled className="cursor-not-allowed rounded-lg py-1.5 text-muted">
          Add Folder <span className="ml-1 rounded bg-white/70 px-1 text-[10px]">soon</span>
        </button>
      </div>

      {file ? (
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
          <FileIcon name={file.name} mime={file.type} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{file.name}</p>
            <p className="text-xs text-muted">{formatBytes(file.size)}</p>
          </div>
          <button type="button" aria-label="Remove file" onClick={() => setFile(null)} className="rounded-lg p-1.5 text-muted hover:bg-slate-100">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <Dropzone onFiles={(f) => setFile(f[0] ?? null)} hint="Up to 10 MB, encrypted before upload" />
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="space-y-1 text-sm">
          <span className="font-medium text-ink">Expires in</span>
          <select className="field" value={expires} onChange={(e) => setExpires(e.target.value)}>
            <option value="1h">1 hour</option>
            <option value="1d">1 day</option>
            <option value="7d">7 days</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium text-ink">Max downloads</span>
          <select className="field" value={maxDownloads} onChange={(e) => setMaxDownloads(e.target.value)}>
            <option value="1">1</option>
            <option value="5">5</option>
            <option value="10">10</option>
          </select>
        </label>
      </div>
      <div className="mt-4 space-y-3">
        <Toggle checked={protect} onChange={setProtect} label="Password protect" />
        {protect && (
          <Input
            type="password"
            icon={KeyRound}
            placeholder="Link password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </div>
      <Button
        className="mt-5 w-full"
        size="lg"
        icon={<Lock className="h-4 w-4" />}
        onClick={() => toast('Quick Share arrives in a later build')}
      >
        Encrypt &amp; Get Link
      </Button>
      <p className="mt-3 text-center text-xs text-muted">The key stays in the link after #. It never reaches our server.</p>
    </GlassCard>
  )
}

function Hero() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-16 lg:grid-cols-2 lg:pt-24">
      <div>
        <Pill className="mb-6 px-3 py-1 text-sm">
          <Lock className="h-3.5 w-3.5" /> Zero-knowledge file sharing
        </Pill>
        <h1 className="text-5xl leading-tight tracking-tight lg:text-6xl">
          Share Files Securely.
          <br />
          <span className="text-primary">Even We Can&apos;t Read Them.</span>
        </h1>
        <p className="mt-6 max-w-lg text-lg text-body">
          Files are encrypted and signed in your browser before upload. Our server only ever stores ciphertext.
        </p>
        <Link
          to="/signup"
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-ink px-7 py-3.5 font-semibold text-white shadow-lg transition-colors hover:bg-black"
        >
          Get Started Free <ArrowRight className="h-4 w-4" />
        </Link>
        <ul className="mt-10 flex flex-wrap gap-3">
          {facts.map((f) => (
            <li key={f.label} className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-ink">
              <f.icon className="h-4 w-4 text-primary" /> {f.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex justify-center lg:justify-end">
        <QuickShareCard />
      </div>
    </section>
  )
}

const steps = [
  { icon: Lock, title: 'Encrypt in your browser', text: 'A fresh AES-256 key encrypts the file on your device and signs it with your key.' },
  { icon: Upload, title: 'Upload ciphertext only', text: 'The server receives scrambled bytes and a wrapped key it cannot unwrap.' },
  { icon: Download, title: 'Recipient decrypts', text: 'Only the recipient’s browser can unwrap the key, decrypt and verify the signature.' },
]

function HowItWorksSection() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-20">
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <Pill className="mb-4">How it works</Pill>
        <h2 className="text-4xl tracking-tight">Three steps. No trust required.</h2>
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        {steps.map((s, i) => (
          <GlassCard key={s.title} className="relative p-8">
            <span className="absolute right-6 top-6 text-5xl font-bold text-primary/10">{i + 1}</span>
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-white">
              <s.icon className="h-6 w-6" />
            </div>
            <h3 className="mb-2 text-lg">{s.title}</h3>
            <p className="text-sm text-body">{s.text}</p>
          </GlassCard>
        ))}
      </div>
    </section>
  )
}

/* Small UI mocks shown inside each feature card. */
function MockEncryption() {
  return (
    <div className="space-y-2 font-mono text-[11px]">
      <div className="rounded-lg bg-white px-3 py-2 text-ink">report.pdf</div>
      <div className="flex justify-center text-primary">
        <ArrowRight className="h-4 w-4 rotate-90" />
      </div>
      <div className="truncate rounded-lg bg-ink px-3 py-2 text-green-300">8f3a9c01e7b2d45f6a0c1e9b...</div>
    </div>
  )
}
function MockSignature() {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs">
        <CheckCircle2 className="h-4 w-4 text-success" /> <span className="text-ink">Signed by alice@amanah.test</span>
      </div>
      <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs">
        <FileSignature className="h-4 w-4 text-primary" /> <span className="text-ink">ECDSA P-256 · intact</span>
      </div>
    </div>
  )
}
function MockAccess() {
  return (
    <div className="space-y-1.5 text-xs">
      {[
        ['bob@amanah.test', 'Editor'],
        ['carol@amanah.test', 'Viewer · 7 days'],
        ['Public link', '3 / 5 downloads'],
      ].map(([who, role]) => (
        <div key={who} className="flex justify-between rounded-lg bg-white px-3 py-1.5">
          <span className="text-ink">{who}</span>
          <span className="text-muted">{role}</span>
        </div>
      ))}
    </div>
  )
}
function MockTwoFactor() {
  return (
    <div className="flex justify-center gap-1.5">
      {['4', '8', '1', '9', '0', '6'].map((d, i) => (
        <span key={i} className="flex h-9 w-7 items-center justify-center rounded-lg bg-white font-mono text-sm font-semibold text-ink">
          {d}
        </span>
      ))}
    </div>
  )
}
function MockAudit() {
  return (
    <div className="space-y-1.5 font-mono text-[11px]">
      {['file.upload  #a91f', 'share.create #3c07', 'file.download #e5b2'].map((row) => (
        <div key={row} className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5">
          <span className="text-ink">{row}</span>
          <Link2 className="h-3.5 w-3.5 text-primary" />
        </div>
      ))}
    </div>
  )
}
function MockGdpr() {
  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2">
        <Download className="h-4 w-4 text-primary" /> <span className="text-ink">Export my data (JSON)</span>
      </div>
      <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2">
        <FileKey2 className="h-4 w-4 text-danger" /> <span className="text-ink">Destroy keys, data unreadable</span>
      </div>
    </div>
  )
}

const features: Array<{ icon: LucideIcon; title: string; text: string; mock: () => JSX.Element }> = [
  { icon: FileLock2, title: 'End-to-end encryption', text: 'Every file gets its own AES-256-GCM key, created in your browser.', mock: MockEncryption },
  { icon: FileSignature, title: 'Digital signatures', text: 'Know who sent a file and detect any tampering on download.', mock: MockSignature },
  { icon: UserCheck, title: 'Fine-grained access', text: 'Roles, expiry dates, download limits and instant revoke.', mock: MockAccess },
  { icon: Smartphone, title: 'Two-factor login', text: 'Mandatory TOTP codes protect every account.', mock: MockTwoFactor },
  { icon: ScrollText, title: 'Tamper-evident audit log', text: 'Hash-chained events: changing one breaks the chain.', mock: MockAudit },
  { icon: Trash2, title: 'GDPR export and crypto-shredding', text: 'Download your data, or delete keys so nothing can be read again.', mock: MockGdpr },
]

function FeaturesSection() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-28 px-6 py-20">
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <Pill className="mb-4">Features</Pill>
        <h2 className="text-4xl tracking-tight">Security you can see</h2>
        <p className="mt-4 text-body">Built around one idea: the browser encrypts, the server stores and enforces, and neither trusts the other blindly.</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <GlassCard key={f.title} className="flex flex-col p-6">
            <div className="mb-5 rounded-xl bg-gradient-to-br from-primary-50 to-violet-50 p-4">
              <f.mock />
            </div>
            <div className="mb-2 flex items-center gap-2">
              <f.icon className="h-5 w-5 text-primary" />
              <h3 className="text-base">{f.title}</h3>
            </div>
            <p className="text-sm text-body">{f.text}</p>
          </GlassCard>
        ))}
      </div>
    </section>
  )
}

const pipeline: Array<{ icon: LucideIcon; label: string }> = [
  { icon: FileLock2, label: 'File' },
  { icon: KeyRound, label: 'AES key' },
  { icon: Lock, label: 'Ciphertext' },
  { icon: FileKey2, label: 'Wrapped key' },
  { icon: Cloud, label: 'Server' },
]

function HoodTeaser() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-16">
      <GlassCard className="p-8 lg:p-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Pill className="mb-3">Under the hood</Pill>
            <h2 className="text-3xl tracking-tight">Watch every crypto step</h2>
            <p className="mt-2 max-w-xl text-body">Turn on the live panel in the app to see keys created, files encrypted and keys wrapped.</p>
          </div>
          <Link to="/how-it-works" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
            See how it works <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="relative">
          <div className="absolute left-6 right-6 top-7 hidden h-0.5 bg-primary-100 sm:block">
            <span className="hood-dot absolute -top-1 h-2.5 w-2.5 rounded-full bg-primary shadow" />
          </div>
          <ol className="relative grid grid-cols-2 gap-6 sm:grid-cols-5">
            {pipeline.map((p) => (
              <li key={p.label} className="flex flex-col items-center gap-2 text-center">
                <span className="hood-step flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-primary shadow-glass">
                  <p.icon className="h-6 w-6" />
                </span>
                <span className="text-sm font-medium text-ink">{p.label}</span>
              </li>
            ))}
          </ol>
        </div>
      </GlassCard>
    </section>
  )
}

function CtaSection() {
  return (
    <section className="px-6 pb-20 pt-6">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-3xl bg-ink p-3">
        <div className="rounded-2xl bg-gradient-to-br from-primary-100 via-white to-violet-100 px-8 py-16 text-center">
          <h2 className="mx-auto max-w-2xl text-4xl tracking-tight">Start Sharing Files Securely Today</h2>
          <p className="mx-auto mt-4 max-w-lg text-body">Create an account in a minute. Your keys are made in your browser and never leave it unencrypted.</p>
          <Link
            to="/signup"
            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-primary px-7 py-3.5 font-semibold text-white shadow-sm hover:bg-primary-600"
          >
            Create Free Account <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}

export default function Landing() {
  return (
    <>
      <Hero />
      <HowItWorksSection />
      <FeaturesSection />
      <HoodTeaser />
      <CtaSection />
    </>
  )
}

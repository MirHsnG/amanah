/** How it works (WORKFLOW 3.2): the crypto pipeline, step by step, with inline diagrams. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FileLock2, KeyRound, PenLine, Server, ShieldAlert, Share2 } from 'lucide-react'
import { GlassCard } from '../../components'

function Box({ x, y, w = 120, label, tone = '#eef2ff', stroke = '#6366f1' }: { x: number; y: number; w?: number; label: string; tone?: string; stroke?: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={36} rx={10} fill={tone} stroke={stroke} />
      <text x={x + w / 2} y={y + 23} textAnchor="middle" fontSize="12" fill="#0f172a">
        {label}
      </text>
    </g>
  )
}

function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#94a3b8" strokeWidth={2} markerEnd="url(#arrow)" />
}

function Diagram({ children, height = 60 }: { children: ReactNode; height?: number }) {
  return (
    <svg viewBox={`0 0 440 ${height}`} className="mt-4 w-full" role="img" aria-hidden="true">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8" />
        </marker>
      </defs>
      {children}
    </svg>
  )
}

const STEPS: { icon: typeof KeyRound; title: string; text: string; diagram: ReactNode }[] = [
  {
    icon: KeyRound,
    title: '1. Your keys are born in your browser',
    text: 'At sign-up the browser makes an RSA-OAEP-3072 key pair (for receiving file keys) and an ECDSA P-256 pair (for signing). Your password runs through PBKDF2 (600,000 rounds) and HKDF into two separate keys: one proves who you are to the server, the other (the KEK) encrypts your private keys. The KEK never leaves the browser.',
    diagram: (
      <Diagram>
        <Box x={0} y={12} label="Password" />
        <Arrow x1={120} y1={30} x2={158} y2={30} />
        <Box x={160} y={12} label="PBKDF2 + HKDF" />
        <Arrow x1={280} y1={30} x2={318} y2={30} />
        <Box x={320} y={12} label="KEK (stays here)" tone="#ecfdf5" stroke="#10b981" />
      </Diagram>
    ),
  },
  {
    icon: FileLock2,
    title: '2. Each file gets its own AES-256-GCM key',
    text: 'A fresh random 256-bit key encrypts the file and, separately, its name and type. GCM adds a 16-byte tag, so any change to the ciphertext is detected. The file and version ids are bound in as associated data, so a ciphertext cannot be moved to another file.',
    diagram: (
      <Diagram>
        <Box x={0} y={12} label="report.pdf" />
        <Arrow x1={120} y1={30} x2={158} y2={30} />
        <Box x={160} y={12} label="AES-256-GCM" />
        <Arrow x1={280} y1={30} x2={318} y2={30} />
        <Box x={320} y={12} label="ciphertext + tag" tone="#f1f5f9" stroke="#64748b" />
      </Diagram>
    ),
  },
  {
    icon: Share2,
    title: '3. The file key is wrapped for each person',
    text: 'The file key is encrypted with your RSA public key, and with the public key of each person you share with. Only their private key can open their copy. Before sharing, you compare key fingerprints so a swapped key would be caught.',
    diagram: (
      <Diagram>
        <Box x={0} y={12} label="file key" />
        <Arrow x1={120} y1={30} x2={158} y2={30} />
        <Box x={160} y={12} label="RSA-OAEP" />
        <Arrow x1={280} y1={30} x2={318} y2={30} />
        <Box x={320} y={12} label="wrapped key" tone="#f1f5f9" stroke="#64748b" />
      </Diagram>
    ),
  },
  {
    icon: PenLine,
    title: '4. Every upload is signed',
    text: 'Your browser signs a manifest with the SHA-256 hashes of the ciphertext and encrypted name using ECDSA P-256. Downloaders verify the signature before decrypting, so they know who uploaded it and that nobody altered it, including the server.',
    diagram: (
      <Diagram>
        <Box x={0} y={12} label="SHA-256 hashes" />
        <Arrow x1={120} y1={30} x2={158} y2={30} />
        <Box x={160} y={12} label="ECDSA sign" />
        <Arrow x1={280} y1={30} x2={318} y2={30} />
        <Box x={320} y={12} label="verified ✓" tone="#ecfdf5" stroke="#10b981" />
      </Diagram>
    ),
  },
]

const NOISE = [
  ['id', '6f1c…e2a9'],
  ['meta_ct', 'q8Zr0Lw2mX4vTn9aP1sKbE7yHc3uJdQf…'],
  ['content_iv', 'Xk3pV9wq2LmZ8tYb'],
  ['wrapped_key', 'mJ9cR2xP0aLw7QeT4nVb8sKz1yHu5dGf…'],
  ['signature', 'MEUCIQDv3Kp9…7wQ2'],
]

export default function HowItWorks() {
  return (
    <section className="mx-auto max-w-5xl space-y-8 px-6 py-16">
      <GlassCard className="p-10">
        <h1 className="mb-3 text-3xl">How Amanah works</h1>
        <p className="text-body">The browser encrypts, the server stores and enforces, and neither trusts the other blindly. Here is every step.</p>
      </GlassCard>

      <div className="grid gap-6 md:grid-cols-2">
        {STEPS.map((s) => (
          <GlassCard key={s.title}>
            <s.icon className="mb-3 h-6 w-6 text-primary" />
            <h2 className="mb-2 text-lg">{s.title}</h2>
            <p className="text-sm text-body">{s.text}</p>
            {s.diagram}
          </GlassCard>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <GlassCard>
          <Server className="mb-3 h-6 w-6 text-primary" />
          <h2 className="mb-2 text-lg">5. What the server stores</h2>
          <p className="mb-4 text-sm text-body">One row of the database for your file. No name, no key, no content: only ciphertext and wrapped keys.</p>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-4 font-mono text-xs text-slate-200">
            {NOISE.map(([k, v]) => (
              <p key={k} className="truncate">
                <span className="text-sky-300">{k}</span>: {v}
              </p>
            ))}
          </div>
        </GlassCard>
        <GlassCard>
          <ShieldAlert className="mb-3 h-6 w-6 text-primary" />
          <h2 className="mb-2 text-lg">6. What an attacker gets</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm text-body">
            <li>Steals the database: ciphertext and wrapped keys, useless without private keys.</li>
            <li>Steals your password alone: blocked by the mandatory authenticator code.</li>
            <li>Changes a file on the server: the signature check fails and the download is blocked.</li>
            <li>Swaps someone&apos;s public key: the fingerprint no longer matches your pin.</li>
          </ul>
          <p className="mt-4 text-sm">
            Try the ciphers yourself in the{' '}
            <Link to="/crypto-lab" className="text-primary underline">
              Crypto Lab
            </Link>
            .
          </p>
        </GlassCard>
      </div>
    </section>
  )
}

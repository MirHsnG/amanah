/** Crypto Lab (FR-LAB-02, WORKFLOW 3.4). Everything runs in this browser. */
import { useEffect, useRef, useState } from 'react'
import { Button, GlassCard, Input } from '../../components'
import { caesarBreak, caesarEncrypt, randomBytes, sha256, toHex, utf8, vigenereBreak, vigenereEncrypt } from '../../crypto'
import { bitDiff, encryptEcb, encryptGcm, letterCounts, toPixels } from '../../lab/modes'
import { cn } from '../../lib/cn'

type Tab = 'classical' | 'modes' | 'hash'
const TABS: { id: Tab; label: string }[] = [
  { id: 'classical', label: 'Caesar / Vigenère' },
  { id: 'modes', label: 'ECB vs GCM' },
  { id: 'hash', label: 'Hashing' },
]

export default function CryptoLab() {
  const [tab, setTab] = useState<Tab>('classical')
  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-16">
      <GlassCard className="p-10">
        <h1 className="mb-3 text-3xl">Crypto Lab</h1>
        <p className="text-body">Break classical ciphers, see why ECB mode leaks, and watch the avalanche effect. Nothing is sent anywhere.</p>
      </GlassCard>
      <div className="flex gap-1 rounded-xl bg-white/60 p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('flex-1 rounded-lg py-2 text-sm font-medium', tab === t.id ? 'bg-white text-ink shadow-sm' : 'text-body')}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'classical' && <Classical />}
      {tab === 'modes' && <Modes />}
      {tab === 'hash' && <Hashing />}
    </section>
  )
}

/* ---------- Caesar / Vigenère ---------- */

const SAMPLE = 'Security is a process, not a product. The quick brown fox jumps over the lazy dog while the attacker studies letter frequencies.'

function FrequencyChart({ text }: { text: string }) {
  const counts = letterCounts(text)
  const max = Math.max(1, ...counts)
  return (
    <svg viewBox="0 0 520 140" className="w-full" role="img" aria-label="Letter frequency of the ciphertext">
      {counts.map((c, i) => {
        const h = (c / max) * 110
        return (
          <g key={i}>
            <rect x={i * 20 + 2} y={115 - h} width={16} height={h} rx={3} fill="#6366f1" />
            <text x={i * 20 + 10} y={132} textAnchor="middle" fontSize="10" fill="#64748b">
              {String.fromCharCode(65 + i)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function Classical() {
  const [cipher, setCipher] = useState<'caesar' | 'vigenere'>('caesar')
  const [text, setText] = useState(SAMPLE)
  const [key, setKey] = useState('3')
  const [broken, setBroken] = useState<{ key: string; plaintext: string } | null>(null)

  const shift = Number.parseInt(key, 10)
  const ct = cipher === 'caesar' ? caesarEncrypt(text, Number.isFinite(shift) ? ((shift % 26) + 26) % 26 : 0) : vigenereEncrypt(text, key)

  function breakIt() {
    if (cipher === 'caesar') {
      const best = caesarBreak(ct)[0]
      setBroken({ key: `shift ${best.shift}`, plaintext: best.plaintext })
    } else {
      const r = vigenereBreak(ct)
      setBroken({ key: r.key, plaintext: r.plaintext })
    }
  }

  return (
    <GlassCard className="space-y-4">
      <div className="flex gap-4 text-sm">
        {(['caesar', 'vigenere'] as const).map((c) => (
          <label key={c} className="flex items-center gap-2">
            <input
              type="radio"
              checked={cipher === c}
              onChange={() => {
                setCipher(c)
                setKey(c === 'caesar' ? '3' : 'LEMON')
                setBroken(null)
              }}
            />
            {c === 'caesar' ? 'Caesar' : 'Vigenère'}
          </label>
        ))}
      </div>
      <label className="block space-y-1 text-sm">
        <span className="font-medium text-ink">Plaintext</span>
        <textarea className="field min-h-24" value={text} onChange={(e) => (setText(e.target.value), setBroken(null))} />
      </label>
      <Input label={cipher === 'caesar' ? 'Shift (0-25)' : 'Keyword'} value={key} onChange={(e) => (setKey(e.target.value), setBroken(null))} />
      <div>
        <p className="text-sm font-medium text-ink">Ciphertext</p>
        <p className="break-words rounded-xl bg-slate-50 p-3 font-mono text-sm text-ink">{ct}</p>
      </div>
      <FrequencyChart text={ct} />
      <Button onClick={breakIt}>Break it</Button>
      {broken && (
        <div className="rounded-xl bg-emerald-50 p-3 text-sm">
          <p className="text-emerald-700">
            Recovered key: <span className="font-mono font-semibold">{broken.key}</span>
          </p>
          <p className="mt-1 break-words text-ink">{broken.plaintext}</p>
          <p className="mt-2 text-xs text-muted">Found by comparing letter frequencies with English (chi-squared). Longer texts break more reliably.</p>
        </div>
      )}
    </GlassCard>
  )
}

/* ---------- ECB vs GCM ---------- */

const SIZE = 128

function drawSource(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.fillStyle = '#4f46e5'
  // A padlock: shackle + body, then the name.
  ctx.lineWidth = 10
  ctx.strokeStyle = '#4f46e5'
  ctx.beginPath()
  ctx.arc(64, 44, 20, Math.PI, 0)
  ctx.stroke()
  ctx.fillRect(32, 44, 64, 44)
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 20px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('AMANAH', 64, 116)
  return ctx.getImageData(0, 0, SIZE, SIZE)
}

function paint(canvas: HTMLCanvasElement | null, bytes: Uint8Array) {
  const ctx = canvas?.getContext('2d')
  if (!ctx) return
  ctx.putImageData(new ImageData(toPixels(bytes), SIZE, SIZE), 0, 0)
}

function Modes() {
  const src = useRef<HTMLCanvasElement>(null)
  const ecb = useRef<HTMLCanvasElement>(null)
  const gcm = useRef<HTMLCanvasElement>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (src.current) drawSource(src.current)
  }, [])

  async function run() {
    if (!src.current) return
    setBusy(true)
    try {
      const img = drawSource(src.current)
      if (!img) return
      const raw = new Uint8Array(img.data.buffer.slice(0))
      const key = randomBytes(32)
      paint(ecb.current, await encryptEcb(key, raw))
      paint(gcm.current, await encryptGcm(key, raw))
      key.fill(0)
      setDone(true)
    } finally {
      setBusy(false)
    }
  }

  const frame = (label: string, ref: React.RefObject<HTMLCanvasElement>) => (
    <figure className="space-y-2 text-center">
      <canvas ref={ref} width={SIZE} height={SIZE} className="mx-auto h-48 w-48 rounded-xl border border-slate-200 bg-slate-50 [image-rendering:pixelated]" />
      <figcaption className="text-sm text-body">{label}</figcaption>
    </figure>
  )

  return (
    <GlassCard className="space-y-4">
      <p className="text-sm text-body">
        The same random AES-256 key encrypts the raw pixels twice. ECB encrypts each 16-byte block on its own, so equal blocks stay equal and the shape
        shows through. GCM never repeats a keystream, so the result is noise.
      </p>
      <div className="grid gap-6 sm:grid-cols-3">
        {frame('Original', src)}
        {frame('AES-ECB', ecb)}
        {frame('AES-GCM', gcm)}
      </div>
      <Button loading={busy} onClick={() => void run()}>
        {done ? 'Encrypt again with a new key' : 'Encrypt'}
      </Button>
    </GlassCard>
  )
}

/* ---------- Hashing ---------- */

function Hashing() {
  const [text, setText] = useState('Amanah keeps your files safe.')
  const [hash, setHash] = useState('')
  const [prev, setPrev] = useState<{ hash: string; bits: number } | null>(null)

  useEffect(() => {
    let alive = true
    void sha256(utf8(text)).then((h) => alive && setHash(toHex(h)))
    return () => {
      alive = false
    }
  }, [text])

  async function flip() {
    if (!text) return
    const i = Math.floor(text.length / 2)
    const next = text.slice(0, i) + String.fromCharCode(text.charCodeAt(i) ^ 1) + text.slice(i + 1)
    const [a, b] = await Promise.all([sha256(utf8(text)), sha256(utf8(next))])
    setPrev({ hash: toHex(a), bits: bitDiff(a, b) })
    setText(next)
  }

  return (
    <GlassCard className="space-y-4">
      <Input label="Input" value={text} onChange={(e) => (setText(e.target.value), setPrev(null))} />
      <div>
        <p className="text-sm font-medium text-ink">SHA-256</p>
        <p className="break-all rounded-xl bg-slate-50 p-3 font-mono text-sm">
          {Array.from(hash, (ch, i) => (
            <span key={i} className={cn(prev && prev.hash[i] !== ch && 'rounded bg-amber-200 text-ink')}>
              {ch}
            </span>
          ))}
        </p>
      </div>
      {prev && (
        <div className="text-sm text-body">
          <p className="break-all font-mono text-xs text-muted">before: {prev.hash}</p>
          <p className="mt-2">
            One character changed, and <span className="font-semibold text-ink">{prev.bits} of 256</span> output bits flipped (about half: the avalanche
            effect). Highlighted digits differ.
          </p>
        </div>
      )}
      <Button variant="outline" onClick={() => void flip()} disabled={!text}>
        Change one character
      </Button>
    </GlassCard>
  )
}

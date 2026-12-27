import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, Download, Printer } from 'lucide-react'
import { Button } from '../Button'
import { Input } from '../Input'
import { useToast } from '../Toast'
import { downloadText } from '../../lib/download'

async function copy(text: string, toast: (m: string, k?: 'success' | 'error') => void) {
  try {
    await navigator.clipboard.writeText(text)
    toast('Copied to clipboard', 'success')
  } catch {
    toast('Copy failed: select the text and copy it by hand', 'error')
  }
}

/** Six digits only; works for TOTP codes. */
export function CodeField({ value, onChange, label = '6-digit code' }: { value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <Input
      label={label}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      placeholder="123456"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      inputClassName="font-mono tracking-[0.3em]"
    />
  )
}

/** TOTP code, or a backup code behind a toggle. Returns the request body shape. */
export function CodeOrBackupField({
  onChange,
}: {
  onChange: (v: { code: string } | { backup_code: string } | null) => void
}) {
  const [backup, setBackup] = useState(false)
  const [value, setValue] = useState('')
  function update(v: string, useBackup = backup) {
    setValue(v)
    if (useBackup) onChange(v.trim().length >= 10 ? { backup_code: v.trim() } : null)
    else onChange(/^\d{6}$/.test(v) ? { code: v } : null)
  }
  return (
    <div className="space-y-2">
      {backup ? (
        <Input label="Backup code" autoComplete="off" value={value} onChange={(e) => update(e.target.value)} inputClassName="font-mono" />
      ) : (
        <CodeField value={value} onChange={(v) => update(v)} />
      )}
      <button
        type="button"
        className="text-sm font-medium text-primary hover:underline"
        onClick={() => {
          setBackup(!backup)
          update('', !backup)
        }}
      >
        {backup ? 'Use my authenticator app' : 'Use a backup code'}
      </button>
    </div>
  )
}

/** QR for the authenticator app plus the secret for manual entry. */
export function TotpQr({ uri }: { uri: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    QRCode.toDataURL(uri, { margin: 1, width: 200 }).then(setSrc, () => setSrc(null))
  }, [uri])
  let secret = ''
  try {
    secret = new URL(uri).searchParams.get('secret') ?? ''
  } catch {
    secret = ''
  }
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
      <div className="rounded-xl bg-white p-2 shadow-sm">
        {src ? <img src={src} alt="QR code for your authenticator app" width={200} height={200} /> : <div className="h-[200px] w-[200px]" />}
      </div>
      <div className="space-y-2 text-sm text-body">
        <p>Scan with Google Authenticator, Microsoft Authenticator or any TOTP app.</p>
        <p>Can't scan? Enter this key by hand:</p>
        <p className="break-all rounded-lg bg-slate-100 p-2 font-mono text-xs text-ink">{secret.match(/.{1,4}/g)?.join(' ')}</p>
      </div>
    </div>
  )
}

export function BackupCodesView({ codes }: { codes: string[] }) {
  const toast = useToast()
  const text = codes.join('\n')
  return (
    <div className="space-y-3">
      <p className="text-sm text-body">Each code works once if you lose your phone. Keep them somewhere safe; they are shown only now.</p>
      <ul className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 font-mono text-sm text-ink">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" icon={<Download className="h-4 w-4" />} onClick={() => downloadText(`Amanah backup codes\n\n${text}\n`, 'amanah-backup-codes.txt')}>
          Download .txt
        </Button>
        <Button variant="outline" size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => copy(text, toast)}>
          Copy
        </Button>
      </div>
    </div>
  )
}

export function RecoveryKeyView({ formatted, email }: { formatted: string; email: string }) {
  const toast = useToast()
  const file = `Amanah recovery key\nAccount: ${email}\n\n${formatted}\n\nKeep this offline. Without it, a lost password means lost files.\n`
  return (
    <div className="space-y-3">
      <p className="break-words rounded-xl bg-slate-50 p-4 text-center font-mono text-lg tracking-wider text-ink">{formatted}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" icon={<Download className="h-4 w-4" />} onClick={() => downloadText(file, 'amanah-recovery-key.txt')}>
          Download .txt
        </Button>
        <Button variant="outline" size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => copy(formatted, toast)}>
          Copy
        </Button>
        <Button variant="outline" size="sm" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
          Print
        </Button>
      </div>
    </div>
  )
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">
      {message}
    </p>
  )
}

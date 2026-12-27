import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, KeyRound } from 'lucide-react'
import { Button } from '../Button'
import { useToast } from '../Toast'

/** Shows a freshly created share URL. The secret exists only in this component's state. */
export function LinkResult({ url, note }: { url: string; note?: string }) {
  const toast = useToast()
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 180 }).then(setQr, () => setQr(null))
  }, [url])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      toast('Link copied', 'success')
    } catch {
      toast('Copy failed. Select the link and copy it manually.', 'error')
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input readOnly value={url} aria-label="Share link" className="field font-mono text-xs" onFocus={(e) => e.target.select()} />
        <Button variant="outline" icon={<Copy className="h-4 w-4" />} onClick={() => void copy()}>
          Copy
        </Button>
      </div>
      {qr && <img src={qr} alt="QR code for the share link" className="mx-auto h-44 w-44 rounded-xl border border-slate-200" />}
      <p className="flex items-start gap-2 rounded-xl bg-primary-50 p-3 text-xs text-primary-600">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          The part after # is the key. It never reaches our server.
          {note ? ` ${note}` : ''}
        </span>
      </p>
    </div>
  )
}

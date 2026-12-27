import type { Alert } from '../api/admin'
import { Pill, type PillTone } from '../components'
import { formatDate } from '../lib/format'

const TONE: Record<Alert['severity'], PillTone> = { info: 'blue', warning: 'amber', high: 'red' }

export function AlertList({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) return <p className="text-sm text-muted">No security alerts.</p>
  return (
    <ul className="divide-y divide-slate-100">
      {alerts.map((a) => (
        <li key={a.id} className="flex items-start gap-3 py-3">
          <Pill tone={TONE[a.severity]}>{a.severity}</Pill>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink">{a.message}</p>
            <p className="text-xs text-muted">
              {a.kind}
              {a.user ? ` · ${a.user.name}` : ''} · {formatDate(a.created_at)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

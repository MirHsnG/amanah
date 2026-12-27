import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button, GlassCard, Table, useToast } from '../../components'
import { exportActivityCsv, listActivity, type ActivityFilter } from '../../api/account'
import { errorText } from '../../api/client'
import type { ActivityEntry } from '../../api/types'
import { downloadBlob } from '../../lib/download'
import { EVENT_NAMES, eventLabel } from '../../lib/events'
import { formatDate } from '../../lib/format'

/** Date inputs give YYYY-MM-DD; "to" should include that whole day. */
function toFilter(event: string, from: string, to: string): ActivityFilter {
  return {
    event: event || undefined,
    from: from ? `${from}T00:00:00` : undefined,
    to: to ? `${to}T23:59:59` : undefined,
  }
}

export default function Activity() {
  const [event, setEvent] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const filter = toFilter(event, from, to)
  const { data = [], isLoading, error } = useQuery({ queryKey: ['activity', filter], queryFn: () => listActivity(filter) })

  async function exportCsv() {
    setBusy(true)
    try {
      downloadBlob(await exportActivityCsv(filter), 'amanah-activity.csv')
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Activity</h1>
        <Button variant="outline" icon={<Download className="h-4 w-4" />} loading={busy} onClick={exportCsv}>
          Export CSV
        </Button>
      </div>
      <GlassCard className="flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Event</span>
          <select className="field" value={event} onChange={(e) => setEvent(e.target.value)}>
            <option value="">All events</option>
            {EVENT_NAMES.map((n) => (
              <option key={n} value={n}>
                {eventLabel(n)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">From</span>
          <input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">To</span>
          <input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </GlassCard>
      <GlassCard className="p-2">
        {error ? (
          <p className="p-4 text-sm text-danger">{errorText(error)}</p>
        ) : (
          <Table<ActivityEntry>
            rows={data}
            rowKey={(r) => String(r.seq)}
            empty={<p className="p-6 text-center text-sm text-muted">{isLoading ? 'Loading…' : 'No events match these filters.'}</p>}
            columns={[
              { key: 'ts', header: 'Time', render: (r) => formatDate(r.ts) },
              { key: 'event', header: 'Event', render: (r) => <span className="font-medium text-ink">{eventLabel(r.event)}</span> },
              { key: 'target', header: 'Target', render: (r) => (r.target_type ? `${r.target_type}` : '-') },
              { key: 'ip', header: 'IP', render: (r) => r.ip ?? '-' },
              { key: 'device', header: 'Device', render: (r) => <span className="line-clamp-1 max-w-xs">{r.device ?? '-'}</span> },
            ]}
          />
        )}
      </GlassCard>
    </div>
  )
}

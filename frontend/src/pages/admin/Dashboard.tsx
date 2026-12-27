import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Database, FileText, Link2, Lock, ShieldAlert, Users, XCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { getStats, listAlerts } from '../../api/admin'
import { errorText } from '../../api/client'
import { AlertList } from '../../admin/AlertList'
import { SigninChart } from '../../admin/SigninChart'
import { GlassCard, Spinner } from '../../components'
import { formatBytes } from '../../lib/format'

function Stat({ icon: Icon, label, value, danger }: { icon: LucideIcon; label: string; value: string | number; danger?: boolean }) {
  return (
    <GlassCard className="flex items-center gap-3 p-4">
      <Icon className={danger ? 'h-6 w-6 text-danger' : 'h-6 w-6 text-primary'} />
      <div>
        <p className="text-xs text-muted">{label}</p>
        <p className="text-xl font-semibold text-ink">{value}</p>
      </div>
    </GlassCard>
  )
}

export default function Dashboard() {
  const stats = useQuery({ queryKey: ['admin', 'stats'], queryFn: getStats })
  const alerts = useQuery({ queryKey: ['admin', 'alerts'], queryFn: listAlerts })
  const s = stats.data
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Security dashboard</h1>
      {stats.isLoading && <Spinner />}
      {stats.error && <p className="text-sm text-danger">{errorText(stats.error)}</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat icon={Users} label="Users" value={s.users} />
            <Stat icon={FileText} label="Files" value={s.files} />
            <Stat icon={Database} label="Storage" value={formatBytes(s.storage_bytes)} />
            <Stat icon={Link2} label="Active links" value={s.active_links} />
            <Stat icon={XCircle} label="Failed sign-ins (24h)" value={s.failed_signins_24h} danger={s.failed_signins_24h > 0} />
            <Stat icon={Lock} label="Locked accounts" value={s.locked_accounts} danger={s.locked_accounts > 0} />
            <Stat icon={ShieldAlert} label="Integrity failures" value={s.integrity_failures} danger={s.integrity_failures > 0} />
            <Stat icon={AlertTriangle} label="Canary alerts" value={s.canary_alerts} danger={s.canary_alerts > 0} />
          </div>
          <GlassCard className="p-5">
            <h2 className="mb-3 text-lg">Sign-ins, last 7 days</h2>
            <SigninChart data={s.signins_7d} />
          </GlassCard>
        </>
      )}
      <GlassCard className="p-5">
        <h2 className="mb-3 text-lg">Latest security alerts</h2>
        {alerts.isLoading ? <Spinner /> : <AlertList alerts={(alerts.data ?? []).slice(0, 10)} />}
      </GlassCard>
    </div>
  )
}

import { LayoutDashboard } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Dashboard() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Security dashboard</h1>
      <GlassCard>
        <EmptyState icon={LayoutDashboard} title="Nothing here yet" description="System health, login failures and security events will appear here." />
      </GlassCard>
    </div>
  )
}

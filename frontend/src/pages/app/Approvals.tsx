import { CheckSquare } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Approvals() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Approvals</h1>
      <GlassCard>
        <EmptyState icon={CheckSquare} title="Nothing here yet" description="Requests to open restricted files (2-of-3 approval) will appear here." />
      </GlassCard>
    </div>
  )
}

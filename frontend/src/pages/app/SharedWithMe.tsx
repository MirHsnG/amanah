import { Users2 } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function SharedWithMe() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Shared with me</h1>
      <GlassCard>
        <EmptyState icon={Users2} title="Nothing here yet" description="Files other people share with you will appear here." />
      </GlassCard>
    </div>
  )
}

import { Swords } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function AttackLab() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Attack Lab</h1>
      <GlassCard>
        <EmptyState icon={Swords} title="Nothing here yet" description="Live attack demonstrations will run here." />
      </GlassCard>
    </div>
  )
}

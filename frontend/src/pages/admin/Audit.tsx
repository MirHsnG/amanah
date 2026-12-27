import { FileSearch } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Audit() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Audit log</h1>
      <GlassCard>
        <EmptyState icon={FileSearch} title="Nothing here yet" description="The hash-chained audit log and chain verification will appear here." />
      </GlassCard>
    </div>
  )
}

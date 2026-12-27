import { UserRound } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function PrivacyData() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Privacy & Data</h1>
      <GlassCard>
        <EmptyState icon={UserRound} title="Nothing here yet" description="Export your data, manage consent or delete your account here." />
      </GlassCard>
    </div>
  )
}

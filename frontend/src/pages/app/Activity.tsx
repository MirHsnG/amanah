import { Activity as ActivityIcon } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Activity() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Activity</h1>
      <GlassCard>
        <EmptyState icon={ActivityIcon} title="Nothing here yet" description="Your account and file activity will appear here." />
      </GlassCard>
    </div>
  )
}

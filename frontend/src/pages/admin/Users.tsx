import { Users as UsersIcon } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Users() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Users</h1>
      <GlassCard>
        <EmptyState icon={UsersIcon} title="Nothing here yet" description="User management (no access to keys or content) will appear here." />
      </GlassCard>
    </div>
  )
}

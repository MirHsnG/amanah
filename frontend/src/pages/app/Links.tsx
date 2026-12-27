import { Link2 } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Links() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Share links</h1>
      <GlassCard>
        <EmptyState icon={Link2} title="Nothing here yet" description="Links you create for files will appear here, with expiry and download counts." />
      </GlassCard>
    </div>
  )
}

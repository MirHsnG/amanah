import { ShieldCheck } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function SecurityCenter() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Security Center</h1>
      <GlassCard>
        <EmptyState icon={ShieldCheck} title="Nothing here yet" description="Two-factor login, sessions, password and key fingerprints will be managed here." />
      </GlassCard>
    </div>
  )
}

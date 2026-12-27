import { Settings as SettingsIcon } from 'lucide-react'
import { EmptyState, GlassCard } from '../../components'

export default function Settings() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Settings</h1>
      <GlassCard>
        <EmptyState icon={SettingsIcon} title="Nothing here yet" description="Profile and preferences will be managed here." />
      </GlassCard>
    </div>
  )
}

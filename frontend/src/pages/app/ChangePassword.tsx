import { useNavigate } from 'react-router-dom'
import { GlassCard } from '../../components'
import { ChangePasswordForm } from '../../components/auth/ChangePasswordForm'
import { useVault } from '../../vault/useVault'

export default function ChangePassword() {
  const { user } = useVault()
  const navigate = useNavigate()
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-2xl">Change your password</h1>
      {user?.force_password_change && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          You must choose a new password before continuing. This happens after a reported suspicious sign-in or an administrator request.
        </p>
      )}
      <GlassCard className="p-6">
        <ChangePasswordForm onDone={() => navigate('/app')} />
      </GlassCard>
    </div>
  )
}

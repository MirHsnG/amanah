import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Spinner } from '../components'
import Unlock from '../pages/auth/Unlock'
import NotFound from '../pages/NotFound'
import { useVault } from './useVault'

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner />
    </div>
  )
}

/** /app and /admin: session required, keys unlocked, forced password change honoured. */
export function RequireVault({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { status, user } = useVault()
  const { pathname } = useLocation()
  if (status === 'loading') return <Loading />
  if (status === 'anonymous' || !user) return <Navigate to="/login" replace />
  if (status === 'locked') return <Unlock />
  if (user.force_password_change && pathname !== '/app/change-password') return <Navigate to="/app/change-password" replace />
  // Non-admins see the same page as for any unknown URL (deny = not found).
  if (admin && user.role !== 'admin') return <NotFound />
  return <>{children}</>
}

/** /login and /signup: already unlocked users go straight to the app. */
export function RedirectIfUnlocked({ children }: { children: ReactNode }) {
  const { status } = useVault()
  if (status === 'unlocked') return <Navigate to="/app" replace />
  return <>{children}</>
}

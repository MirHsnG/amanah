import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Button, GlassCard, Input } from '../../components'
import { ErrorNote } from '../../components/auth/Secrets'
import { Background } from '../../layouts/Background'
import { useVault } from '../../vault/useVault'

/** Shown when a session exists but the keys are not in memory (idle lock or reload). */
export default function Unlock() {
  const vault = useVault()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await vault.unlockWithPassword(password)
    } catch (err) {
      setError(err instanceof Error ? `${err.message}. Try again, or sign out and use your recovery key.` : 'Unlock failed')
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center p-6">
      <Background />
      <GlassCard className="w-full max-w-sm space-y-5 p-8">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-primary" />
          <h1 className="text-xl">Your vault is locked</h1>
        </div>
        <p className="text-sm text-body">
          {vault.user ? `Signed in as ${vault.user.email}. ` : ''}Enter your password to decrypt your keys in this browser. Nothing is sent to
          the server.
        </p>
        <ErrorNote message={error} />
        <form onSubmit={submit} className="space-y-4">
          <Input label="Password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" className="w-full" loading={busy} disabled={!password}>
            Unlock
          </Button>
        </form>
        <button
          type="button"
          className="w-full text-center text-sm text-primary hover:underline"
          onClick={() => void vault.logout().then(() => navigate('/login'))}
        >
          Sign out
        </button>
      </GlassCard>
    </div>
  )
}

import { useState, type FormEvent } from 'react'
import { Button } from '../Button'
import { Input } from '../Input'
import { useToast } from '../Toast'
import { CodeField, ErrorNote } from './Secrets'
import { NewPasswordFields, useStrength } from './PasswordFields'
import { changePassword } from '../../api/account'
import { errorText, netStep } from '../../api/client'
import { passwordOk } from '../../lib/password'
import { openRawWithPassword, rewrapForNewPassword, wipe } from '../../vault/vaultCrypto'
import { useVault } from '../../vault/useVault'

/** Re-wraps the private keys under a new password. No file is re-encrypted. */
export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const vault = useVault()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const strength = useStrength(password, vault.user ? [vault.user.email, vault.user.name] : [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!vault.vault) return
    setBusy(true)
    setError(null)
    try {
      const { authKey, raw } = await openRawWithPassword(current, vault.vault)
      let wrapped
      try {
        wrapped = await rewrapForNewPassword(password, raw)
      } finally {
        wipe(raw)
      }
      const { kek, auth_key: newAuthKey, ...blobs } = wrapped
      const res = await changePassword({ auth_key: authKey, code, new_auth_key: newAuthKey, password_score: strength.score, ...blobs })
      netStep('Sent re-wrapped private keys (server never sees either password)', 'session rotated')
      const { salt, iterations, ...kekBlobs } = blobs
      await vault.setUnlocked(res.user, { ...vault.vault, salt, iterations, ...kekBlobs }, kek)
      setCurrent('')
      setPassword('')
      setConfirm('')
      setCode('')
      toast('Password changed', 'success')
      onDone?.()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <ErrorNote message={error} />
      <Input label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <NewPasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} strength={strength} />
      <CodeField value={code} onChange={setCode} label="Code from your authenticator" />
      <Button type="submit" loading={busy} disabled={!current || code.length !== 6 || !passwordOk(password, confirm, strength.score)}>
        Change password
      </Button>
    </form>
  )
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { KeyRound, Mail } from 'lucide-react'
import { Button, GlassCard, Input, useToast } from '../../components'
import { CodeOrBackupField, ErrorNote } from '../../components/auth/Secrets'
import { NewPasswordFields, useStrength } from '../../components/auth/PasswordFields'
import * as authApi from '../../api/auth'
import { errorText, netStep } from '../../api/client'
import type { CodeOrBackup, VaultRecovery } from '../../api/types'
import { b64uEncode, decryptPrivateRaw, deriveFromRecovery, parseRecoveryKey, type RawPrivate } from '../../crypto'
import { passwordOk } from '../../lib/password'
import { recoveryBlobsOf, rewrapForNewPassword, wipe } from '../../vault/vaultCrypto'
import { useVault } from '../../vault/useVault'

export default function Recover() {
  const [stage, setStage] = useState<'key' | 'password'>('key')
  const [email, setEmail] = useState('')
  const [recoveryText, setRecoveryText] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [second, setSecond] = useState<CodeOrBackup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Raw private bytes live here only between the two steps, then are wiped.
  const raw = useRef<RawPrivate | null>(null)
  const pub = useRef<VaultRecovery | null>(null)
  const strength = useStrength(password, [email])
  const vault = useVault()
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(
    () => () => {
      if (raw.current) wipe(raw.current)
      raw.current = null
    },
    [],
  )

  async function submitKey(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      let recoveryKey: Uint8Array
      try {
        recoveryKey = parseRecoveryKey(recoveryText)
      } catch {
        throw new Error('That recovery key is not valid. It has 52 characters in groups of four; check for typos.')
      }
      const { recoveryAuth, recoveryKek } = await deriveFromRecovery(recoveryKey)
      recoveryKey.fill(0)
      const res = await authApi.recoverStart(email.trim(), b64uEncode(recoveryAuth))
      netStep('Sent recovery auth key (the recovery key itself never leaves the browser)')
      raw.current = await decryptPrivateRaw(recoveryKek, recoveryBlobsOf(res.vault_recovery))
      pub.current = res.vault_recovery
      setRecoveryText('')
      setStage('password')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault()
    if (!raw.current || !pub.current || !second) return
    setBusy(true)
    setError(null)
    try {
      const wrapped = await rewrapForNewPassword(password, raw.current)
      const { kek, ...body } = wrapped
      const res = await authApi.recoverComplete({ ...second, ...body, password_score: strength.score })
      netStep('Sent re-encrypted private keys under the new password', 'no file needed re-encrypting; other sessions signed out')
      wipe(raw.current)
      raw.current = null
      await vault.setUnlocked(res.user, res.vault, kek, { freshSession: true })
      toast('Password reset. Your files are safe.', 'success')
      navigate('/app')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-6 py-16">
      <GlassCard className="space-y-5 p-8">
        <h1 className="text-2xl">Forgot password</h1>
        <ErrorNote message={error} />
        {stage === 'key' && (
          <form onSubmit={submitKey} className="space-y-4">
            <p className="text-sm text-body">
              Enter your email and the recovery key you saved at sign-up. Your browser uses it to decrypt your private keys, then you choose
              a new password.
            </p>
            <Input label="Email" icon={Mail} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Recovery key" icon={KeyRound} autoComplete="off" className="font-mono" value={recoveryText} onChange={(e) => setRecoveryText(e.target.value)} />
            <Button type="submit" className="w-full" loading={busy} disabled={!email || !recoveryText}>
              Continue
            </Button>
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              If you have lost the recovery key too, your old files cannot be recovered by anyone, including us. An administrator can only
              reset the account empty.
            </p>
            <Link to="/login" className="block text-center text-sm text-primary hover:underline">
              Back to log in
            </Link>
          </form>
        )}
        {stage === 'password' && (
          <form onSubmit={submitPassword} className="space-y-4">
            <p className="text-sm text-success">Recovery key accepted. Your private keys were decrypted in this browser.</p>
            <NewPasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} strength={strength} />
            <CodeOrBackupField onChange={setSecond} />
            <Button type="submit" className="w-full" loading={busy} disabled={!passwordOk(password, confirm, strength.score) || !second}>
              Set new password
            </Button>
          </form>
        )}
      </GlassCard>
    </section>
  )
}

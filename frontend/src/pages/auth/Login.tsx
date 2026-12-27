import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Lock, Mail } from 'lucide-react'
import { Button, GlassCard, Input, useToast } from '../../components'
import { BackupCodesView, CodeField, CodeOrBackupField, ErrorNote, TotpQr } from '../../components/auth/Secrets'
import * as authApi from '../../api/auth'
import { errorText, netStep } from '../../api/client'
import type { CodeOrBackup, User, Vault } from '../../api/types'
import { b64uDecode, b64uEncode, deriveFromPassword } from '../../crypto'
import { useVault } from '../../vault/useVault'

type Stage = 'password' | 'totp' | 'register_totp' | 'backup_codes'

export default function Login() {
  const [stage, setStage] = useState<Stage>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [second, setSecond] = useState<CodeOrBackup | null>(null)
  const [code, setCode] = useState('')
  const [otpUri, setOtpUri] = useState('')
  const [backupCodes, setBackupCodes] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The KEK derived at step 1 is reused to unlock the vault; never re-derived or stored.
  const kek = useRef<CryptoKey | null>(null)
  const session = useRef<{ user: User; vault: Vault } | null>(null)
  const vault = useVault()
  const navigate = useNavigate()
  const toast = useToast()
  const { notice, clearNotice } = vault

  useEffect(() => {
    if (notice) {
      setError(notice)
      clearNotice()
    }
  }, [notice, clearNotice])
  useEffect(() => () => void (kek.current = null), [])

  async function unlockAndGo(user: User, v: Vault) {
    if (!kek.current) throw new Error('Please sign in again.')
    await vault.setUnlocked(user, v, kek.current, { freshSession: true })
    kek.current = null
    toast(`Welcome back, ${user.name}`, 'success')
    navigate('/app')
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const submitPassword = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const { salt, iterations } = await authApi.prelogin(email.trim())
      netStep('Fetched salt for this account', `${iterations.toLocaleString('en-US')} PBKDF2 iterations`)
      const derived = await deriveFromPassword(password, b64uDecode(salt), iterations)
      const res = await authApi.login(email.trim(), b64uEncode(derived.authKey))
      netStep('Sent auth key (server never sees the password)')
      kek.current = derived.kek
      setPassword('')
      if (res.next === 'register_totp') {
        setOtpUri(res.otpauth_uri)
        setStage('register_totp')
      } else {
        setStage('totp')
      }
    })
  }

  const submitTotp = (e: FormEvent) => {
    e.preventDefault()
    if (!second) return
    void run(async () => {
      const res = await authApi.loginTotp(second)
      netStep('Second factor accepted; session started', 'HttpOnly cookie set by the server')
      await unlockAndGo(res.user, res.vault)
    })
  }

  const submitRegisterTotp = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const res = await authApi.registerVerify(code)
      netStep('Verified 2FA code; account activated')
      session.current = { user: res.user, vault: res.vault }
      setBackupCodes(res.backup_codes)
      setStage('backup_codes')
    })
  }

  return (
    <section className="mx-auto max-w-md px-6 py-16">
      <GlassCard className="space-y-5 p-8">
        <h1 className="text-2xl">Log in</h1>
        <ErrorNote message={error} />

        {stage === 'password' && (
          <form onSubmit={submitPassword} className="space-y-4">
            <Input label="Email" icon={Mail} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Password" icon={Lock} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" className="w-full" loading={busy} disabled={!email || !password}>
              Continue
            </Button>
            <div className="flex justify-between text-sm">
              <Link to="/recover" className="text-primary hover:underline">
                Forgot password?
              </Link>
              <Link to="/signup" className="text-primary hover:underline">
                Create an account
              </Link>
            </div>
          </form>
        )}

        {stage === 'totp' && (
          <form onSubmit={submitTotp} className="space-y-4">
            <p className="text-sm text-body">Enter the code from your authenticator app.</p>
            <CodeOrBackupField onChange={setSecond} />
            <Button type="submit" className="w-full" loading={busy} disabled={!second}>
              Verify and unlock
            </Button>
          </form>
        )}

        {stage === 'register_totp' && (
          <form onSubmit={submitRegisterTotp} className="space-y-4">
            <p className="text-sm text-body">Two-factor login is required. Set it up to finish activating your account.</p>
            <TotpQr uri={otpUri} />
            <CodeField value={code} onChange={setCode} />
            <Button type="submit" className="w-full" loading={busy} disabled={code.length !== 6}>
              Verify and activate
            </Button>
          </form>
        )}

        {stage === 'backup_codes' && (
          <div className="space-y-4">
            <BackupCodesView codes={backupCodes} />
            <Button
              className="w-full"
              loading={busy}
              onClick={() =>
                void run(async () => {
                  if (session.current) await unlockAndGo(session.current.user, session.current.vault)
                })
              }
            >
              Continue to Amanah
            </Button>
          </div>
        )}
      </GlassCard>
    </section>
  )
}

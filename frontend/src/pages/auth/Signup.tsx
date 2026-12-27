import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { KeyRound, Loader2, Lock, Mail, User as UserIcon } from 'lucide-react'
import { Button, GlassCard, Input, Stepper, useToast } from '../../components'
import { BackupCodesView, CodeField, ErrorNote, RecoveryKeyView, TotpQr } from '../../components/auth/Secrets'
import { NewPasswordFields, useStrength } from '../../components/auth/PasswordFields'
import * as authApi from '../../api/auth'
import { ApiError, errorText, netStep } from '../../api/client'
import type { RegisterBody, User, Vault } from '../../api/types'
import { b64uEncode, deriveFromPassword, deriveFromRecovery, encryptPrivate, exportPkcs8, exportPublic, formatRecoveryKey, generateUserKeys, newRecoveryKey, newSalt, PBKDF2_ITERATIONS, type RawPrivate } from '../../crypto'
import { passwordOk } from '../../lib/password'
import { toKekBlobs, toRecoveryBlobs, wipe } from '../../vault/vaultCrypto'
import { useVault } from '../../vault/useVault'

const STEPS = ['Account', 'Your keys', 'Recovery key', 'Two-factor login']

/** Everything happens in the browser; only the auth key, public keys and encrypted blobs go to the server. */
async function buildRegistration(name: string, email: string, password: string, score: number) {
  const { encPair, signPair, vaultKeyRaw } = await generateUserKeys()
  const raw: RawPrivate = {
    encPkcs8: await exportPkcs8(encPair.privateKey),
    signPkcs8: await exportPkcs8(signPair.privateKey),
    vaultKeyRaw,
  }
  try {
    const salt = newSalt()
    const { authKey, kek } = await deriveFromPassword(password, salt, PBKDF2_ITERATIONS)
    const recoveryKey = newRecoveryKey()
    const { recoveryAuth, recoveryKek } = await deriveFromRecovery(recoveryKey)
    // Same private bytes, encrypted twice: once for daily use, once for recovery.
    const byKek = await encryptPrivate(kek, raw)
    const byRecovery = await encryptPrivate(recoveryKek, raw)
    const body: RegisterBody = {
      name,
      email,
      salt: b64uEncode(salt),
      iterations: PBKDF2_ITERATIONS,
      auth_key: b64uEncode(authKey),
      recovery_auth: b64uEncode(recoveryAuth),
      public_enc_key: b64uEncode(await exportPublic(encPair.publicKey)),
      public_sign_key: b64uEncode(await exportPublic(signPair.publicKey)),
      password_score: score,
      ...toKekBlobs(byKek),
      ...toRecoveryBlobs(byRecovery),
    }
    const formatted = formatRecoveryKey(recoveryKey)
    recoveryKey.fill(0)
    return { body, kek, formatted }
  } finally {
    wipe(raw)
  }
}

export default function Signup() {
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [recovery, setRecovery] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [otpUri, setOtpUri] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)
  const [emailTaken, setEmailTaken] = useState(false)
  const pending = useRef<{ body: RegisterBody; kek: CryptoKey } | null>(null)
  const done = useRef<{ user: User; vault: Vault } | null>(null)
  const strength = useStrength(password, [name, email])
  const vault = useVault()
  const navigate = useNavigate()
  const toast = useToast()

  // Leaving the page drops the pending KEK.
  useEffect(() => () => void (pending.current = null), [])

  async function submitAccount(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setStep(1)
    try {
      const built = await buildRegistration(name.trim(), email.trim(), password, strength.score)
      pending.current = { body: built.body, kek: built.kek }
      setPassword('')
      setConfirm('')
      setRecovery(built.formatted)
      setStep(2)
    } catch (err) {
      setError(errorText(err))
      setStep(0)
    }
  }

  async function submitRecovery() {
    if (!pending.current) return
    setBusy(true)
    setError(null)
    try {
      const res = await authApi.register(pending.current.body)
      netStep('Sent registration (server never sees the password, KEK or recovery key)', 'auth key, public keys, encrypted private keys, salt')
      setRecovery(null)
      setOtpUri(res.otpauth_uri)
      setStep(3)
    } catch (err) {
      setError(errorText(err))
      if (err instanceof ApiError && err.code === 'email_taken') setEmailTaken(true)
    } finally {
      setBusy(false)
    }
  }

  /** Email taken: go back to the form. The generated keys are discarded and made fresh on resubmit. */
  function backToAccount() {
    pending.current = null
    setRecovery(null)
    setSaved(false)
    setEmailTaken(false)
    setError(null)
    setStep(0)
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await authApi.registerVerify(code)
      netStep('Verified 2FA code; account activated')
      done.current = { user: res.user, vault: res.vault }
      setBackupCodes(res.backup_codes)
    } catch (err) {
      setError(`${errorText(err)} Check the time on your phone and enter the newest code.`)
    } finally {
      setBusy(false)
    }
  }

  async function finish() {
    if (!done.current || !pending.current) return
    setBusy(true)
    try {
      await vault.setUnlocked(done.current.user, done.current.vault, pending.current.kek, { freshSession: true })
      pending.current = null
      toast(`Welcome to Amanah, ${done.current.user.name}`, 'success')
      navigate('/app')
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  const canSubmit = name.trim() && email.includes('@') && passwordOk(password, confirm, strength.score) && agree

  return (
    <section className="mx-auto max-w-2xl px-6 py-12">
      <GlassCard className="space-y-6 p-8">
        <h1 className="text-2xl">Create your account</h1>
        <Stepper steps={STEPS} current={step} />
        <ErrorNote message={error} />
        {emailTaken && step === 2 && (
          <Button variant="outline" onClick={backToAccount}>
            Back
          </Button>
        )}

        {step === 0 && (
          <form onSubmit={submitAccount} className="space-y-4">
            <Input label="Full name" icon={UserIcon} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Email" icon={Mail} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <NewPasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} strength={strength} label="Password" />
            <label className="flex items-start gap-2 text-sm text-body">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />
              <span>
                I have read the{' '}
                <Link to="/privacy" target="_blank" className="text-primary hover:underline">
                  privacy policy
                </Link>
                .
              </span>
            </label>
            <Button type="submit" className="w-full" disabled={!canSubmit}>
              Continue
            </Button>
            <p className="text-center text-sm text-muted">
              Already have an account?{' '}
              <Link to="/login" className="text-primary hover:underline">
                Log in
              </Link>
            </p>
          </form>
        )}

        {step === 1 && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <h2 className="text-xl">Generating your keys</h2>
            <ul className="space-y-1 text-sm text-body">
              <li>Creating an RSA-OAEP 3072 key pair for receiving files</li>
              <li>Creating an ECDSA P-256 key pair for signatures</li>
              <li>Stretching your password with PBKDF2 (600,000 rounds)</li>
              <li>Encrypting your private keys with AES-256-GCM</li>
            </ul>
            <p className="text-xs text-muted">This all runs in your browser. Your password never leaves it.</p>
          </div>
        )}

        {step === 2 && recovery && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              <h2 className="text-xl">Save your recovery key</h2>
            </div>
            <p className="text-sm text-body">
              We can't reset your password for you; without this key, a lost password means lost files. Your private keys are also stored
              encrypted under this key, so it is the only way back in if you forget your password. It is shown once.
            </p>
            <RecoveryKeyView formatted={recovery} email={email} />
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I saved my recovery key
            </label>
            <Button className="w-full" disabled={!saved} loading={busy} onClick={submitRecovery}>
              Create account
            </Button>
          </div>
        )}

        {step === 3 && otpUri && !backupCodes && (
          <form onSubmit={submitCode} className="space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-primary" />
              <h2 className="text-xl">Set up two-factor login</h2>
            </div>
            <p className="text-sm text-body">Two-factor login is required. Your account is activated once you enter a valid code.</p>
            <TotpQr uri={otpUri} />
            <CodeField value={code} onChange={setCode} />
            <Button type="submit" className="w-full" disabled={code.length !== 6} loading={busy}>
              Verify and activate
            </Button>
          </form>
        )}

        {step === 3 && backupCodes && (
          <div className="space-y-4">
            <h2 className="text-xl">Your backup codes</h2>
            <BackupCodesView codes={backupCodes} />
            <Button className="w-full" loading={busy} onClick={finish}>
              Continue to Amanah
            </Button>
          </div>
        )}
      </GlassCard>
    </section>
  )
}

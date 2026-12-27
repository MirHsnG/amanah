import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { Input } from '../Input'
import { cn } from '../../lib/cn'
import { loadEstimator, passwordChecklist, type Strength } from '../../lib/password'

const LABELS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong']
const COLORS = ['bg-danger', 'bg-danger', 'bg-amber-500', 'bg-success', 'bg-success']

/** Live zxcvbn estimate; score is -1 until the estimator has loaded. */
export function useStrength(password: string, inputs: string[] = []): Strength & { loading: boolean } {
  const [result, setResult] = useState<Strength & { loading: boolean }>({ score: -1, warning: '', suggestions: [], loading: true })
  const key = inputs.join('\u0000')
  useEffect(() => {
    let alive = true
    loadEstimator().then((est) => {
      if (alive) setResult({ ...est(password, key ? key.split('\u0000') : []), loading: false })
    })
    return () => {
      alive = false
    }
  }, [password, key])
  return result
}

export function StrengthMeter({ password, strength }: { password: string; strength: Strength }) {
  if (!password) return null
  const s = Math.max(strength.score, 0)
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cn('h-1.5 flex-1 rounded-full', i < s || (i === 0 && s === 0) ? COLORS[s] : 'bg-slate-200')} />
        ))}
      </div>
      <p className="text-xs text-muted">
        Strength: <span className="font-medium text-ink">{strength.score < 0 ? 'checking…' : LABELS[s]}</span>
        {strength.warning ? ` · ${strength.warning}` : ''}
      </p>
    </div>
  )
}

export function Checklist({ password, confirm, score }: { password: string; confirm: string; score: number }) {
  return (
    <ul className="space-y-1 text-sm">
      {passwordChecklist(password, confirm, score).map((i) => (
        <li key={i.id} className={cn('flex items-center gap-2', i.ok ? 'text-success' : 'text-muted')}>
          {i.ok ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
          {i.label}
        </li>
      ))}
    </ul>
  )
}

/** New password + confirm, meter and checklist. Parent owns the values. */
export function NewPasswordFields(props: {
  password: string
  confirm: string
  onPassword: (v: string) => void
  onConfirm: (v: string) => void
  strength: Strength
  label?: string
}) {
  return (
    <div className="space-y-3">
      <Input
        label={props.label ?? 'New password'}
        type="password"
        autoComplete="new-password"
        value={props.password}
        onChange={(e) => props.onPassword(e.target.value)}
      />
      <StrengthMeter password={props.password} strength={props.strength} />
      <Input
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        value={props.confirm}
        onChange={(e) => props.onConfirm(e.target.value)}
      />
      <Checklist password={props.password} confirm={props.confirm} score={props.strength.score} />
    </div>
  )
}

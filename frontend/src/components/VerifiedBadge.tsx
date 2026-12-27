import { ShieldAlert, ShieldCheck, UserX } from 'lucide-react'
import { Pill } from './Pill'

export type VerifiedState = 'verified' | 'unverified' | 'anonymous'

export function VerifiedBadge({ state }: { state: VerifiedState }) {
  if (state === 'verified')
    return (
      <Pill tone="green">
        <ShieldCheck className="h-3.5 w-3.5" /> Verified sender
      </Pill>
    )
  if (state === 'unverified')
    return (
      <Pill tone="amber">
        <ShieldAlert className="h-3.5 w-3.5" /> Key not verified
      </Pill>
    )
  return (
    <Pill tone="gray">
      <UserX className="h-3.5 w-3.5" /> Anonymous
    </Pill>
  )
}

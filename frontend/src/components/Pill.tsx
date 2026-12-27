import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

export type PillTone = 'blue' | 'green' | 'amber' | 'red' | 'gray' | 'violet'

const tones: Record<PillTone, string> = {
  blue: 'bg-primary-50 text-primary-600',
  green: 'bg-green-50 text-success',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-danger',
  gray: 'bg-slate-100 text-body',
  violet: 'bg-violet-50 text-violet-700',
}

export function Pill({ tone = 'blue', children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone], className)}>
      {children}
    </span>
  )
}

export const Badge = Pill

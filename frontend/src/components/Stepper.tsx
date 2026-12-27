import { Check } from 'lucide-react'
import { cn } from '../lib/cn'

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2">
      {steps.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                done && 'bg-primary text-white',
                active && 'bg-primary-50 text-primary ring-2 ring-primary',
                !done && !active && 'bg-slate-100 text-muted',
              )}
            >
              {done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={cn('hidden text-xs sm:inline', active ? 'font-semibold text-ink' : 'text-muted')}>{label}</span>
            {i < steps.length - 1 && <span className={cn('h-px flex-1', done ? 'bg-primary' : 'bg-slate-200')} />}
          </li>
        )
      })}
    </ol>
  )
}

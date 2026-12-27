import { useId, type InputHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  icon?: LucideIcon
  /** Classes for the <input> itself (className styles the wrapper). */
  inputClassName?: string
}

export function Input({ label, error, icon: Icon, className, inputClassName, id, ...rest }: InputProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className={cn('space-y-1', className)}>
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-err` : undefined}
          className={cn('field', Icon && 'pl-9', error && 'border-danger focus:border-danger focus:ring-danger/20', inputClassName)}
          {...rest}
        />
      </div>
      {error && (
        <p id={`${inputId}-err`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

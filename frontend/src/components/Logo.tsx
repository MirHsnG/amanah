import { Link } from 'react-router-dom'
import { cn } from '../lib/cn'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8', className)} aria-hidden="true">
      <path d="M16 2 4 7v8c0 7.5 5.1 13.4 12 15 6.9-1.6 12-7.5 12-15V7L16 2z" fill="#2F6BFF" />
      <rect x="11" y="14" width="10" height="8" rx="2" fill="#fff" />
      <path d="M13 14v-2a3 3 0 0 1 6 0v2" stroke="#fff" strokeWidth="2" fill="none" />
    </svg>
  )
}

export function Logo({ to = '/', className }: { to?: string; className?: string }) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2', className)} aria-label="Amanah home">
      <LogoMark />
      <span className="text-lg font-bold tracking-tight text-ink">Amanah</span>
    </Link>
  )
}

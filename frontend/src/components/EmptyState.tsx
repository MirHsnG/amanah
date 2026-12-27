import type { ReactNode } from 'react'
import { Inbox, type LucideIcon } from 'lucide-react'

export interface EmptyStateProps {
  title: string
  description?: string
  icon?: LucideIcon
  action?: ReactNode
}

export function EmptyState({ title, description, icon: Icon = Inbox, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-50 text-primary">
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="text-base">{title}</h3>
      {description && <p className="max-w-sm text-sm text-body">{description}</p>}
      {action}
    </div>
  )
}

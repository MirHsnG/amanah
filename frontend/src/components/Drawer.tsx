import { useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '../lib/cn'
import { useDialog } from './useDialog'

export interface DrawerProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  className?: string
  /** Non-modal drawers (like Under the hood) leave the page usable. */
  modal?: boolean
}

export function Drawer({ open, onClose, title, children, className, modal = true }: DrawerProps) {
  const panelRef = useDialog(open && modal, onClose)
  const titleId = useId()
  if (!open) return null
  return (
    <div className={cn('fixed inset-y-0 right-0 z-40 flex', modal && 'left-0')}>
      {modal && <div className="flex-1 bg-ink/20" onClick={onClose} aria-hidden="true" />}
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal={modal}
        aria-labelledby={titleId}
        className={cn('flex h-full w-full max-w-md flex-col border-l border-white/60 bg-white/95 shadow-glass backdrop-blur-xl', className)}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 id={titleId} className="text-base">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-muted hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>
  )
}

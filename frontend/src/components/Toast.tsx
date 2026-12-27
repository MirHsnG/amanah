import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react'
import { cn } from '../lib/cn'

export type ToastKind = 'info' | 'success' | 'warning' | 'error'
interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

type ShowToast = (message: string, kind?: ToastKind) => void
const ToastContext = createContext<ShowToast | null>(null)

const icons = { info: Info, success: CheckCircle2, warning: TriangleAlert, error: XCircle }
const colors = { info: 'text-primary', success: 'text-success', warning: 'text-warning', error: 'text-danger' }

let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), [])

  const show = useCallback<ShowToast>(
    (message, kind = 'info') => {
      const id = nextId++
      setItems((all) => [...all, { id, kind, message }])
      window.setTimeout(() => dismiss(id), 4000)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2" aria-live="polite">
        {items.map((t) => {
          const Icon = icons[t.kind]
          return (
            <div key={t.id} role="status" className="glass flex items-start gap-3 p-3 text-sm text-ink">
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', colors[t.kind])} />
              <span className="flex-1">{t.message}</span>
              <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-muted hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ShowToast {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}

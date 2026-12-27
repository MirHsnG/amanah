import { useEffect, useState } from 'react'
import { Cpu, Trash2 } from 'lucide-react'
import { Drawer } from '../components/Drawer'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { hood, type HoodStep } from './logger'

function time(at: number) {
  return new Date(at).toLocaleTimeString(undefined, { hour12: false })
}

export function HoodDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [steps, setSteps] = useState<HoodStep[]>([])
  useEffect(() => hood.subscribe(setSteps), [])

  return (
    <Drawer open={open} onClose={onClose} title="Under the hood" modal={false}>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs text-muted">Every crypto step in this browser, live.</p>
        <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={() => hood.clear()}>
          Clear
        </Button>
      </div>
      {steps.length === 0 ? (
        <EmptyState icon={Cpu} title="No steps yet" description="Upload, share or download a file to watch the crypto happen." />
      ) : (
        <ol className="space-y-2 font-mono text-xs">
          {steps.map((s) => (
            <li key={s.id} className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="flex justify-between gap-2 text-muted">
                <span>{time(s.at)}</span>
                {s.ms !== undefined && <span>{s.ms.toFixed(1)} ms</span>}
              </div>
              <div className="text-ink">{s.label}</div>
              {s.details && <div className="break-all text-body">{s.details}</div>}
            </li>
          ))}
        </ol>
      )}
    </Drawer>
  )
}

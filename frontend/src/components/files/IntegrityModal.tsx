import { ShieldX } from 'lucide-react'
import { Button } from '../Button'
import { Modal } from '../Modal'

export interface IntegrityProblem {
  fileName: string
  reason: string
  message: string
  /** False when the failure is not evidence of tampering and was not reported. */
  reported?: boolean
}

/** Red modal for INV-06: a file that fails verification is never saved. */
export function IntegrityModal({ problem, onClose }: { problem: IntegrityProblem | null; onClose: () => void }) {
  return (
    <Modal open={problem !== null} onClose={onClose} title="File integrity check failed — download blocked" footer={<Button variant="danger" onClick={onClose}>Understood</Button>}>
      {problem && (
        <div className="flex gap-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <ShieldX className="h-8 w-8 shrink-0 text-danger" />
          <div className="space-y-2 text-sm">
            <p className="font-medium text-ink">{problem.fileName}</p>
            <p className="text-body">{problem.message}</p>
            <p className="text-xs text-muted">
              Reason code: <span className="font-mono">{problem.reason}</span>. Nothing was saved.{problem.reported === false ? '' : ' The event was reported to the owner and the audit log.'}
            </p>
          </div>
        </div>
      )}
    </Modal>
  )
}

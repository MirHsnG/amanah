import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../Button'
import { Modal } from '../Modal'

/** One-field text prompt (new folder, rename). */
export function PromptModal({
  open,
  title,
  label,
  initial = '',
  confirm,
  onSubmit,
  onClose,
}: {
  open: boolean
  title: string
  label: string
  initial?: string
  confirm: string
  onSubmit: (value: string) => Promise<void>
  onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setValue(initial)
  }, [open, initial])
  const clean = value.trim()
  const valid = clean.length > 0 && clean.length <= 255 && !/[/\\]/.test(clean)

  async function submit() {
    if (!valid) return
    setBusy(true)
    try {
      await onSubmit(clean)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!valid} loading={busy}>
            {confirm}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className="block text-sm text-body">
          {label}
          <input className="field mt-1" value={value} maxLength={255} onChange={(e) => setValue(e.target.value)} autoFocus />
        </label>
        <p className="mt-2 text-xs text-muted">Encrypted in your browser; the server only stores ciphertext.</p>
      </form>
    </Modal>
  )
}

export function ConfirmModal({
  open,
  title,
  children,
  confirm,
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  children: ReactNode
  confirm: string
  danger?: boolean
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      await onConfirm()
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => void go()} loading={busy}>
            {confirm}
          </Button>
        </>
      }
    >
      <div className="text-sm text-body">{children}</div>
    </Modal>
  )
}

/** Pick a destination folder; names are already decrypted by the caller. */
export function MoveModal({
  open,
  folders,
  exclude,
  onSubmit,
  onClose,
}: {
  open: boolean
  folders: { id: string; label: string }[]
  exclude?: string | null
  onSubmit: (folderId: string | null) => Promise<void>
  onClose: () => void
}) {
  const [target, setTarget] = useState<string>('root')
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      await onSubmit(target === 'root' ? null : target)
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Move to folder"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void go()} loading={busy}>
            Move
          </Button>
        </>
      }
    >
      <label className="block text-sm text-body">
        Destination
        <select className="field mt-1" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="root">My Files (top level)</option>
          {folders
            .filter((f) => f.id !== exclude)
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
        </select>
      </label>
    </Modal>
  )
}

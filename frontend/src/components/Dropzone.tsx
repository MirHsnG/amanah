import { useRef, useState, type DragEvent } from 'react'
import { CloudUpload } from 'lucide-react'
import { cn } from '../lib/cn'
import { Button } from './Button'

export interface DropzoneProps {
  onFiles: (files: File[]) => void
  multiple?: boolean
  accept?: string
  hint?: string
  className?: string
}

export function Dropzone({ onFiles, multiple = false, accept, hint, className }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setOver(false)
    const files = Array.from(e.dataTransfer.files)
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors',
        over ? 'border-primary bg-primary-50' : 'border-slate-300 bg-white/60',
        className,
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary">
        <CloudUpload className="h-6 w-6" />
      </div>
      <p className="text-sm font-medium text-ink">Choose a file or drag &amp; drop it here</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
        Browse File
      </Button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        multiple={multiple}
        accept={accept}
        data-testid="dropzone-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
      />
    </div>
  )
}

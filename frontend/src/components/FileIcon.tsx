import { File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, Folder, type LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'

const byExt: Record<string, LucideIcon> = {
  pdf: FileText, doc: FileText, docx: FileText, txt: FileText, md: FileText,
  xls: FileSpreadsheet, xlsx: FileSpreadsheet, csv: FileSpreadsheet,
  png: FileImage, jpg: FileImage, jpeg: FileImage, gif: FileImage, webp: FileImage, svg: FileImage,
  mp4: FileVideo, mov: FileVideo, webm: FileVideo,
  mp3: FileAudio, wav: FileAudio,
  zip: FileArchive, rar: FileArchive, '7z': FileArchive, gz: FileArchive,
  js: FileCode, ts: FileCode, py: FileCode, json: FileCode, html: FileCode,
}

const colorByIcon = new Map<LucideIcon, string>([
  [FileText, 'bg-red-50 text-red-500'],
  [FileSpreadsheet, 'bg-green-50 text-green-600'],
  [FileImage, 'bg-violet-50 text-violet-600'],
  [FileVideo, 'bg-pink-50 text-pink-600'],
  [FileAudio, 'bg-amber-50 text-amber-600'],
  [FileArchive, 'bg-yellow-50 text-yellow-700'],
  [FileCode, 'bg-sky-50 text-sky-600'],
  [Folder, 'bg-primary-50 text-primary'],
])

function pickIcon(name: string, mime?: string, folder?: boolean): LucideIcon {
  if (folder) return Folder
  if (mime) {
    if (mime.startsWith('image/')) return FileImage
    if (mime.startsWith('video/')) return FileVideo
    if (mime.startsWith('audio/')) return FileAudio
    if (mime === 'application/pdf' || mime.startsWith('text/')) return FileText
  }
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  return byExt[ext] ?? File
}

export function FileIcon({ name, mime, folder, className }: { name: string; mime?: string; folder?: boolean; className?: string }) {
  const Icon = pickIcon(name, mime, folder)
  return (
    <span className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', colorByIcon.get(Icon) ?? 'bg-slate-100 text-body', className)}>
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  )
}

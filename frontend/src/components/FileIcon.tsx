import { File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, Folder, type LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'

type Kind = 'pdf' | 'doc' | 'text' | 'sheet' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'folder' | 'other'

const KIND: Record<Kind, [LucideIcon, string]> = {
  pdf: [FileText, 'bg-red-50 text-red-500'],
  doc: [FileText, 'bg-blue-50 text-blue-600'],
  text: [FileText, 'bg-slate-100 text-slate-600'],
  sheet: [FileSpreadsheet, 'bg-green-50 text-green-600'],
  image: [FileImage, 'bg-violet-50 text-violet-600'],
  video: [FileVideo, 'bg-pink-50 text-pink-600'],
  audio: [FileAudio, 'bg-amber-50 text-amber-600'],
  archive: [FileArchive, 'bg-yellow-50 text-yellow-700'],
  code: [FileCode, 'bg-sky-50 text-sky-600'],
  folder: [Folder, 'bg-primary-50 text-primary'],
  other: [File, 'bg-slate-100 text-body'],
}

const byExt: Record<string, Kind> = {
  pdf: 'pdf', doc: 'doc', docx: 'doc', odt: 'doc', txt: 'text', md: 'text', log: 'text',
  xls: 'sheet', xlsx: 'sheet', csv: 'sheet', ods: 'sheet',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image',
  mp4: 'video', mov: 'video', webm: 'video',
  mp3: 'audio', wav: 'audio',
  zip: 'archive', rar: 'archive', '7z': 'archive', gz: 'archive',
  json: 'code', xml: 'code',
}

function pickKind(name: string, mime?: string, folder?: boolean): Kind {
  if (folder) return 'folder'
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  if (byExt[ext]) return byExt[ext]
  if (mime) {
    if (mime === 'application/pdf') return 'pdf'
    if (mime.startsWith('image/')) return 'image'
    if (mime.startsWith('video/')) return 'video'
    if (mime.startsWith('audio/')) return 'audio'
    if (mime.startsWith('text/')) return 'text'
  }
  return 'other'
}

export function FileIcon({ name, mime, folder, className }: { name: string; mime?: string; folder?: boolean; className?: string }) {
  const [Icon, color] = KIND[pickKind(name, mime, folder)]
  return (
    <span className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', color, className)}>
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  )
}

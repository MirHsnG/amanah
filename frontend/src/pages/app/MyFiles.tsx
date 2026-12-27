import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  Download,
  FolderPlus,
  FolderInput,
  Info,
  LayoutGrid,
  List,
  Lock,
  MoreVertical,
  Pencil,
  Share2,
  Tag,
  Trash2,
  History,
  Upload,
} from 'lucide-react'
import {
  Avatar,
  Button,
  ClassificationBadge,
  Drawer,
  EmptyState,
  FileIcon,
  GlassCard,
  Pill,
  Table,
  VerifiedBadge,
  useToast,
  type Column,
} from '../../components'
import { cn } from '../../lib/cn'
import { formatBytes, formatDate } from '../../lib/format'
import { mockFiles, type MockFile } from '../../mock/files'

type SortKey = 'name' | 'modified' | 'size'

const menuItems = [
  { label: 'Download', icon: Download },
  { label: 'Share', icon: Share2 },
  { label: 'Rename', icon: Pencil },
  { label: 'Move', icon: FolderInput },
  { label: 'Change classification', icon: Tag },
  { label: 'Details', icon: Info },
  { label: 'Versions', icon: History },
  { label: 'Delete', icon: Trash2 },
] as const

function RowMenu({ file, onDetails }: { file: MockFile; onDetails: (f: MockFile) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const toast = useToast()

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="relative" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={`Actions for ${file.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg p-1.5 text-muted hover:bg-slate-100 hover:text-ink"
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {open && (
        <ul role="menu" className="glass absolute right-0 top-8 z-20 w-52 p-1">
          {menuItems.map((m) => (
            <li key={m.label}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  if (m.label === 'Details') onDetails(file)
                  else toast(`${m.label} arrives in a later build`)
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-primary-50',
                  m.label === 'Delete' ? 'text-danger' : 'text-ink',
                )}
              >
                <m.icon className="h-4 w-4" />
                {m.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SharedAvatars({ users }: { users: string[] }) {
  if (!users.length) return <span className="text-xs text-muted">Only you</span>
  return (
    <div className="flex -space-x-2">
      {users.map((u) => (
        <Avatar key={u} name={u} />
      ))}
    </div>
  )
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2.5 text-sm last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-ink">{children}</dd>
    </div>
  )
}

function DetailsDrawer({ file, onClose }: { file: MockFile | null; onClose: () => void }) {
  return (
    <Drawer open={file !== null} onClose={onClose} title="File details">
      {file && (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <FileIcon name={file.name} mime={file.mime} folder={file.folder} className="h-12 w-12" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{file.name}</p>
              <ClassificationBadge level={file.classification} />
            </div>
          </div>
          <dl>
            <DetailRow label="Owner">{file.owner}</DetailRow>
            <DetailRow label="Size">{file.folder ? '-' : formatBytes(file.size)}</DetailRow>
            <DetailRow label="Created">{formatDate(file.created)}</DetailRow>
            <DetailRow label="Modified">{formatDate(file.modified)}</DetailRow>
            <DetailRow label="SHA-256">
              <span className="break-all font-mono text-xs">{file.sha256}</span>
            </DetailRow>
            <DetailRow label="Signature">
              <VerifiedBadge state={file.signature} />
            </DetailRow>
          </dl>
          <div>
            <h3 className="mb-2 text-sm">Who has access</h3>
            <ul className="space-y-2">
              {file.access.map((a) => (
                <li key={a.user} className="flex items-center gap-3 text-sm">
                  <Avatar name={a.user} />
                  <span className="flex-1 truncate text-ink">{a.user}</span>
                  <Pill tone={a.role === 'owner' ? 'violet' : 'gray'}>{a.role}</Pill>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Drawer>
  )
}

export default function MyFiles() {
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [sort, setSort] = useState<SortKey>('modified')
  const [selected, setSelected] = useState<MockFile | null>(null)
  const toast = useToast()

  const files = useMemo(() => {
    const copy = [...mockFiles]
    copy.sort((a, b) => {
      if (a.folder !== b.folder) return a.folder ? -1 : 1
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'size') return b.size - a.size
      return b.modified.localeCompare(a.modified)
    })
    return copy
  }, [sort])

  const columns: Column<MockFile>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (f) => (
        <div className="flex items-center gap-3">
          <FileIcon name={f.name} mime={f.mime} folder={f.folder} />
          <span className="font-medium text-ink">{f.name}</span>
          <Lock className="h-3.5 w-3.5 text-muted" aria-label="Encrypted" />
        </div>
      ),
    },
    { key: 'size', header: 'Size', render: (f) => (f.folder ? '-' : formatBytes(f.size)) },
    { key: 'modified', header: 'Modified', render: (f) => formatDate(f.modified) },
    { key: 'class', header: 'Classification', render: (f) => <ClassificationBadge level={f.classification} /> },
    { key: 'shared', header: 'Shared with', render: (f) => <SharedAvatars users={f.sharedWith} /> },
    { key: 'menu', header: '', className: 'w-10', render: (f) => <RowMenu file={f} onDetails={setSelected} /> },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1 text-sm text-muted">
            <span>My Files</span>
            <ChevronRight className="h-4 w-4" />
            <span className="text-ink">All files</span>
          </nav>
          <h1 className="text-2xl">My Files</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="sort">
            Sort by
          </label>
          <select id="sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="field w-auto">
            <option value="modified">Last modified</option>
            <option value="name">Name</option>
            <option value="size">Size</option>
          </select>
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5">
            {(
              [
                ['list', List],
                ['grid', LayoutGrid],
              ] as const
            ).map(([v, Icon]) => (
              <button
                key={v}
                type="button"
                aria-label={`${v} view`}
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn('rounded-lg p-1.5', view === v ? 'bg-primary text-white' : 'text-muted hover:text-ink')}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
          <Button variant="outline" icon={<FolderPlus className="h-4 w-4" />} onClick={() => toast('Folders arrive in P4')}>
            New folder
          </Button>
          <Button icon={<Upload className="h-4 w-4" />} onClick={() => toast('Upload arrives in P4')}>
            Upload
          </Button>
        </div>
      </div>

      <GlassCard className="p-2">
        {files.length === 0 ? (
          <EmptyState title="No files yet" description="Upload a file: it is encrypted in your browser before it leaves." />
        ) : view === 'list' ? (
          <Table columns={columns} rows={files} rowKey={(f) => f.id} onRowClick={setSelected} />
        ) : (
          <div className="grid gap-3 p-2 sm:grid-cols-2 xl:grid-cols-3">
            {files.map((f) => (
              <div
                key={f.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelected(f)}
                onKeyDown={(e) => e.key === 'Enter' && setSelected(f)}
                className="rounded-2xl border border-slate-100 bg-white p-4 transition-shadow hover:shadow-glass"
              >
                <div className="mb-3 flex items-start justify-between">
                  <FileIcon name={f.name} mime={f.mime} folder={f.folder} className="h-11 w-11" />
                  <RowMenu file={f} onDetails={setSelected} />
                </div>
                <p className="flex items-center gap-1.5 truncate font-medium text-ink">
                  <span className="truncate">{f.name}</span>
                  <Lock className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Encrypted" />
                </p>
                <p className="mb-3 text-xs text-muted">
                  {f.folder ? 'Folder' : formatBytes(f.size)} · {formatDate(f.modified)}
                </p>
                <div className="flex items-center justify-between">
                  <ClassificationBadge level={f.classification} />
                  <SharedAvatars users={f.sharedWith} />
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
      <DetailsDrawer file={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

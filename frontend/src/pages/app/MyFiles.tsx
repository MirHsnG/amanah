import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChevronRight,
  Download,
  FolderInput,
  FolderPlus,
  History,
  Info,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  RotateCcw,
  Share2,
  Tag,
  Trash2,
  Users2,
} from 'lucide-react'
import {
  Button,
  ClassificationBadge,
  Dropzone,
  EmptyState,
  FileIcon,
  GlassCard,
  Spinner,
  Table,
  useToast,
  type Column,
} from '../../components'
import { RowMenu, type MenuItem } from '../../components/files/RowMenu'
import { ConfirmModal, MoveModal, PromptModal } from '../../components/files/Dialogs'
import { DetailsDrawer } from '../../components/files/DetailsDrawer'
import { ShareModal } from '../../components/sharing/ShareModal'
import { ClassificationModal } from '../../components/restricted/ClassificationModal'
import { RotateModal } from '../../components/restricted/RotateModal'
import * as api from '../../api/files'
import type { FileRow, Folder } from '../../api/files'
import { ApiError, errorText, netStep } from '../../api/client'
import { encryptFolderName, newUuid } from '../../crypto'
import { useVault } from '../../vault/useVault'
import { useFilesUi } from '../../files/context'
import { metaName, useDecryptedMetas, useFolderNames, type MetaEntry } from '../../files/names'
import { renameFile as renameEncrypted } from '../../files/rename'
import { renameDeps } from '../../files/deps'
import { cn } from '../../lib/cn'
import { formatBytes, formatDate } from '../../lib/format'

type SortKey = 'name' | 'modified' | 'size'
type View = 'files' | 'trash'

type Item =
  | { kind: 'folder'; id: string; name: string; folder: Folder }
  | { kind: 'file'; id: string; name: string; meta: MetaEntry | undefined; row: FileRow }

type Dialog =
  | { kind: 'newFolder' }
  | { kind: 'renameFolder'; folder: Folder; name: string }
  | { kind: 'deleteFolder'; folder: Folder; name: string }
  | { kind: 'rename'; row: FileRow; name: string }
  | { kind: 'move'; row: FileRow }
  | { kind: 'trash'; row: FileRow; name: string }
  | { kind: 'purge'; row: FileRow; name: string }
  | null

const sizeOf = (it: Item) => (it.kind === 'file' ? (it.meta && !('error' in it.meta) ? it.meta.size : it.row.current_version.blob_size) : -1)
const modifiedOf = (it: Item) => (it.kind === 'file' ? it.row.updated_at : it.folder.created_at)

export default function MyFiles() {
  const { keys, user } = useVault()
  const ui = useFilesUi()
  const toast = useToast()
  const qc = useQueryClient()
  const [view, setView] = useState<View>('files')
  const [layout, setLayout] = useState<'list' | 'grid'>('list')
  const [sort, setSort] = useState<SortKey>('modified')
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [sharing, setSharing] = useState<{ row: FileRow; name: string } | null>(null)
  const [classifying, setClassifying] = useState<{ row: FileRow; name: string } | null>(null)
  const [rotating, setRotating] = useState<{ row: FileRow; name: string } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const folderId = ui.currentFolder
  const query = ui.query.trim().toLowerCase()

  const filesQ = useQuery({ queryKey: ['files', view === 'trash' ? 'trash' : 'mine'], queryFn: () => api.listFiles(view === 'trash' ? 'trash' : 'mine') })
  const foldersQ = useQuery({ queryKey: ['folders'], queryFn: api.listFolders })
  const folderNames = useFolderNames(foldersQ.data, keys)
  const rows = useMemo(() => filesQ.data ?? [], [filesQ.data])
  const targets = useMemo(() => rows.map((r) => ({ fileId: r.id, wrappedKey: r.my_wrapped_key, version: r.current_version })), [rows])
  const metaOf = useDecryptedMetas(targets, keys)

  // Leave the folder if it disappeared (deleted elsewhere).
  useEffect(() => {
    if (folderId && foldersQ.data && !foldersQ.data.some((f) => f.id === folderId)) ui.setCurrentFolder(null)
  }, [folderId, foldersQ.data, ui])

  const folders = useMemo(() => foldersQ.data ?? [], [foldersQ.data])
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])

  function pathOf(id: string | null): Folder[] {
    const out: Folder[] = []
    let cur = id ? byId.get(id) : undefined
    while (cur && out.length < 32) {
      out.unshift(cur)
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined
    }
    return out
  }
  const crumbs = pathOf(folderId)
  const folderLabel = (id: string) => pathOf(id).map((f) => folderNames.get(f.id) ?? '…').join(' / ')

  // Recomputed each render: metaOf reads the in-memory name cache, which updates without new rows.
  const items: Item[] = (() => {
    const fileItems: Item[] = rows
      .filter((r) => view === 'trash' || query || r.folder_id === folderId)
      .map((r) => {
        const meta = metaOf(r.current_version)
        return { kind: 'file', id: r.id, name: metaName(meta), meta, row: r }
      })
    const folderItems: Item[] =
      view === 'trash'
        ? []
        : folders
            .filter((f) => (query ? true : f.parent_id === folderId))
            .map((f) => ({ kind: 'folder', id: f.id, name: folderNames.get(f.id) ?? 'Decrypting…', folder: f }))
    let all = [...folderItems, ...fileItems]
    // Search runs here, over names decrypted in this browser: the server cannot search.
    if (query) all = all.filter((it) => it.name.toLowerCase().includes(query))
    all.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'size') return sizeOf(b) - sizeOf(a)
      return modifiedOf(b).localeCompare(modifiedOf(a))
    })
    return all
  })()

  function refresh() {
    void qc.invalidateQueries({ queryKey: ['files'] })
    void qc.invalidateQueries({ queryKey: ['folders'] })
    void qc.invalidateQueries({ queryKey: ['usage'] })
    void qc.invalidateQueries({ queryKey: ['file'] })
  }

  async function guarded(fn: () => Promise<void>, ok?: string) {
    try {
      await fn()
      if (ok) toast(ok, 'success')
      refresh()
    } catch (err) {
      toast(errorText(err), 'error')
      throw err
    }
  }

  async function createFolder(name: string) {
    if (!keys) return
    await guarded(async () => {
      const id = newUuid()
      const name_ct = await encryptFolderName(keys.vaultKey, id, name)
      await api.createFolder({ id, parent_id: folderId, name_ct })
      netStep('Created folder', 'only the encrypted name was sent')
    }, 'Folder created')
  }

  async function renameFolder(folder: Folder, name: string) {
    if (!keys) return
    await guarded(async () => {
      await api.updateFolder(folder.id, { name_ct: await encryptFolderName(keys.vaultKey, folder.id, name) })
    }, 'Folder renamed')
  }

  async function renameFile(row: FileRow, name: string) {
    if (!keys || !user) return
    await guarded(async () => {
      try {
        await renameEncrypted(row.id, name, keys, user.id, renameDeps(user.id))
      } catch (err) {
        // 409 stale_epoch: the key was rotated meanwhile; reload the lists.
        if (err instanceof ApiError && err.code === 'stale_epoch') void qc.invalidateQueries({ queryKey: ['files'] })
        throw err
      }
      netStep('Renamed file', 'new name encrypted and re-signed in the browser')
    }, 'Renamed')
  }

  function fileMenu(it: Extract<Item, { kind: 'file' }>): MenuItem[] {
    const row = it.row
    if (view === 'trash')
      return [
        { label: 'Restore', icon: RotateCcw, onSelect: () => void guarded(() => api.restoreFile(row.id), 'Restored').catch(() => undefined) },
        { label: 'Delete permanently', icon: Trash2, danger: true, onSelect: () => setDialog({ kind: 'purge', row, name: it.name }) },
      ]
    return [
      { label: 'Download', icon: Download, onSelect: () => void ui.download(row) },
      ...(row.classification === 'restricted'
        ? []
        : [{ label: 'Share', icon: Share2, onSelect: () => setSharing({ row, name: it.name }) }]),
      ...(row.my_role === 'owner'
        ? [{ label: 'Change classification', icon: Tag, onSelect: () => setClassifying({ row, name: it.name }) }]
        : []),
      { label: 'Rename', icon: Pencil, onSelect: () => setDialog({ kind: 'rename', row, name: it.name }) },
      { label: 'Move', icon: FolderInput, onSelect: () => setDialog({ kind: 'move', row }) },
      { label: 'Details', icon: Info, onSelect: () => setDetailsId(row.id) },
      { label: 'Versions', icon: History, onSelect: () => setDetailsId(row.id) },
      { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDialog({ kind: 'trash', row, name: it.name }) },
    ]
  }

  function folderMenu(it: Extract<Item, { kind: 'folder' }>): MenuItem[] {
    return [
      { label: 'Rename', icon: Pencil, onSelect: () => setDialog({ kind: 'renameFolder', folder: it.folder, name: it.name }) },
      { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDialog({ kind: 'deleteFolder', folder: it.folder, name: it.name }) },
    ]
  }

  function open(it: Item) {
    if (it.kind === 'folder') {
      ui.setCurrentFolder(it.id)
      ui.setQuery('')
    } else setDetailsId(it.id)
  }

  function iconFor(it: Item, className?: string) {
    if (it.kind === 'folder') return <FileIcon name={it.name} folder className={className} />
    const m = it.meta && !('error' in it.meta) ? it.meta : undefined
    return <FileIcon name={m?.name ?? ''} mime={m?.type} className={className} />
  }

  function shareMark(it: Item) {
    if (it.kind === 'folder') return null
    const n = it.row.share_count + it.row.link_count
    return n > 0 ? (
      <span className="inline-flex items-center gap-1 text-xs text-muted">
        <Users2 className="h-3.5 w-3.5" /> {n}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted">
        <Lock className="h-3.5 w-3.5" /> Only you
      </span>
    )
  }

  const columns: Column<Item>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (it) => (
        <div className="flex min-w-0 items-center gap-3">
          {iconFor(it)}
          <span className="truncate font-medium text-ink">{it.name}</span>
          {it.kind === 'file' && <Lock className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Encrypted" />}
        </div>
      ),
    },
    { key: 'size', header: 'Size', render: (it) => <span className="whitespace-nowrap">{it.kind === 'folder' ? '–' : formatBytes(sizeOf(it))}</span> },
    {
      key: 'modified',
      header: view === 'trash' ? 'Deleted' : 'Modified',
      render: (it) => <span className="whitespace-nowrap">{formatDate(it.kind === 'file' && it.row.deleted_at ? it.row.deleted_at : modifiedOf(it))}</span>,
    },
    { key: 'class', header: 'Classification', render: (it) => (it.kind === 'file' ? <ClassificationBadge level={it.row.classification} /> : null) },
    { key: 'shared', header: 'Sharing', render: shareMark },
    {
      key: 'menu',
      header: '',
      className: 'w-10',
      render: (it) => <RowMenu label={it.name} items={it.kind === 'file' ? fileMenu(it) : folderMenu(it)} />,
    },
  ]

  function onPageDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOver(false)
    const files = Array.from(e.dataTransfer.files)
    if (files.length && view === 'files') ui.openUpload({ kind: 'new', folderId, files })
  }

  const loading = filesQ.isLoading || foldersQ.isLoading
  const d = dialog

  return (
    <div
      className={cn('space-y-5 rounded-2xl', dragOver && 'outline-dashed outline-2 outline-primary')}
      onDragOver={(e) => {
        if (view !== 'files' || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false)
      }}
      onDrop={onPageDrop}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {(view === 'trash' || crumbs.length > 0) && (
          <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-sm text-muted">
            <button type="button" className="hover:text-ink" onClick={() => ui.setCurrentFolder(null)}>
              My Files
            </button>
            {view === 'files' &&
              crumbs.map((f) => (
                <span key={f.id} className="flex items-center gap-1">
                  <ChevronRight className="h-4 w-4" />
                  <button type="button" className={f.id === folderId ? 'text-ink' : 'hover:text-ink'} onClick={() => ui.setCurrentFolder(f.id)}>
                    {folderNames.get(f.id) ?? '…'}
                  </button>
                </span>
              ))}
            {view === 'trash' && (
              <>
                <ChevronRight className="h-4 w-4" />
                <span className="text-ink">Trash</span>
              </>
            )}
          </nav>
          )}
          <h1 className="text-2xl">{view === 'trash' ? 'Trash' : crumbs.length ? folderNames.get(crumbs[crumbs.length - 1].id) ?? 'Folder' : 'My Files'}</h1>
          {query && <p className="text-sm text-muted">Results for “{ui.query}” across all folders</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5">
            {(['files', 'trash'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn('rounded-lg px-3 py-1 text-sm', view === v ? 'bg-primary text-white' : 'text-muted hover:text-ink')}
              >
                {v === 'files' ? 'Files' : 'Trash'}
              </button>
            ))}
          </div>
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
                aria-pressed={layout === v}
                onClick={() => setLayout(v)}
                className={cn('rounded-lg p-1.5', layout === v ? 'bg-primary text-white' : 'text-muted hover:text-ink')}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
          {view === 'files' && (
            <>
              <Button variant="outline" icon={<FolderPlus className="h-4 w-4" />} onClick={() => setDialog({ kind: 'newFolder' })}>
                New folder
              </Button>
            </>
          )}
        </div>
      </div>

      <GlassCard className="p-2">
        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : filesQ.isError ? (
          <EmptyState title="Could not load files" description={errorText(filesQ.error)} />
        ) : items.length === 0 ? (
          view === 'trash' ? (
            <EmptyState icon={Trash2} title="Trash is empty" description="Deleted files stay here until you restore or destroy them." />
          ) : query ? (
            <EmptyState title="No matches" description="Search runs over names decrypted in your browser." />
          ) : (
            <div className="p-4">
              <Dropzone
                multiple
                onFiles={(files) => ui.openUpload({ kind: 'new', folderId, files })}
                hint="No files here yet. Drop files to encrypt them in your browser and upload."
              />
            </div>
          )
        ) : layout === 'list' ? (
          <Table columns={columns} rows={items} rowKey={(it) => `${it.kind}:${it.id}`} onRowClick={open} />
        ) : (
          <div className="grid gap-3 p-2 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((it) => (
              <div
                key={`${it.kind}:${it.id}`}
                role="button"
                tabIndex={0}
                onClick={() => open(it)}
                onKeyDown={(e) => e.key === 'Enter' && open(it)}
                className="rounded-2xl border border-slate-100 bg-white p-4 transition-shadow hover:shadow-glass"
              >
                <div className="mb-3 flex items-start justify-between">
                  {iconFor(it, 'h-11 w-11')}
                  <RowMenu label={it.name} items={it.kind === 'file' ? fileMenu(it) : folderMenu(it)} />
                </div>
                <p className="truncate font-medium text-ink">{it.name}</p>
                <p className="mb-3 text-xs text-muted">
                  {it.kind === 'folder' ? 'Folder' : formatBytes(sizeOf(it))} · {formatDate(modifiedOf(it))}
                </p>
                <div className="flex items-center justify-between">
                  {it.kind === 'file' ? <ClassificationBadge level={it.row.classification} /> : <span />}
                  {shareMark(it)}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      <DetailsDrawer fileId={detailsId} onClose={() => setDetailsId(null)} />
      <ShareModal
        row={sharing?.row ?? null}
        name={sharing?.name ?? ''}
        onClose={() => setSharing(null)}
        onRotateSuggested={() => {
          if (sharing) setRotating(sharing)
          setSharing(null)
        }}
      />
      <ClassificationModal row={classifying?.row ?? null} name={classifying?.name ?? ''} onClose={() => setClassifying(null)} />
      <RotateModal file={rotating?.row ?? null} name={rotating?.name ?? ''} onClose={() => setRotating(null)} />

      <PromptModal
        open={d?.kind === 'newFolder'}
        title="New folder"
        label="Folder name"
        confirm="Create"
        onSubmit={createFolder}
        onClose={() => setDialog(null)}
      />
      <PromptModal
        open={d?.kind === 'renameFolder'}
        title="Rename folder"
        label="Folder name"
        initial={d?.kind === 'renameFolder' ? d.name : ''}
        confirm="Rename"
        onSubmit={(n) => (d?.kind === 'renameFolder' ? renameFolder(d.folder, n) : Promise.resolve())}
        onClose={() => setDialog(null)}
      />
      <PromptModal
        open={d?.kind === 'rename'}
        title="Rename file"
        label="File name"
        initial={d?.kind === 'rename' ? d.name : ''}
        confirm="Rename"
        onSubmit={(n) => (d?.kind === 'rename' ? renameFile(d.row, n) : Promise.resolve())}
        onClose={() => setDialog(null)}
      />
      <MoveModal
        open={d?.kind === 'move'}
        folders={folders.map((f) => ({ id: f.id, label: folderLabel(f.id) }))}
        exclude={d?.kind === 'move' ? d.row.folder_id : null}
        onSubmit={(target) => (d?.kind === 'move' ? guarded(() => api.moveFile(d.row.id, target).then(() => undefined), 'Moved') : Promise.resolve())}
        onClose={() => setDialog(null)}
      />
      <ConfirmModal
        open={d?.kind === 'trash'}
        title="Move to trash?"
        confirm="Move to trash"
        danger
        onConfirm={() => (d?.kind === 'trash' ? guarded(() => api.trashFile(d.row.id), 'Moved to trash') : Promise.resolve())}
        onClose={() => setDialog(null)}
      >
        <p>
          <span className="font-medium text-ink">{d?.kind === 'trash' ? d.name : ''}</span> moves to Trash. Shares and links stop working until you restore it.
        </p>
      </ConfirmModal>
      <ConfirmModal
        open={d?.kind === 'purge'}
        title="Delete permanently?"
        confirm="Delete permanently"
        danger
        onConfirm={() => (d?.kind === 'purge' ? guarded(() => api.deletePermanent(d.row.id), 'File destroyed') : Promise.resolve())}
        onClose={() => setDialog(null)}
      >
        <p>
          This destroys every wrapped key and the ciphertext of <span className="font-medium text-ink">{d?.kind === 'purge' ? d.name : ''}</span>; it cannot be undone.
        </p>
      </ConfirmModal>
      <ConfirmModal
        open={d?.kind === 'deleteFolder'}
        title="Delete folder?"
        confirm="Delete folder"
        danger
        onConfirm={() => (d?.kind === 'deleteFolder' ? guarded(() => api.deleteFolder(d.folder.id), 'Folder deleted') : Promise.resolve())}
        onClose={() => setDialog(null)}
      >
        <p>
          Delete <span className="font-medium text-ink">{d?.kind === 'deleteFolder' ? d.name : ''}</span>? Only empty folders can be deleted.
        </p>
      </ConfirmModal>
    </div>
  )
}

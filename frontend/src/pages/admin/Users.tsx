import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderLock, LogOut, Lock, Trash2, Unlock } from 'lucide-react'
import { deleteUser, listUsers, signOutUser, updateUser, userFiles, type AdminUser } from '../../api/admin'
import { errorText } from '../../api/client'
import { Button, Drawer, GlassCard, Input, Modal, Pill, Spinner, Table, useToast, type Column } from '../../components'
import { formatBytes, formatDate } from '../../lib/format'
import { useVault } from '../../vault/useVault'

function FilesDrawer({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const files = useQuery({ queryKey: ['admin', 'user-files', user?.id], queryFn: () => userFiles(user!.id), enabled: !!user })
  return (
    <Drawer open={!!user} onClose={onClose} title={user ? `Files of ${user.name}` : 'Files'}>
      <p className="mb-3 text-sm text-muted">Admins see metadata only. File names and content are encrypted with keys the admin never holds (INV-10).</p>
      {files.isLoading && <Spinner />}
      {files.error && <p className="text-sm text-danger">{errorText(files.error)}</p>}
      <ul className="space-y-2">
        {(files.data ?? []).map((f) => (
          <li key={f.id} className="rounded-xl border border-slate-200 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium text-ink">
              <FolderLock className="h-4 w-4 text-primary" /> {f.name}
              {f.deleted && <Pill tone="gray">in trash</Pill>}
            </p>
            <p className="text-xs text-muted">
              {f.classification} · {formatBytes(f.size)} · {formatDate(f.created_at)}
            </p>
            <p className="mt-1 text-xs italic text-body">{f.content}</p>
          </li>
        ))}
        {files.data?.length === 0 && <li className="text-sm text-muted">No files.</li>}
      </ul>
    </Drawer>
  )
}

function DeleteModal({ user, onClose, onDone }: { user: AdminUser | null; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const close = () => {
    setTyped('')
    onClose()
  }
  const confirm = async () => {
    if (!user) return
    setBusy(true)
    try {
      await deleteUser(user.id)
      toast(`Deleted ${user.email}`, 'success')
      onDone()
      close()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!user}
      onClose={close}
      title="Delete account"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} disabled={typed !== user?.email} onClick={confirm}>
            Delete forever
          </Button>
        </>
      }
    >
      <p className="text-sm text-body">
        This crypto-shreds the account: its wrapped keys, vault and every share to it are destroyed. Without those keys the
        remaining ciphertext can never be decrypted by anyone, including the server. This cannot be undone.
      </p>
      <Input className="mt-4" label={`Type ${user?.email ?? ''} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} />
    </Modal>
  )
}

export default function Users() {
  const qc = useQueryClient()
  const toast = useToast()
  const me = useVault().user
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: listUsers })
  const [filesOf, setFilesOf] = useState<AdminUser | null>(null)
  const [deleting, setDeleting] = useState<AdminUser | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'users'] })

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast(ok, 'success')
      await refresh()
    } catch (err) {
      toast(errorText(err), 'error')
    }
  }

  const columns: Column<AdminUser>[] = [
    { key: 'name', header: 'Name', render: (u) => <span className="font-medium text-ink">{u.name}</span> },
    { key: 'email', header: 'Email', render: (u) => u.email },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <select
          aria-label={`Role of ${u.email}`}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm"
          value={u.role}
          disabled={u.id === me?.id}
          onChange={(e) => act(() => updateUser(u.id, { role: e.target.value as AdminUser['role'] }), 'Role updated')}
        >
          <option value="user">user</option>
          <option value="admin">admin</option>
        </select>
      ),
    },
    { key: '2fa', header: '2FA', render: (u) => <Pill tone={u.totp_enabled ? 'green' : 'amber'}>{u.totp_enabled ? 'on' : 'pending'}</Pill> },
    { key: 'status', header: 'Status', render: (u) => <Pill tone="gray">{u.status}</Pill> },
    { key: 'locked', header: 'Locked', render: (u) => (u.locked ? <Pill tone="red">locked</Pill> : <span className="text-muted">no</span>) },
    { key: 'last', header: 'Last login', render: (u) => (u.last_login_at ? formatDate(u.last_login_at) : 'never') },
    { key: 'files', header: 'Files', render: (u) => `${u.file_count} · ${formatBytes(u.storage_bytes)}` },
    {
      key: 'actions',
      header: 'Actions',
      render: (u) => {
        const self = u.id === me?.id
        return (
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              title={u.locked ? 'Unlock' : 'Lock'}
              disabled={self}
              icon={u.locked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              onClick={() => act(() => updateUser(u.id, { locked: !u.locked }), u.locked ? 'Account unlocked' : 'Account locked')}
            />
            <Button
              size="sm"
              variant="ghost"
              title="Force sign-out"
              icon={<LogOut className="h-4 w-4" />}
              onClick={() => act(() => signOutUser(u.id), 'All sessions signed out')}
            />
            <Button size="sm" variant="ghost" title="View files" icon={<FolderLock className="h-4 w-4" />} onClick={() => setFilesOf(u)} />
            <Button
              size="sm"
              variant="ghost"
              title="Delete"
              disabled={self}
              icon={<Trash2 className="h-4 w-4 text-danger" />}
              onClick={() => setDeleting(u)}
            />
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Users</h1>
      <GlassCard className="p-2">
        {users.isLoading && <Spinner />}
        {users.error && <p className="p-4 text-sm text-danger">{errorText(users.error)}</p>}
        {users.data && <Table columns={columns} rows={users.data} rowKey={(u) => u.id} />}
      </GlassCard>
      <FilesDrawer user={filesOf} onClose={() => setFilesOf(null)} />
      <DeleteModal user={deleting} onClose={() => setDeleting(null)} onDone={refresh} />
    </div>
  )
}

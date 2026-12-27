import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ackAlert, listAlerts } from '../api/account'
import { getUsage } from '../api/files'
import { listApprovals } from '../api/restricted'
import { FilesUiProvider } from '../files/FilesUiProvider'
import { useFilesUi } from '../files/context'
import { useVault } from '../vault/useVault'
import { formatDate } from '../lib/format'
import {
  Activity,
  Bell,
  CheckSquare,
  ChevronDown,
  Cpu,
  FileSearch,
  Folder,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  Swords,
  Upload,
  User,
  Users,
  UserRound,
  Users2,
  type LucideIcon,
  Menu,
  X,
} from 'lucide-react'
import { Logo } from '../components/Logo'
import { Button } from '../components/Button'
import { Toggle } from '../components/Toggle'
import { Avatar } from '../components/Avatar'
import { useToast } from '../components/Toast'
import { cn } from '../lib/cn'
import { formatBytes } from '../lib/format'
import { HoodDrawer } from '../hood/HoodDrawer'
import { loadHoodPref, saveHoodPref } from '../hood/logger'
import { Background } from './Background'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  badge?: number
}

const mainNav: NavItem[] = [
  { to: '/app', label: 'My Files', icon: Folder },
  { to: '/app/shared', label: 'Shared with me', icon: Users2 },
  { to: '/app/links', label: 'Share links', icon: Link2 },
  { to: '/app/approvals', label: 'Approvals', icon: CheckSquare },
  { to: '/app/activity', label: 'Activity', icon: Activity },
]

const accountNav: NavItem[] = [
  { to: '/app/security', label: 'Security Center', icon: ShieldCheck },
  { to: '/app/privacy', label: 'Privacy & Data', icon: UserRound },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

const adminNav: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/audit', label: 'Audit Log', icon: FileSearch },
  { to: '/admin/attack-lab', label: 'Attack Lab', icon: Swords },
]

/** Requests waiting for my vote; refreshed on focus and every minute. */
function useWaitingApprovals(): number {
  const q = useQuery({
    queryKey: ['approvals', 'waiting'],
    queryFn: () => listApprovals('waiting'),
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  })
  return (q.data ?? []).filter((r) => r.status === 'pending' && !r.my_vote).length
}

function NavGroup({ items }: { items: NavItem[] }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.to === '/app' || item.to === '/admin'}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-primary text-white shadow-sm' : 'text-body hover:bg-white hover:text-ink',
              )
            }
          >
            <item.icon className="h-4 w-4" />
            <span className="flex-1">{item.label}</span>
            {item.badge ? (
              <span className="rounded-full bg-danger px-1.5 text-[10px] font-semibold text-white">{item.badge}</span>
            ) : null}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

function AvatarMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const toast = useToast()
  const vault = useVault()
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const items = [
    { label: 'Profile', icon: User, action: () => navigate('/app/settings') },
    { label: 'Lock now', icon: Lock, action: () => vault.lock() },
    {
      label: 'Log out',
      icon: LogOut,
      action: () =>
        void vault.logout().then(() => {
          toast('Signed out')
          navigate('/login')
        }),
    },
  ]

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded-full p-0.5 hover:bg-white"
      >
        <Avatar name={vault.user?.name ?? '?'} className="h-8 w-8" />
        <span className="hidden text-sm font-medium text-ink md:inline">{vault.user?.name}</span>
        <ChevronDown className="h-4 w-4 text-muted" />
      </button>
      {open && (
        <ul role="menu" className="glass absolute right-0 top-11 z-30 w-44 p-1">
          {items.map((i) => (
            <li key={i.label}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  i.action()
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-primary-50"
              >
                <i.icon className="h-4 w-4 text-muted" />
                {i.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AlertsBell() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const qc = useQueryClient()
  const { data = [] } = useQuery({ queryKey: ['alerts'], queryFn: listAlerts, refetchInterval: 60_000 })
  const ack = useMutation({ mutationFn: ackAlert, onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }) })
  const unread = data.filter((a) => !a.acknowledged)

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={`Notifications (${unread.length} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-full p-2 text-body hover:bg-white"
      >
        <Bell className="h-5 w-5" />
        {unread.length > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-danger px-1 text-[10px] font-semibold text-white">{unread.length}</span>
        )}
      </button>
      {open && (
        <div className="glass absolute right-0 top-11 z-30 w-80 p-2">
          {unread.length === 0 ? (
            <p className="p-3 text-sm text-muted">No new alerts.</p>
          ) : (
            <ul className="max-h-80 space-y-1 overflow-y-auto">
              {unread.map((a) => (
                <li key={a.id} className="rounded-lg p-2 hover:bg-primary-50">
                  <p className="text-sm text-ink">{a.message}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted">
                    <span>{formatDate(a.created_at)}</span>
                    <button type="button" className="font-medium text-primary hover:underline" onClick={() => ack.mutate(a.id)}>
                      Acknowledge
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function StorageBar() {
  const { data } = useQuery({ queryKey: ['usage'], queryFn: getUsage, staleTime: 30_000 })
  const used = data?.used ?? 0
  const quota = data?.quota ?? 0
  const pct = quota ? Math.min(100, Math.round((used / quota) * 100)) : 0
  return (
    <div className="mt-4 rounded-xl bg-primary-50 p-3">
      <div className="mb-2 flex justify-between text-xs">
        <span className="font-medium text-ink">Storage</span>
        <span className="text-muted">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(pct, used ? 2 : 0)}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted">{data ? `${formatBytes(used)} of ${formatBytes(quota)} (ciphertext)` : 'Loading…'}</p>
    </div>
  )
}

function TopSearch() {
  const { query, setQuery } = useFilesUi()
  const navigate = useNavigate()
  return (
    <div className="relative max-w-md flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input
        type="search"
        placeholder="Search your files"
        aria-label="Search files"
        className="field pl-9"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !window.location.pathname.startsWith('/app/shared')) navigate('/app')
        }}
      />
    </div>
  )
}

function UploadButton() {
  const { openUpload } = useFilesUi()
  return (
    <Button icon={<Upload className="h-4 w-4" />} onClick={() => openUpload()}>
      Upload
    </Button>
  )
}

export function AppLayout() {
  return (
    <FilesUiProvider>
      <Shell />
    </FilesUiProvider>
  )
}

function Shell() {
  const { user } = useVault()
  const isAdmin = user?.role === 'admin'
  const waiting = useWaitingApprovals()
  const [hoodOn, setHoodOn] = useState(loadHoodPref)
  const [navOpen, setNavOpen] = useState(false)

  function setHood(on: boolean) {
    setHoodOn(on)
    saveHoodPref(on)
  }

  const sidebar = (
    <>
      <Logo to="/app" className="mb-6 px-2" />
      <nav className="flex-1 space-y-4 overflow-y-auto" aria-label="Main">
        <NavGroup items={mainNav.map((n) => (n.to === '/app/approvals' ? { ...n, badge: waiting } : n))} />
        <hr className="border-slate-200" />
        <NavGroup items={accountNav} />
        {isAdmin && (
          <>
            <hr className="border-slate-200" />
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Admin</p>
            <NavGroup items={adminNav} />
          </>
        )}
      </nav>
      <StorageBar />
    </>
  )

  return (
    <div className="relative flex min-h-screen">
      <Background />
      <aside className="glass sticky top-3 m-3 hidden h-[calc(100vh-1.5rem)] w-60 shrink-0 flex-col p-4 lg:flex">{sidebar}</aside>

      {/* Below 1024px the sidebar becomes a slide-in panel (NFR-USE-01: usable at 768px). */}
      {navOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={() => setNavOpen(false)} aria-hidden="true" />
          <aside className="relative m-3 flex w-64 flex-col rounded-2xl bg-white p-4 shadow-glass" onClick={(e) => (e.target as HTMLElement).closest('a') && setNavOpen(false)}>
            <button
              type="button"
              onClick={() => setNavOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 rounded-lg p-1 text-muted hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass sticky top-3 z-20 mx-3 mt-3 flex items-center gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open menu"
            className="-ml-1 rounded-lg p-1.5 text-ink hover:bg-slate-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <TopSearch />
          <div className="ml-auto flex items-center gap-3">
            <UploadButton />
            <div className="hidden items-center gap-1.5 md:flex">
              <Cpu className="h-4 w-4 text-muted" />
              <Toggle checked={hoodOn} onChange={setHood} label="Under the hood" />
            </div>
            <AlertsBell />
            <AvatarMenu />
          </div>
        </header>
        <main className="flex-1 p-3 lg:p-6">
          <Outlet />
        </main>
      </div>
      <HoodDrawer open={hoodOn} onClose={() => setHood(false)} />
    </div>
  )
}

export function AdminLayout() {
  return <AppLayout />
}

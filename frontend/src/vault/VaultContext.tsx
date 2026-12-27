/**
 * Holds the session state and the unlocked keys. Keys live only in React state
 * (memory): never in storage, the query cache or logs. A page reload drops them,
 * which is why a reload with a live session lands on the lock screen.
 */
import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import * as authApi from '../api/auth'
import { ApiError, setUnauthorizedHandler } from '../api/client'
import type { User, Vault } from '../api/types'
import type { UnlockedKeys } from '../crypto'
import { hood } from '../hood/logger'
import { deriveForVault, openVault } from './vaultCrypto'

export type VaultStatus = 'loading' | 'anonymous' | 'locked' | 'unlocked'

export interface VaultState {
  status: VaultStatus
  user: User | null
  vault: Vault | null
  keys: UnlockedKeys | null
  fingerprint: string | null
  /** Why the user was sent to the sign-in page, shown once there. */
  notice: string | null
}

export interface VaultApi extends VaultState {
  unlockWithPassword(password: string): Promise<void>
  /** freshSession: a new sign-in (Login, Recover, Signup); always drops cached queries. */
  setUnlocked(user: User, vault: Vault, kek: CryptoKey, opts?: { freshSession?: boolean }): Promise<void>
  lock(): void
  logout(notice?: string): Promise<void>
  refreshUser(): Promise<void>
  updateUser(user: User): void
  clearNotice(): void
}

export const VaultContext = createContext<VaultApi | null>(null)

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

const empty: VaultState = { status: 'loading', user: null, vault: null, keys: null, fingerprint: null, notice: null }

export function VaultProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<VaultState>(empty)
  const queryClient = useQueryClient()

  const toAnonymous = useCallback(
    (notice: string | null = null) => {
      // Cached account data belongs to the old session.
      queryClient.clear()
      setState({ ...empty, status: 'anonymous', notice })
    },
    [queryClient],
  )

  useEffect(() => {
    let alive = true
    authApi
      .me()
      .then(({ user, vault }) => alive && setState({ ...empty, status: 'locked', user, vault }))
      .catch(() => alive && toAnonymous())
    return () => {
      alive = false
    }
  }, [toAnonymous])

  // A 401 anywhere means the session is gone (or must change password first).
  useEffect(() => {
    setUnauthorizedHandler((err: ApiError) => {
      if (err.code === 'password_change_required') {
        setState((s) => (s.user ? { ...s, user: { ...s.user, force_password_change: true } } : s))
        return
      }
      queryClient.clear()
      setState((s) => (s.status === 'anonymous' ? s : { ...empty, status: 'anonymous', notice: 'Your session ended. Please sign in again.' }))
    })
    return () => setUnauthorizedHandler(null)
  }, [queryClient])

  const lock = useCallback(() => {
    setState((s) => (s.status === 'unlocked' ? { ...s, status: 'locked', keys: null, fingerprint: null } : s))
    hood.step('Vault locked', 'private keys dropped from memory; session kept')
  }, [])

  // Last user whose data may be in the query cache.
  const lastUserId = useRef<string | null>(null)

  const setUnlocked = useCallback(
    async (user: User, vault: Vault, kek: CryptoKey, opts: { freshSession?: boolean } = {}) => {
      // Never show one account's cached files or approvals to another (M3).
      if (opts.freshSession || (lastUserId.current !== null && lastUserId.current !== user.id)) queryClient.clear()
      lastUserId.current = user.id
      const { keys, fingerprint } = await openVault(kek, vault)
      setState({ status: 'unlocked', user, vault, keys, fingerprint, notice: null })
    },
    [queryClient],
  )

  const unlockWithPassword = useCallback(
    async (password: string) => {
      const { user, vault } = state
      if (!user || !vault) throw new Error('No session. Please sign in again.')
      // Local only: the KEK decrypts the blobs we already hold; nothing is sent.
      const { kek } = await deriveForVault(password, vault)
      try {
        await setUnlocked(user, vault, kek)
      } catch {
        throw new Error('Wrong password')
      }
    },
    [state, setUnlocked],
  )

  const logout = useCallback(
    async (notice?: string) => {
      try {
        await authApi.logout()
      } catch {
        // Already signed out on the server: still clear locally.
      }
      // The under-the-hood log may name files and people from this session.
      hood.clear()
      hood.step('Signed out', 'session cookie cleared, keys dropped')
      toAnonymous(notice ?? null)
    },
    [toAnonymous],
  )

  const refreshUser = useCallback(async () => {
    const { user, vault } = await authApi.me()
    setState((s) => ({ ...s, user, vault }))
  }, [])

  const updateUser = useCallback((user: User) => setState((s) => ({ ...s, user })), [])
  const clearNotice = useCallback(() => setState((s) => ({ ...s, notice: null })), [])

  // Idle lock: no pointer or keyboard activity for N minutes drops the keys.
  const timer = useRef<number | undefined>(undefined)
  const idleMinutes = state.user?.settings?.idle_lock_minutes ?? 15
  useEffect(() => {
    if (state.status !== 'unlocked') return
    const reset = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(lock, idleMinutes * 60_000)
    }
    reset()
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, reset, { passive: true })
    return () => {
      window.clearTimeout(timer.current)
      for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, reset)
    }
  }, [state.status, idleMinutes, lock])

  const value = useMemo<VaultApi>(
    () => ({ ...state, unlockWithPassword, setUnlocked, lock, logout, refreshUser, updateUser, clearNotice }),
    [state, unlockWithPassword, setUnlocked, lock, logout, refreshUser, updateUser, clearNotice],
  )
  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
}

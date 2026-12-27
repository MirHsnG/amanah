/**
 * Decrypted names live only here, in memory, never in the TanStack Query
 * cache (which holds the server rows exactly as received). Each hook instance
 * keeps its own Map, so names vanish when the page unmounts or the vault locks.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { b64uDecode, decryptFolderName, decryptMeta, unwrapKey, type FileMeta, type UnlockedKeys } from '../crypto'
import type { FileVersion, Folder } from '../api/files'

export interface MetaTarget {
  fileId: string
  wrappedKey: string
  version: FileVersion
}

export type MetaEntry = FileMeta | { error: true }

/** A rename keeps the version id but changes meta_ct, so both are part of the key. */
export const metaKey = (v: Pick<FileVersion, 'id' | 'meta_ct'>) => `${v.id}:${v.meta_ct.slice(0, 16)}`

export async function decryptTargetMeta(t: MetaTarget, keys: UnlockedKeys): Promise<FileMeta> {
  const fileKey = await unwrapKey(keys.privEnc, b64uDecode(t.wrappedKey))
  try {
    return await decryptMeta(fileKey, b64uDecode(t.version.meta_iv), b64uDecode(t.version.meta_ct), t.fileId, t.version.id)
  } finally {
    fileKey.fill(0)
  }
}

/** Returns a lookup from metaKey(version) to decrypted metadata (or an error marker). */
export function useDecryptedMetas(targets: MetaTarget[], keys: UnlockedKeys | null) {
  const cache = useRef(new Map<string, MetaEntry>())
  const [, bump] = useState(0)
  const keysRef = useRef(keys)

  useEffect(() => {
    // New keys (re-unlock) means a new session: drop everything decrypted before.
    if (keysRef.current !== keys) {
      cache.current.clear()
      keysRef.current = keys
    }
    if (!keys) return
    let cancelled = false
    const missing = targets.filter((t) => !cache.current.has(metaKey(t.version)))
    if (!missing.length) return
    void (async () => {
      for (const t of missing) {
        let entry: MetaEntry
        try {
          entry = await decryptTargetMeta(t, keys)
        } catch {
          entry = { error: true }
        }
        if (cancelled) return
        cache.current.set(metaKey(t.version), entry)
      }
      if (!cancelled) bump((n) => n + 1)
    })()
    return () => {
      cancelled = true
    }
  }, [targets, keys])

  return (v: Pick<FileVersion, 'id' | 'meta_ct'>): MetaEntry | undefined => cache.current.get(metaKey(v))
}

export function metaName(entry: MetaEntry | undefined): string {
  if (!entry) return 'Decrypting…'
  if ('error' in entry) return 'Unreadable name'
  return entry.name
}

/** Folder names are encrypted with the vault key (SDS 5.5). */
export function useFolderNames(folders: Folder[] | undefined, keys: UnlockedKeys | null) {
  const [names, setNames] = useState<Map<string, string>>(() => new Map())
  const list = useMemo(() => folders ?? [], [folders])
  useEffect(() => {
    if (!keys) return
    let cancelled = false
    void (async () => {
      const next = new Map<string, string>()
      for (const f of list) {
        try {
          next.set(f.id, await decryptFolderName(keys.vaultKey, f.id, f.name_ct))
        } catch {
          next.set(f.id, 'Unreadable folder')
        }
      }
      if (!cancelled) setNames(next)
    })()
    return () => {
      cancelled = true
    }
  }, [list, keys])
  return names
}

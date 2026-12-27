/**
 * Trust-on-first-use key pins (FR-KEY-05, D-14). Maps a user id to the key
 * fingerprint seen the first time we verified their signature. Fingerprints
 * are public data, so localStorage is acceptable here (never keys).
 */
export type PinCheck = 'new' | 'match' | 'changed'

type KV = Pick<Storage, 'getItem' | 'setItem'>

/** Pins are kept per signed-in user, so one person's trust decisions never apply to another. */
export const pinsKey = (userId: string) => `amanah.pins.${userId}`

export interface PinStore {
  check(userId: string, fingerprint: string): PinCheck
  pin(userId: string, fingerprint: string): void
  get(userId: string): string | null
}

function memoryKv(): KV {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}

export function createPinStore(kv: KV = memoryKv(), storageKey = 'amanah.pins.test'): PinStore {
  function load(): Record<string, string> {
    try {
      const parsed: unknown = JSON.parse(kv.getItem(storageKey) ?? '{}')
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
    } catch {
      return {}
    }
  }
  return {
    get: (userId) => load()[userId] ?? null,
    check(userId, fp) {
      const known = load()[userId]
      if (!known) return 'new'
      return known === fp ? 'match' : 'changed'
    },
    pin(userId, fp) {
      const all = load()
      all[userId] = fp
      try {
        kv.setItem(storageKey, JSON.stringify(all))
      } catch {
        // Storage unavailable: pins last for this session only.
      }
    },
  }
}

function browserKv(): KV | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

const stores = new Map<string, PinStore>()

/** The pin store of the signed-in user (id from the vault). */
export function pinsFor(userId: string): PinStore {
  let s = stores.get(userId)
  if (!s) {
    s = createPinStore(browserKv(), pinsKey(userId))
    stores.set(userId, s)
  }
  return s
}

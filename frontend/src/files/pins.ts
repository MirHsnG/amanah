/**
 * Trust-on-first-use key pins (FR-KEY-05, D-14). Maps a user id to the key
 * fingerprint seen the first time we verified their signature. Fingerprints
 * are public data, so localStorage is acceptable here (never keys).
 */
export type PinCheck = 'new' | 'match' | 'changed'

type KV = Pick<Storage, 'getItem' | 'setItem'>

export const PINS_KEY = 'amanah.pins'

export interface PinStore {
  check(userId: string, fingerprint: string): PinCheck
  pin(userId: string, fingerprint: string): void
  get(userId: string): string | null
}

function memoryKv(): KV {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}

export function createPinStore(kv: KV = memoryKv()): PinStore {
  function load(): Record<string, string> {
    try {
      const parsed: unknown = JSON.parse(kv.getItem(PINS_KEY) ?? '{}')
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
        kv.setItem(PINS_KEY, JSON.stringify(all))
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

export const pins = createPinStore(browserKv())

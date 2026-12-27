/**
 * "Under the hood" step log. Crypto code calls hood.step() so the presenter can
 * show each operation live. Labels and details must never contain key material,
 * passwords or plaintext: only sizes, timings, fingerprints and public facts.
 */
export interface HoodStep {
  id: number
  at: number
  label: string
  details?: string
  ms?: number
}

type Listener = (steps: HoodStep[]) => void

const MAX_STEPS = 200
let steps: HoodStep[] = []
let nextId = 1
const listeners = new Set<Listener>()

function emit() {
  for (const fn of listeners) fn(steps)
}

export const hood = {
  step(label: string, details?: string, ms?: number) {
    steps = [...steps, { id: nextId++, at: Date.now(), label, details, ms }].slice(-MAX_STEPS)
    emit()
  },
  subscribe(fn: Listener): () => void {
    listeners.add(fn)
    fn(steps)
    return () => {
      listeners.delete(fn)
    }
  },
  clear() {
    steps = []
    emit()
  },
}

export const subscribe = hood.subscribe
export const clear = hood.clear

const PREF_KEY = 'amanah.hood'

/** Only the ON/OFF preference is stored; never any step content. */
export function loadHoodPref(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === 'on'
  } catch {
    return false
  }
}

export function saveHoodPref(on: boolean) {
  try {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off')
  } catch {
    // Storage unavailable: the toggle still works for this session.
  }
}

/** Run an async step, measure it and log it with its duration. */
export async function timed<T>(label: string, fn: () => Promise<T>, details?: string): Promise<T> {
  const start = performance.now()
  const result = await fn()
  hood.step(label, details, Math.round(performance.now() - start))
  return result
}

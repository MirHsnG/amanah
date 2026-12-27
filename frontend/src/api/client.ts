/**
 * Fetch wrapper for the Amanah API. Session cookies are HttpOnly and handled by
 * the browser; this module only adds the double-submit CSRF header (NFR-SEC-03)
 * and turns error bodies into ApiError.
 */
import { hood } from '../hood/logger'

export const CSRF_COOKIE = 'amanah_csrf'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type UnauthorizedHandler = (err: ApiError) => void
let onUnauthorized: UnauthorizedHandler | null = null

/** The vault context registers here so a dead session moves the UI out of "unlocked". */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null) {
  onUnauthorized = fn
}

export function readCookie(name: string): string | null {
  for (const part of document.cookie.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

/** The server sets the CSRF cookie on any response; fetch /api/health once if it is missing. */
async function csrfToken(): Promise<string> {
  let token = readCookie(CSRF_COOKIE)
  if (!token) {
    await fetch('/api/health', { credentials: 'same-origin' })
    token = readCookie(CSRF_COOKIE)
  }
  return token ?? ''
}

export interface RequestOptions {
  method?: string
  body?: unknown
  /** multipart/form-data body (uploads); the browser sets the boundary header. */
  form?: FormData
  query?: Record<string, string | number | undefined | null>
  /** Do not fire the global unauthorized handler (e.g. GET /auth/me on boot). */
  quiet401?: boolean
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = `/api${path}`
  if (!query) return url
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

async function raw(path: string, opts: RequestOptions = {}): Promise<Response> {
  const hasBody = opts.body !== undefined || opts.form !== undefined
  const method = opts.method ?? (hasBody ? 'POST' : 'GET')
  const headers: Record<string, string> = {}
  if (method !== 'GET' && method !== 'HEAD') headers['X-CSRF-Token'] = await csrfToken()
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      credentials: 'same-origin',
      body: opts.form ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    })
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the server. Check your connection and try again.')
  }
  if (!res.ok) {
    let code = 'error'
    let message = `Request failed (${res.status}). Please try again.`
    try {
      const data = (await res.json()) as { error?: { code?: string; message?: string } }
      if (data.error?.code) code = data.error.code
      if (data.error?.message) message = data.error.message
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    const err = new ApiError(res.status, code, message)
    if (res.status === 401 && !opts.quiet401 && onUnauthorized) onUnauthorized(err)
    throw err
  }
  return res
}

export async function apiJson<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await raw(path, opts)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export async function apiBlob(path: string, opts: RequestOptions = {}): Promise<Blob> {
  const res = await raw(path, opts)
  return res.blob()
}

/** Log a network step in the Under the hood panel (never with secret values). */
export function netStep(label: string, details?: string) {
  hood.step(label, details)
}

export function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error && err.message) return err.message
  return 'Something went wrong. Please try again.'
}

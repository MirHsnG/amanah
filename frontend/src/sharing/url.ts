/**
 * Share URLs (FR-LNK-02). The secret goes only after '#': browsers never send
 * the fragment to the server, so the path and query carry just the link id.
 */
export function buildShareUrl(origin: string, linkId: string, fragment: string): string {
  return `${origin}/s/${encodeURIComponent(linkId)}#k=${fragment}`
}

/** Absolute expiry for "N hours from now", as the ISO string the API expects. */
export function expiryFromNow(hours: number, now = Date.now()): string {
  return new Date(now + hours * 3600_000).toISOString()
}

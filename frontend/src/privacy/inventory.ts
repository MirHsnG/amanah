/** Data inventory (FR-PRV-04/05): every stored table, what it holds, why, and for how long. */
export interface InventoryRow {
  table: string
  fields: string
  purpose: string
  retention: string
}

export const INVENTORY: InventoryRow[] = [
  { table: 'users', fields: 'email, name, role, status, KDF salt and iterations, auth hash (Argon2id), public keys, private keys encrypted by your password and recovery key, encrypted TOTP secret, settings, timestamps', purpose: 'Your account and sign-in (contract)', retention: 'Until you delete your account; pending accounts 24 hours' },
  { table: 'backup_codes', fields: 'HMAC of each code, used time', purpose: 'Second-factor fallback', retention: 'Until regenerated or account deleted' },
  { table: 'sessions', fields: 'token hash, device hash, IP, user agent, times', purpose: 'Keeping you signed in, showing your devices (legitimate interest: security)', retention: 'Until sign-out, expiry or revocation' },
  { table: 'challenges', fields: 'token hash, attempts, expiry', purpose: 'In-progress sign-in steps', retention: 'Minutes (expires)' },
  { table: 'known_devices', fields: 'device hash, first and last seen', purpose: 'New-device alerts', retention: 'Until account deleted' },
  { table: 'alerts', fields: 'severity, kind, message, times', purpose: 'Security notifications to you', retention: 'Until account deleted' },
  { table: 'folders', fields: 'encrypted folder name, parent', purpose: 'Organising your files (we cannot read names)', retention: 'Until deleted' },
  { table: 'files / file_versions', fields: 'classification, key epoch, IVs, encrypted name and type, ciphertext blob, hashes, signature', purpose: 'Storing your encrypted files (contract)', retention: 'Until deleted; Trash emptied after 30 days' },
  { table: 'file_keys', fields: 'file key wrapped with each recipient public key, role, limits', purpose: 'Sharing without the server seeing keys', retention: 'Until access is removed or the key is rotated' },
  { table: 'share_links', fields: 'wrapped key (key itself is only in the link), access hash, expiry, limits, hashed creator IP', purpose: 'Link sharing', retention: 'Expired or revoked links purged after 7 days' },
  { table: 'restricted_shares / access_requests / approval_votes', fields: 'wrapped Shamir shares, request reason, votes', purpose: '2-of-3 approval for Restricted files', retention: 'Until the file is deleted or reclassified' },
  { table: 'audit_log', fields: 'time, actor id, IP, user agent, event name, target id, hash chain (never file names or keys)', purpose: 'Security and accountability (legitimate interest)', retention: '1 year' },
]

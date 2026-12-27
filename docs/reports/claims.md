# Claims register (G-1)

Every security or feature claim that appears in the deck, report, brochure or video, with its evidence. Only **implemented and tested** claims may be presented as working; wording follows G-3.

Status key: **IT** = implemented and tested · **P** = partial (say so) · **N** = not implemented (future work only).

## Encryption and keys

| # | Claim (approved wording) | Evidence | Status |
| --- | --- | --- | --- |
| C1 | Files and file names are encrypted in the browser with AES-256-GCM before upload; the server stores only ciphertext. | `frontend/src/crypto/files.ts`; `backend/tests/test_files.py::test_upload_stores_only_ciphertext` (no plaintext name or content in DB or blob); AC-01 | IT |
| C2 | Every file has its own random key and every version a fresh 12-byte IV. | `crypto/__tests__/basics.test.ts` (fresh IV); `test_restricted.py::test_rotation_replaces_keys_atomically` | IT |
| C3 | The server never receives the password or any key that decrypts data. It receives a derived login key, which is password-equivalent for sign-in step 1 (D-23) and is stored only as an Argon2id hash; TOTP is still required. | `crypto/kdf.ts`; `test_auth.py::test_register_requires_totp_then_activates`; T-FMT vectors | IT |
| C4 | Private keys are stored on the server only encrypted under a key derived from the password (and separately under the recovery key); unlocked keys live in browser memory only, as non-extractable keys. | `crypto/keys.ts`; `keys.test.ts` (non-extractable); `VaultContext.tsx` | IT |
| C5 | Sharing wraps the file key with the recipient's RSA-OAEP-3072 public key in the owner's browser. | `crypto/wrap.ts`; `test_sharing.py::test_share_and_recipient_decrypts`; E2E `sharing.spec.ts` AC-02 | IT |
| C6 | The browser refuses weak key-derivation parameters sent by a server. | `crypto/__tests__/review.test.ts` | IT |
| C7 | Browser and server implementations agree byte-for-byte on the crypto formats. | `backend/tests/fixtures/vectors.json` checked by `test_formats.py` and `vectors.test.ts` | IT |

## Integrity and signatures

| # | Claim | Evidence | Status |
| --- | --- | --- | --- |
| C8 | Every upload is signed with ECDSA P-256; the server verifies the signature on upload. | `services/signatures.py`; `test_files.py::test_upload_with_bad_signature_rejected` | IT |
| C9 | A valid signature proves the holder of that private key signed it; linking the key to a person relies on fingerprint verification (trust on first use, D-14). | `files/pins.ts`; `files.test.ts` (changed key blocks); E2E share dialog fingerprint step | IT |
| C10 | Web Crypto's AES-GCM releases no plaintext unless the authentication tag verifies, so a tampered file is never shown or saved; the event is logged. | E2E `demo.spec.ts` AC-03; `files.test.ts` (tampered ciphertext blocked); AC-03 | IT |
| C11 | A forged sender signature is detected and the download blocked. | `test_lab.py::test_seed_and_lab`; `files.test.ts` | IT |

## Authentication and sessions

| # | Claim | Evidence | Status |
| --- | --- | --- | --- |
| C12 | Two-factor login (TOTP) is mandatory: no account becomes active without a verified code; there is no way to turn it off. | `test_auth.py::test_register_requires_totp_then_activates`; AC-06; E2E sign-up | IT |
| C13 | Lockout (5 failures, 15 minutes) and rate limits slow guessing; an attacker can temporarily lock a victim out; mandatory TOTP is the main barrier. | `test_auth.py::test_lockout_after_five_failures`, `test_wrong_totp_codes_count_toward_lockout`, `test_rate_limit_per_ip`; Attack Lab brute-force card | IT |
| C14 | Sign-in errors and timing are the same for unknown and known emails (except at sign-up, D-09). | `test_auth.py::test_generic_errors_and_fake_salt` | IT |
| C15 | Sessions are opaque HttpOnly SameSite=Strict cookies with 15-minute idle and 12-hour absolute expiry; logout revokes them server-side. | `test_auth.py::test_idle_and_absolute_expiry`, `test_logout_revokes_session_and_replay_fails` | IT |
| C16 | CSRF is blocked by SameSite cookies plus a double-submit token. | `test_auth.py::test_csrf_required_and_cookie_flags` | IT |
| C17 | Account recovery needs the recovery key and a TOTP code; other sessions end. | `test_auth.py::test_recovery_resets_password_and_ends_sessions` | IT |
| C18 | New-device sign-ins raise an alert; "This wasn't me" ends all sessions and forces a password change. | `test_auth.py::test_new_device_alert`; `test_account.py::test_not_me_forces_password_change_and_score` | IT |

## Access control and sharing

| # | Claim | Evidence | Status |
| --- | --- | --- | --- |
| C19 | Every permission decision goes through one access service; denied requests return 404. | `services/access.py`; `test_access.py::test_access_matrix` | IT |
| C20 | Admins hold no keys and cannot download or read user files through any API. | `test_access.py::test_admin_gets_404_on_every_content_endpoint`; Attack Lab admin-overreach card; AC-07 | IT |
| C21 | Shares support viewer/editor roles, expiry, download limits and revocation; revoked or expired access stops immediately. | `test_sharing.py` (limits, expiry, revoke); AC-08 | IT |
| C22 | Key rotation re-encrypts every version under a new key and removes access for revoked recipients' future use. Already-downloaded copies cannot be recalled. | `test_restricted.py::test_rotation_replaces_keys_atomically`; E2E `restricted.spec.ts` | IT (limit stated) |
| C23 | Share links keep the key in the URL fragment, which is not sent in HTTP requests, so the server never logs it; it can still leak through browser history, extensions, a compromised device or malicious JavaScript. | E2E `sharing.spec.ts` (fragment never appears in any request) | IT |
| C24 | Links support expiry (max 30 days), download limits, one-time use and passwords; unknown, expired and revoked links all return the same 404. | `test_sharing.py` link tests; Attack Lab one-time link and link-guessing cards | IT |
| C25 | Quick Share: anonymous, up to 10 MB, up to 7 days, up to 10 downloads, 5 uploads per hour per IP. | `test_sharing.py::test_quick_share`; E2E Quick Share | IT |
| C26 | Restricted files need 2 of 3 approvers (Shamir's Secret Sharing); one approver alone cannot open them; the grant allows one download within 24 hours. Approvers check the requester's key fingerprint before releasing their share. | `test_restricted.py::test_two_of_three_approval_flow`; E2E `restricted.spec.ts`; `restricted.test.ts` | IT |

## Software security

| # | Claim | Evidence | Status |
| --- | --- | --- | --- |
| C27 | Parameterised queries (through the ORM) prevent SQL injection; the code contains no raw SQL outside migrations (checked). | `test_auth.py::test_generic_errors_and_fake_salt` (SQLi string); Attack Lab SQL card; INV-13 code search | IT |
| C28 | React's output escaping prevents XSS; a strict Content Security Policy is defence in depth. | Attack Lab stored-XSS card; `components.test.tsx` (INV-14); `test_skeleton.py` (headers) | IT |
| C29 | The file-type allowlist reduces casual abuse (only listed types with matching signatures; executables refused even when renamed); it is not malware protection, and a modified client can skip it (D-08, D-22). | `files-lab.test.ts` allowlist tests; Attack Lab malicious-upload card | IT |
| C30 | Image (JPEG/PNG/WebP) and PDF metadata are stripped before encryption, on by default. | `crypto/metadata.ts`; `review.test.ts` (PDF info removed) | P (image re-encoding verified only in the browser by hand, not by an automated test) |
| C31 | Secrets come only from the environment; the server refuses to start with missing or weak secrets. | `test_skeleton.py::test_refuses_*` | IT |

## Audit, monitoring, privacy

| # | Claim | Evidence | Status |
| --- | --- | --- | --- |
| C32 | The HMAC chain detects edits and deletions of audit entries; someone holding both the database and the audit key could rebuild it (mitigated by keeping the key outside the DB and exporting the head hash). | `test_audit.py` (edit, deletion, reorder); Attack Lab audit card; AC-04 | IT |
| C33 | Audit entries never contain secrets, plaintext names or emails. | `test_audit.py::test_details_never_hold_secrets`, `test_full_flow_audit_has_no_secrets` | IT |
| C34 | Canary (decoy) files raise a high-severity alert when anyone else touches them. | `test_admin.py::test_canary_alerts_on_access`; `test_review_fixes.py::test_canary_probe_by_outsider_is_recorded` | IT |
| C35 | Users can export their data (profile, activity, file list, shares, links and decrypted files) as a ZIP built in the browser. | `test_privacy.py::test_export`; `zip.test.ts` | IT (ZIP assembly unit-tested; full browser export checked by hand) |
| C36 | Account deletion uses crypto-shredding, which supports the right to erasure: keys and wrapped keys are destroyed so encrypted copies (including backups) become unreadable; account data and metadata are deleted too; audit entries are kept without personal data. | `test_privacy.py::test_crypto_shred`; `test_review_fixes.py::test_shredded_keys_leave_no_residue_in_db_file`; AC-09 | IT |
| C37 | Retention jobs purge pending accounts (24 h), trash (30 days), expired links (7 days after expiry) and Quick Share files. Audit entries are not auto-pruned (D-21). | `test_sharing.py::test_cleanup_purges_quick_and_trash` | P (audit retention by procedure, D-21) |

## Results

| # | Claim | Evidence | Status |
| --- | --- | --- | --- |
| C38 | 12 of 12 simulated attacks were blocked or detected. | `metrics.md` | IT |
| C39 | 108 backend tests, 85 frontend unit tests and 8 end-to-end tests pass; backend line coverage 91%. | `metrics.md` | IT |
| C40 | A 10 MB file is encrypted, signed and uploaded in a median 3.4 s on the dev laptop; the server uses about 93 MB of memory when idle. | `metrics.md` | IT |

## Not implemented (future work only)

| # | Item |
| --- | --- |
| N1 | OPAQUE/SRP password-authenticated key exchange (removes the password-equivalent auth key, D-23) |
| N2 | Chunked streaming encryption for files over 50 MB (D-07) |
| N3 | Verified key directory / key transparency instead of trust on first use (D-14) |
| N4 | Email delivery of alerts |
| N5 | HTTPS deployment (supported by configuration, not deployed) |
| N6 | Mobile apps; server-side malware scanning (impossible on ciphertext, D-08) |

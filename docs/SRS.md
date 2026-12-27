# Amanah: Software Requirements Specification (SRS) v1.0

**Project:** Amanah, a zero-knowledge secure file sharing web application.
**Course:** Information Security (BSCS). **Audience of this document:** the developers of the system. It states *what* must be true; `docs/SDS.md` states *how*.

Requirement IDs are stable. Cite them in code comments where useful, in test markers, and in commit messages.

| Prefix | Meaning |
| --- | --- |
| `FR-<AREA>-nn` | Functional requirement |
| `NFR-<AREA>-nn` | Non-functional requirement |
| `INV-nn` | Security invariant: must hold always; breaking one is a bug even if tests pass |
| `UC-nn` | Use case |
| `AC-nn` | Acceptance check for the final demo |

Areas: `AUTH` authentication, `KEY` key management, `FILE` files, `SHR` sharing, `LNK` share links, `APR` approvals, `AUD` audit, `SEC` security center, `PRV` privacy/GDPR, `ADM` admin, `LAB` attack/crypto labs.

---

## 1. Purpose and scope

Amanah lets users store and share files such that **the server can never read them**. Files are encrypted and signed in the user's browser; the server stores ciphertext, wrapped keys and metadata it cannot interpret. The system also demonstrates the course syllabus: classical and modern cryptography, hashing and signatures, authentication, access control, risk management, software security and GDPR.

Out of scope: mobile apps, real email delivery (notifications are in-app), payment, server-side virus scanning (impossible on ciphertext; documented trade-off), multi-server deployment.

## 2. Actors

| Actor | Description |
| --- | --- |
| Visitor | Not signed in. Can use Quick Share and open share links. |
| User | Registered, 2FA enabled, signed in, vault unlocked. |
| Recipient | A user a file was shared with (role Viewer or Editor on that file). |
| Owner | The user who uploaded a file. |
| Approver | A user chosen by an owner to hold a share of a Restricted file's key. |
| Admin | Manages accounts and views the system audit log. **Holds no file keys.** |
| Attacker | Anyone trying to read, alter or forge data: outsider, malicious insider with DB access, or curious admin. |

## 3. Security invariants (INV)

These are the heart of the project. Every module must uphold them.

| ID | Invariant |
| --- | --- |
| INV-01 | The server never receives a plaintext file, plaintext file name, file key, private key, user password, key-encryption key, recovery key or link key. |
| INV-02 | Every stored file is encrypted with AES-256-GCM under a key unique to that file, with a fresh random IV for every version and every re-encryption. |
| INV-03 | A user can obtain a file key only if a wrapped copy addressed to them exists and has not expired or been revoked. The server checks this before returning any wrapped key or ciphertext. |
| INV-04 | The user's identity comes only from the server session, never from request bodies or query parameters. |
| INV-05 | Every authorization check happens on the server. Hiding a button in the UI is never the protection. |
| INV-06 | A file whose ciphertext or signature has been altered is never presented to the user as valid: download is blocked and the event is logged. |
| INV-07 | Passwords are never stored. Only an Argon2id hash of a client-derived auth key is stored. |
| INV-08 | No account can be active without 2FA (TOTP) enabled. |
| INV-09 | Audit log entries are append-only and hash-chained; any alteration or deletion is detectable by chain verification. |
| INV-10 | Admins cannot obtain any file key or plaintext through any API. |
| INV-11 | Fail closed: on missing session, unknown resource, failed check, invalid token or internal error, deny and reveal nothing. |
| INV-12 | Errors and timing must not reveal whether an email is registered at login, pre-login and recovery. (Sign-up necessarily reveals it; this is an accepted risk, mitigated by rate limiting, and recorded in the risk register.) |
| INV-13 | No raw SQL outside migrations; all queries go through the ORM with bound parameters. |
| INV-14 | Untrusted text (file names after decryption, approval reasons, user names) is always rendered as text, never as HTML. |
| INV-15 | Only synthetic data in the repo, fixtures and demo seed. |

## 4. Functional requirements

### 4.1 Authentication (AUTH)

| ID | Requirement |
| --- | --- |
| FR-AUTH-01 | A visitor can register with name, email and password. The password must be at least 12 characters and pass a strength check (zxcvbn score ≥ 3) in the browser; the server re-checks length of the derived inputs and rejects malformed requests. |
| FR-AUTH-02 | During registration the browser generates the user's key pairs and recovery key (FR-KEY-01..03) and the server stores only public keys and encrypted private keys. |
| FR-AUTH-03 | Registration has a mandatory TOTP step. The account stays `pending_2fa` until a valid code is entered; it cannot sign in, and is deleted if not activated within 24 hours. |
| FR-AUTH-04 | On activation the system issues 10 single-use backup codes, shown once, stored only as hashes. |
| FR-AUTH-05 | Sign-in is two steps: (1) email + auth key, (2) TOTP code or backup code. A session exists only after step 2. |
| FR-AUTH-06 | After 5 consecutive failed password or code attempts an account is locked for 15 minutes. Requests are also rate-limited per IP. |
| FR-AUTH-07 | Failed sign-in messages are generic ("Email or password is incorrect"). |
| FR-AUTH-08 | Sessions expire after 15 minutes idle and 12 hours absolute. The UI shows a lock screen on idle and requires the password again to unlock the vault. |
| FR-AUTH-09 | A user can sign out (this session) and sign out of all other sessions. |
| FR-AUTH-10 | A user who forgot their password can recover with their recovery key, set a new password, and keep all files. All other sessions end. |
| FR-AUTH-11 | A sign-in from a new device/browser is recorded as a "new sign-in" alert visible in Security Center and Activity. |

### 4.2 Key management (KEY)

| ID | Requirement |
| --- | --- |
| FR-KEY-01 | Each user has an encryption key pair (RSA-OAEP 3072, SHA-256) for receiving wrapped file keys. |
| FR-KEY-02 | Each user has a signing key pair (ECDSA P-256, SHA-256) for signing uploads. |
| FR-KEY-03 | Private keys are stored on the server only encrypted, twice: under the password-derived key-encryption key and under the recovery key. |
| FR-KEY-04 | Changing the password re-encrypts only the private keys; files are not re-encrypted. |
| FR-KEY-05 | Each user has a public key fingerprint (SHA-256 over both public keys, shown as groups of hex) that other users can compare out of band. |
| FR-KEY-06 | Decrypted private keys are held in browser memory only (non-extractable `CryptoKey` objects where possible), never in localStorage, sessionStorage or IndexedDB. |
| FR-KEY-07 | A user can regenerate their recovery key, which invalidates the old one. |

### 4.3 Files (FILE)

| ID | Requirement |
| --- | --- |
| FR-FILE-01 | A user can upload one or more files (max 50 MB each, quota 1 GB per user). The browser encrypts content and name before upload. |
| FR-FILE-02 | Each upload is signed by the uploader (FR-KEY-02) over a manifest binding file id, version, owner and ciphertext hashes. |
| FR-FILE-03 | The browser accepts only file types on the allowlist (SDS 5.4), checks the real type (magic bytes) against the extension before encryption, and refuses anything else, including mismatches. This is a hygiene check, not malware protection (D-08, D-22). |
| FR-FILE-04 | For images and PDFs, the browser strips metadata (EXIF/GPS, document info) before encryption, on by default, with a toggle. |
| FR-FILE-05 | Each file has a classification: Public, Internal (default), Confidential, Restricted. |
| FR-FILE-06 | A user can list, rename, move between folders, and create folders. Folder names are encrypted like file names. |
| FR-FILE-07 | Download decrypts in the browser and verifies the GCM tag and the signature before saving. On failure the file is not saved, the user sees a red integrity warning, and an `integrity_failure` event is logged (INV-06). |
| FR-FILE-08 | After decryption the browser re-checks the real type against the extension and warns on mismatch. |
| FR-FILE-09 | Editors and owners can upload a new version (same file key, new IV, new signature by the uploader). Previous versions are listed and downloadable by those with access. |
| FR-FILE-10 | Delete moves a file to Trash for 30 days; restore is possible. Permanent delete destroys all wrapped keys and the ciphertext. |
| FR-FILE-11 | File details show owner, size, created/modified, ciphertext SHA-256, signature status, classification, access list, links and versions. |

### 4.4 Sharing with people (SHR)

| ID | Requirement |
| --- | --- |
| FR-SHR-01 | An owner can share a file with a registered user by email, as Viewer (download) or Editor (download + new version). |
| FR-SHR-02 | Sharing wraps the file key with the recipient's public encryption key in the owner's browser; the server only stores the wrapped key. |
| FR-SHR-03 | Before the first share with someone, the owner is shown the recipient's key fingerprint to verify. |
| FR-SHR-04 | A share may have an expiry time and a download limit. Expired or exhausted shares stop working (INV-03). |
| FR-SHR-05 | Re-sharing by recipients is off by default; the owner can allow it per share. |
| FR-SHR-06 | The owner can change a recipient's role or revoke access at any time. |
| FR-SHR-07 | On revoke of a Confidential or Restricted file, the owner is offered key rotation: re-encrypt the file under a new key and re-wrap for remaining recipients. |
| FR-SHR-08 | Recipients see files under "Shared with me" with a Verified Sender badge when the signature verifies against the owner's public signing key. |

### 4.5 Share links (LNK)

| ID | Requirement |
| --- | --- |
| FR-LNK-01 | An owner can create a share link for a non-Restricted file with an expiry (required, max 30 days), optional max downloads, optional one-time use and optional password. |
| FR-LNK-02 | The link's secret is placed in the URL fragment (`#k=...`), which browsers do not send to servers. The server stores only the file key wrapped under a key derived from that secret (and the password, if set). |
| FR-LNK-03 | Visitors open `/s/{id}` and the page decrypts and verifies in the browser (FR-FILE-07). |
| FR-LNK-04 | The owner can list, extend and revoke links, and see download counts. |
| FR-LNK-05 | Link ids are 128-bit random; unknown, expired, revoked and exhausted links return the same 404-style response to visitors (INV-12 spirit). Link downloads are rate-limited per IP. |
| FR-LNK-06 | **Quick Share:** a visitor can upload a file without an account (max 10 MB, expiry ≤ 7 days, max downloads ≤ 10, rate limit 5 uploads/hour/IP). The file key itself travels in the fragment. Quick Share files are unsigned and shown as "Anonymous". |

### 4.6 Approvals for Restricted files (APR)

| ID | Requirement |
| --- | --- |
| FR-APR-01 | When an owner marks a file Restricted, they choose exactly 3 approvers. The browser splits the file key with Shamir's Secret Sharing (threshold 2 of 3) and wraps one share for each approver. |
| FR-APR-02 | Restricted files cannot have share links and cannot be shared directly; access is only through approval requests. The owner keeps normal access. |
| FR-APR-03 | A user may request access with a reason (max 500 chars, untrusted text, INV-14). |
| FR-APR-04 | Each approver can approve (their browser unwraps their share and re-wraps it for the requester) or deny. |
| FR-APR-05 | With 2 approvals, the requester's browser combines the shares, recovers the key and downloads once. The grant expires after 24 hours or one download, whichever comes first. |
| FR-APR-06 | Any denial by 2 approvers closes the request. All steps are audited. |

### 4.7 Audit and activity (AUD)

| ID | Requirement |
| --- | --- |
| FR-AUD-01 | The system records security events: sign-ups, sign-ins (success/failure), lockouts, 2FA changes, sessions ended, uploads, downloads, integrity failures, shares, revokes, link create/download/revoke, approvals, classification changes, deletions, admin actions, canary triggers. |
| FR-AUD-02 | Each entry stores time, actor id (or "visitor"), IP, user agent summary, event type, target id, a small details object, and the chain hash. |
| FR-AUD-03 | Entries are hash-chained with an HMAC keyed by a server secret (INV-09). |
| FR-AUD-04 | Admins can verify the chain; the result names the first broken entry if any. |
| FR-AUD-05 | Users see their own events under Activity, filterable, exportable as CSV. |
| FR-AUD-06 | Audit entries never contain secrets, plaintext names, keys or codes. |

### 4.8 Security Center (SEC)

| ID | Requirement |
| --- | --- |
| FR-SEC-01 | Show a security score from: recovery key confirmed, password strength at last change, backup codes remaining, no unreviewed new-sign-in alerts. |
| FR-SEC-02 | List active sessions (device, browser, IP, last active) with per-session sign-out and "sign out everywhere else". |
| FR-SEC-03 | Change password (requires current password and a TOTP code). |
| FR-SEC-04 | Regenerate backup codes; reset the authenticator (requires password + current code, then a new code from the new secret). 2FA cannot be turned off (INV-08). |
| FR-SEC-05 | Show recent sign-ins; "This wasn't me" ends all sessions and forces a password change at next sign-in. |
| FR-SEC-06 | Show the user's own key fingerprint. |

### 4.9 Privacy and GDPR (PRV)

| ID | Requirement |
| --- | --- |
| FR-PRV-01 | Export my data: profile, activity, file list, shares and links as JSON, plus decrypted files, packaged as a ZIP in the browser. |
| FR-PRV-02 | Delete my account by crypto-shredding: after password + TOTP confirmation, the server deletes the user's encrypted private keys, every wrapped key addressed to them, their files' ciphertext and wrapped keys, links and sessions, then the account row. An audit entry records the deletion without personal data. |
| FR-PRV-03 | Consent settings and cookie choice (only strictly necessary cookies are used; the banner states this). |
| FR-PRV-04 | A data inventory page lists every stored field, its purpose and retention. |
| FR-PRV-05 | Retention: audit entries 1 year, trash 30 days, pending accounts 24 hours, expired links purged after 7 days. |

### 4.10 Admin (ADM)

| ID | Requirement |
| --- | --- |
| FR-ADM-01 | Dashboard with counts (users, files, storage, active links, failed sign-ins 24h, locked accounts, integrity failures, canary alerts) and a 7-day sign-in chart. |
| FR-ADM-02 | User management: list, change role, lock/unlock, force sign-out, delete (crypto-shred). |
| FR-ADM-03 | System audit log view with filters and chain verification (FR-AUD-04). |
| FR-ADM-04 | Canary files: admin can create decoy files; any download or link access raises a high-severity alert. |
| FR-ADM-05 | An admin viewing user data sees metadata only; file content and names are shown as "Encrypted" (INV-10). |
| FR-ADM-06 | The first admin is created by a CLI command, not through the web UI. |

### 4.11 Labs (LAB)

| ID | Requirement |
| --- | --- |
| FR-LAB-01 | Attack Lab (admin only, enabled only when `AMANAH_DEMO_MODE=true`) runs the scripted attacks in SDS 10 against dedicated demo data and shows the defence that stopped each. |
| FR-LAB-02 | Crypto Lab (public): Caesar and Vigenère encrypt/decrypt and break (brute force, frequency analysis); AES-ECB vs AES-GCM on an image; SHA-256 avalanche demo. Runs fully in the browser. |
| FR-LAB-03 | "Under the hood" panel: the frontend logs every crypto step with timings to a side drawer when enabled. |

## 5. Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-SEC-01 | Crypto uses only the Web Crypto API in the browser and well-known libraries on the server (`argon2-cffi`, `cryptography`, `pyotp`, `hmac`/`hashlib`). No home-made primitives (Shamir over GF(256) is the one exception, with tests). |
| NFR-SEC-02 | Security headers on every response: strict CSP (no inline script), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy`, HSTS when served over HTTPS. |
| NFR-SEC-03 | Cookies: `HttpOnly`, `SameSite=Strict`, `Secure` when HTTPS. State-changing requests require a CSRF header. |
| NFR-SEC-04 | Secrets (session HMAC key, audit HMAC key, TOTP encryption key) come from environment variables, never from code; the app refuses to start if any is missing or too short. |
| NFR-SEC-05 | Request bodies are validated with Pydantic (types, lengths, base64 formats); unknown fields are rejected. |
| NFR-SEC-06 | Dependencies pinned; `pip-audit` and `npm audit` run clean or with documented exceptions. |
| NFR-PERF-01 | Runs on the dev laptop (2 cores, 8 GB RAM): backend idle memory under 200 MB, no Docker required. |
| NFR-PERF-02 | Encrypting and uploading a 10 MB file completes in under 5 seconds locally. |
| NFR-USE-01 | UI follows the design system in `docs/WORKFLOW.md` section 1; every page works at 1280px and 1920px widths and is usable at 768px. |
| NFR-USE-02 | Every destructive action has a confirmation; every error tells the user what to do next. |
| NFR-MAINT-01 | Backend tests with pytest (≥ 80% line coverage on `app/`); crypto helpers in the frontend tested with Vitest. |
| NFR-MAINT-02 | Lint and types: ruff + mypy (backend), eslint + tsc (frontend), all clean. |
| NFR-PORT-01 | One command starts the demo (`uv run amanah serve` serving the built frontend); data lives in `data/` and can be copied to another machine. |

## 6. Use cases

| ID | Name | Main flow (short) |
| --- | --- | --- |
| UC-01 | Register | Fill form → keys generated → save recovery key → scan TOTP QR → enter code → backup codes → signed in. |
| UC-02 | Sign in | Email + password → TOTP → vault unlocked → My Files. Alt: backup code; lockout after 5 failures. |
| UC-03 | Recover account | Email + recovery key → new password → re-encrypt private keys → signed in, other sessions ended. |
| UC-04 | Upload file | Choose file → type check → strip metadata → encrypt → sign → upload → listed. |
| UC-05 | Download file | Fetch ciphertext + wrapped key → unwrap → decrypt → verify → save. Alt: integrity failure → blocked + logged. |
| UC-06 | Share with user | Choose user → verify fingerprint → role/expiry → wrap key → saved. |
| UC-07 | Revoke access | Remove recipient → wrapped key deleted → optional key rotation. |
| UC-08 | Create share link | Set expiry/limits/password → secret generated → wrapped key stored → link copied. |
| UC-09 | Open share link | Visitor opens link → (password) → decrypt + verify → save. Alt: expired/revoked → generic not-available page. |
| UC-10 | Quick Share | Visitor drops file on landing → encrypt → upload → link with key in fragment. |
| UC-11 | Request restricted file | Request with reason → 2 approvers approve → shares combined → one-time download. |
| UC-12 | Export my data | Confirm → browser builds ZIP → download. |
| UC-13 | Delete my account | Confirm with password + TOTP → crypto-shred → signed out. |
| UC-14 | Verify audit chain | Admin presses Verify → intact or first broken entry shown. |
| UC-15 | Run attack demo | Admin opens Attack Lab → runs an attack → sees block + defence. |

## 7. Acceptance checks for the demo (AC)

| ID | Check |
| --- | --- |
| AC-01 | Open `data/amanah.db` in a SQLite viewer: no plaintext file names, contents, passwords or keys appear. Blob files in `data/blobs/` are random bytes. |
| AC-02 | A full register → sign in → upload → share → recipient download flow works, with the Under the hood panel showing each step. |
| AC-03 | Flipping one byte of a blob makes its download fail with the integrity warning and an audit entry. |
| AC-04 | Editing any audit row in the DB makes Verify chain report that row. |
| AC-05 | Five wrong passwords lock the account; the sixth attempt (even with the correct password) is refused until the lock expires. |
| AC-06 | An account cannot be used before its TOTP code is verified. |
| AC-07 | An admin cannot download or read another user's file through any page or API. |
| AC-08 | A revoked share and an expired link both stop working immediately. |
| AC-09 | After account deletion, the user's files cannot be decrypted by anyone, and the DB holds no wrapped key addressed to them. |
| AC-10 | Every Attack Lab card shows the attack blocked. |

## 8. Traceability to the course

| Week | Requirements |
| --- | --- |
| 1–2 Overview, attacks | INV-*, FR-LAB-01, threat model report |
| 3 Classical crypto | FR-LAB-02 |
| 4 Symmetric | INV-02, FR-FILE-01/07, FR-LNK-02 |
| 5 Asymmetric | FR-KEY-01, FR-SHR-02 |
| 6 Hash, signatures | FR-FILE-02/07, FR-SHR-08, FR-KEY-05, FR-AUD-03 |
| 7 Authentication | FR-AUTH-*, INV-07, INV-08 |
| 8 Access control | FR-SHR-*, FR-LNK-*, FR-APR-*, FR-FILE-05, INV-03, INV-05 |
| 10–13 ISM, risk | Risk register report; FR-AUD, FR-ADM-04, FR-SEC |
| 14 Software security | NFR-SEC-*, INV-11, INV-13, INV-14 |
| 15 Privacy, GDPR | FR-PRV-*, FR-FILE-04, INV-01 |

---

## Change log

| Date | Version | Change |
| --- | --- | --- |
| 2026-12-27 | 1.0 | First version. |
| 2026-12-27 | 1.2 | FR-FILE-03 uses the file-type allowlist (SDS 5.4, D-22) and is described as hygiene, not malware protection. |

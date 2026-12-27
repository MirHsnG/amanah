# 8 Risk Assessment and Risk Register

This chapter applies information security risk management to Amanah in three steps: **analysis** (assets, threats and vulnerabilities), **assessment** (likelihood × impact) and **mitigation** (treatment and residual risk). The method follows NIST SP 800-30 Rev. 1 and ISO/IEC 27005:2022. Threats are taken from the threat model (Chapter 2); the full register is also provided as `deliverables/Amanah-Risk-Register.xlsx`, generated from `docs/reports/risk-register.json`.

## 8.1 Method

**Likelihood (L)** estimates how probable it is that the threat is realised within one year of operation.

| Score | Label | Meaning |
| --- | --- | --- |
| 1 | Rare | Requires exceptional capability or circumstances |
| 2 | Unlikely | Possible, but not expected |
| 3 | Possible | Could occur occasionally |
| 4 | Likely | Expected to occur at some point |
| 5 | Almost certain | Expected to occur repeatedly |

*Table 8.1: Likelihood scale*

**Impact (I)** estimates the harm to users and to the operator if the threat is realised.

| Score | Label | Meaning |
| --- | --- | --- |
| 1 | Negligible | No meaningful harm; no personal or file data exposed |
| 2 | Minor | Limited exposure of low-value data, or brief inconvenience |
| 3 | Moderate | Exposure of metadata or a single user's data; partial outage |
| 4 | Major | Exposure or loss of several users' files or accounts; reportable breach |
| 5 | Severe | System-wide disclosure of file contents or keys; loss of trust in the service |

*Table 8.2: Impact scale*

**Risk score** = L × I, banded as follows:

| Score | Band |
| --- | --- |
| 1–4 | Low (green) |
| 5–9 | Medium (yellow) |
| 10–16 | High (orange) |
| 20–25 | Critical (red) |

*Table 8.3: Risk bands*

**Treatments:** *Mitigate* (add controls to reduce L or I), *Accept* (tolerate the residual with documented justification), *Transfer* (share the risk, e.g. with a backup provider), *Avoid* (remove the activity that causes the risk). Combined treatments such as "Mitigate / Accept" denote a risk that is reduced as far as the design allows and then accepted.

**Inherent risk** is rated as if Amanah were a conventional upload site with server-side storage, server-held keys and password-only sign-in. **Residual risk** is rated after Amanah's controls. Zero-knowledge encryption typically lowers impact (a stolen database yields nothing readable), whereas authentication controls lower likelihood.

## 8.2 Scope and context

The assessment covers the Amanah web application as deployed for the course demonstration: the React frontend, the FastAPI backend, the SQLite database `data/amanah.db`, the blob directory `data/blobs/`, the server secrets in the environment, and the administrative CLI. End-user devices are outside the system boundary (Chapter 2, AT7), but the risk of malware reaching them through the system is assessed (R-11). Risks are owned by the **System owner** (the team operating the service, [TEAM NAMES]); where only the user can act, such as safekeeping the recovery key, the owner is the **Data owner (user)**.

Context factors: the service runs as a single process on a modest machine (NFR-PERF-01); it processes synthetic data only (INV-15) but is designed as if it held confidential personal and business files subject to the GDPR; and the strongest assumed attacker is one who fully controls the server (Chapter 2, AT5).

## 8.3 Asset inventory

| Asset | Owner | C | I | A | Description |
| --- | --- | --- | --- | --- | --- |
| File contents | Data owner (user) | High | High | Medium | Plaintext of uploaded files; stored only as AES-256-GCM ciphertext in data/blobs/ |
| File names and metadata | Data owner (user) | High | Medium | Medium | Names, MIME types, folder names; encrypted metadata plus server-visible sizes and timestamps |
| File keys | Data owner (user) | High | High | High | Per-file AES-256 keys; stored only wrapped (RSA-OAEP, link key, Shamir shares) |
| User private keys | Data owner (user) | High | High | High | RSA-OAEP and ECDSA private keys and vault key; stored encrypted under KEK and recovery KEK |
| Passwords and auth keys | Data owner (user) | High | High | Medium | Passwords never leave the browser; server stores Argon2id of the derived auth key |
| Recovery keys | Data owner (user) | High | High | High | 32-byte recovery secret shown once; server stores Argon2id of the derived recovery auth value |
| Session tokens | System owner | High | High | Medium | Opaque 32-byte tokens in HttpOnly cookies; stored as SHA-256 |
| TOTP secrets and backup codes | System owner | High | High | Medium | Second-factor seeds encrypted with Fernet; backup codes stored as HMAC |
| Link secrets | Data owner (user) | High | Medium | Medium | 32-byte secrets in URL fragments; server stores SHA-256 of the derived access token |
| Audit log | System owner | Medium | High | Medium | HMAC hash-chained security events without secrets |
| Personal data | System owner | Medium | Medium | Low | Name, e-mail, IP address, user agent, device identifiers |
| Server secrets | System owner | High | High | High | AMANAH_SECRET_KEY, AMANAH_AUDIT_KEY, AMANAH_TOTP_KEY in the environment |
| User accounts | System owner | High | High | Medium | Account records, roles, lockout state and sessions |
| Service availability | System owner | Low | Medium | High | Ability of users to sign in, upload, share and download |
| Source code and dependencies | System owner | Low | High | Medium | Backend and frontend code, lock files and build output served to browsers |
| Recipient devices | Data owner (user) | Medium | High | Medium | End-user machines that open decrypted shared files (outside the system boundary) |

*Table 8.4: Asset inventory with owners and C/I/A ratings*

## 8.4 Risk register

L and I are inherent likelihood and impact; Res. L and Res. I are residual values. Scores show the band in brackets. Controls are cited by requirement, invariant and decision IDs; their verification is listed in Section 8.6.

| ID | Asset | Threat | Vulnerability | Existing controls | L | I | Inherent | Treatment | Controls added (IDs) | Res. L | Res. I | Residual | Owner | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | File contents | Database and blob storage breach exposes stored files | A conventional upload site stores files in plaintext or under server-held keys | Server access control; TLS in transit | 4 | 5 | 20 (Critical) | Mitigate | Client-side AES-256-GCM with per-file keys; server holds no keys (INV-01, INV-02, D-01); random blob names (SDS 8) | 4 | 1 | 4 (Low) | System owner | Implemented |
| R-02 | Passwords and auth keys | Database breach exposes passwords for offline cracking or reuse | Passwords sent to and hashed by the server with a fast hash | Server-side password hashing | 4 | 5 | 20 (Critical) | Mitigate | PBKDF2-SHA256 600k in browser, HKDF split into auth key and KEK, Argon2id on server (INV-07, D-02); 12+ characters and zxcvbn score 3 (FR-AUTH-01) | 2 | 2 | 4 (Low) | System owner | Implemented |
| R-03 | User accounts | Account takeover by credential stuffing or password guessing | Single-factor password sign-in without throttling | Password sign-in | 4 | 4 | 16 (High) | Mitigate | Mandatory TOTP (INV-08, FR-AUTH-03/05); lockout after 5 failures shared by password and code checks (FR-AUTH-06); per-IP and per-email rate limits (SDS 6.6); generic errors (FR-AUTH-07); new-device alerts (FR-AUTH-11) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-04 | File contents | Server-side or database tampering with stored ciphertext or metadata | Clients trust whatever bytes the server returns | Server-side storage integrity only | 3 | 4 | 12 (High) | Mitigate | AES-GCM tag with purpose-bound AAD (INV-02); ECDSA P-256 manifest signature verified in the browser (FR-FILE-02/07, INV-06); integrity failures blocked and audited (D-15) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-05 | Link secrets | Share link leaked through chat, e-mail or screenshots | Links are bearer credentials valid indefinitely | Unguessable link URL | 4 | 4 | 16 (High) | Mitigate | Mandatory expiry up to 30 days, download limits, one-time links, optional password, revoke and extend (FR-LNK-01/04); no links for Restricted files (FR-APR-02, D-16) | 3 | 2 | 6 (Medium) | System owner | Implemented |
| R-06 | File contents | Malicious or curious administrator reads user files | Administrators hold storage and key access on a conventional site | Administrative role separation by policy | 3 | 5 | 15 (High) | Mitigate | No admin key path; admin role grants nothing in access.py (INV-10, SDS 7); admin views show metadata only (FR-ADM-05); raw-row lab view truncated (D-17) | 1 | 5 | 5 (Medium) | System owner | Implemented |
| R-07 | Audit log | Insider edits, deletes or reorders audit log entries to hide activity | Plain database table without integrity protection | Database access restricted to operators | 3 | 4 | 12 (High) | Mitigate | HMAC-SHA256 hash chain with contiguous sequence numbers and verification (INV-09, FR-AUD-03/04, D-11); serialised appends (D-19); CLI verify-audit | 2 | 3 | 6 (Medium) | System owner | Implemented |
| R-08 | File contents | Insecure direct object reference or broken access control | Permission checks scattered across endpoints | Per-endpoint session checks | 4 | 4 | 16 (High) | Mitigate | Single decision point services/access.py with 404 on deny (INV-03, INV-05, D-12); identity from session only (INV-04); fail closed (INV-11) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-09 | Session tokens | Cross-site scripting steals the session or keys | Untrusted text rendered as HTML; script-readable tokens | Framework defaults | 3 | 4 | 12 (High) | Mitigate | HttpOnly SameSite=Strict cookies (NFR-SEC-03); strict CSP without inline scripts or CDNs (NFR-SEC-02); text-only rendering, no dangerouslySetInnerHTML (INV-14); keys non-extractable and memory-only (FR-KEY-06) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-10 | File contents | User loses both password and recovery key and cannot decrypt files | Zero-knowledge design leaves no server-side recovery path | None (inherent to zero-knowledge design) | 3 | 4 | 12 (High) | Accept | Recovery key shown once and confirmed before account creation (FR-KEY-03, FR-AUTH-10); regeneration (FR-KEY-07); Security Center score and warnings (FR-SEC-01) | 2 | 4 | 8 (Medium) | Data owner (user) | Accepted |
| R-11 | Recipient devices | Malware distributed through shared files | Server cannot inspect or scan ciphertext | None on ciphertext | 3 | 4 | 12 (High) | Mitigate / Accept | Magic-byte and extension checks before encryption (FR-FILE-03) and after decryption (FR-FILE-08); executables blocked; Verified Sender badge (FR-SHR-08); scanning impossible by design (D-08) | 2 | 4 | 8 (Medium) | System owner | Partially implemented |
| R-12 | Service availability | Denial of service by flooding sign-in, uploads, links or Quick Share | Single-process service on limited hardware | None | 3 | 3 | 9 (Medium) | Mitigate | In-memory rate limits per bucket (SDS 6.6, D-10); 50 MB file cap and 1 GB quota (FR-FILE-01, D-07); Quick Share 10 MB, 5 uploads/hour/IP, 500 MB total (FR-LNK-06); upload body limits | 2 | 3 | 6 (Medium) | System owner | Partially implemented |
| R-13 | User private keys | Server substitutes a recipient's public key to intercept shared file keys | Public keys are distributed by the server itself | None | 2 | 5 | 10 (High) | Mitigate | Fingerprint shown before first share (FR-SHR-03, FR-KEY-05); trust-on-first-use pinning with red warning on change (D-14) | 2 | 3 | 6 (Medium) | System owner | Implemented |
| R-14 | File keys | Revoked recipient keeps a copy of the file key or plaintext | Revocation cannot erase data already delivered | Access removal | 3 | 3 | 9 (Medium) | Mitigate / Accept | Wrapped key deleted on revoke (FR-SHR-06); key rotation offered for Confidential and Restricted files (FR-SHR-07, D-04, D-20); links revoked on rotation | 3 | 2 | 6 (Medium) | System owner | Partially implemented |
| R-15 | Personal data | E-mail enumeration through the sign-up endpoint | Sign-up must report a duplicate e-mail without e-mail verification | None | 4 | 2 | 8 (Medium) | Accept | Sign-up rate limit 5/hour/IP (SDS 6.3); generic errors and fake salts at login, pre-login and recovery (INV-12, D-09) | 3 | 2 | 6 (Medium) | System owner | Accepted |
| R-16 | Server secrets | Secrets (session, audit or TOTP keys) leaked through the repository | Secrets hard-coded or committed in configuration files | None | 3 | 5 | 15 (High) | Avoid | Environment-only secrets; app refuses to start on missing, short or equal keys (NFR-SEC-04); .env and data/ git-ignored; init-env generator | 1 | 5 | 5 (Medium) | System owner | Implemented |
| R-17 | Source code and dependencies | Exploitation of a vulnerable third-party dependency | Unpinned or unaudited dependencies | None | 3 | 4 | 12 (High) | Mitigate | Pinned lock files, pip-audit and npm audit (NFR-SEC-06); ruff with bandit rules and mypy strict (NFR-MAINT-02); well-known crypto libraries only (NFR-SEC-01) | 2 | 3 | 6 (Medium) | System owner | Implemented |
| R-18 | Personal data | Personal data retained longer than necessary (GDPR Art. 5(1)(e)) | No retention or erasure procedures | None | 3 | 3 | 9 (Medium) | Mitigate | Cleanup job for pending accounts, trash, expired links, sessions and grants (FR-PRV-05); crypto-shredding account deletion (FR-PRV-02); audit retention by export and anchored new chain (D-21) | 2 | 3 | 6 (Medium) | System owner | Partially implemented |
| R-19 | Service availability | Disk failure or corruption loses the database and blobs | Single machine with local storage | None | 2 | 4 | 8 (Medium) | Transfer / Mitigate | Documented backup of the data/ folder; ciphertext and wrapped keys are safe to store with any backup provider (INV-01, NFR-PORT-01) | 2 | 2 | 4 (Low) | System owner | Partially implemented |
| R-20 | File keys | A single insider grants access to a Restricted file alone | One person can approve access to sensitive data | Owner-controlled sharing | 2 | 4 | 8 (Medium) | Mitigate | Shamir 2-of-3 key splitting among three approvers; one-time 24-hour grant; no direct shares or links (FR-APR-01..06, D-16) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-21 | File contents | Modified or injected JavaScript exfiltrates keys or plaintext in the browser | Web-delivered end-to-end encryption trusts the code served by the server | None | 3 | 5 | 15 (High) | Mitigate / Accept | Self-hosted assets only, CSP script-src 'self' and no external CDNs (NFR-SEC-02, INV-14); residual: a fully compromised server could ship modified code | 1 | 5 | 5 (Medium) | System owner | Accepted |
| R-22 | TOTP secrets and backup codes | TOTP secrets or backup codes stolen from a database copy | Second-factor seeds stored in plaintext | None | 3 | 4 | 12 (High) | Mitigate | TOTP secrets encrypted with Fernet under AMANAH_TOTP_KEY held outside the DB; backup codes stored as HMAC-SHA256 (SDS 5.10, NFR-SEC-04); time-step replay guard (FR-AUTH-05) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-23 | Link secrets | Concurrent requests bypass one-time links or download limits | Check-then-update race in counters | Application-level counters | 3 | 3 | 9 (Medium) | Mitigate | SQLite BEGIN IMMEDIATE transactions; counter increment in the same transaction as the decision (SDS 7); audit lock ordering (D-19) | 1 | 3 | 3 (Low) | System owner | Implemented |
| R-24 | File keys | Deleted wrapped keys recovered from free pages of the database file | SQLite leaves deleted rows in free pages | Row deletion | 2 | 4 | 8 (Medium) | Mitigate | PRAGMA secure_delete=ON overwrites deleted content (FR-PRV-02) | 1 | 4 | 4 (Low) | System owner | Implemented |
| R-25 | File names and metadata | Metadata leakage (file sizes, timestamps, sharing relationships) to the operator or a database thief | Server needs sizes, times and access lists to operate | None | 4 | 3 | 12 (High) | Mitigate / Accept | File and folder names, MIME types and sizes inside encrypted metadata (SDS 5.4); random blob names; EXIF stripping (FR-FILE-04); residual: ciphertext size, timestamps and share graph remain visible | 4 | 2 | 8 (Medium) | System owner | Accepted |

*Table 8.5: Risk register (R-01 to R-25)*

Of the 25 risks, 2 are Critical and 15 High before controls; after controls none is High or Critical, 14 are Medium and 11 Low. The total score across all risks falls from 307 to 130. R-21 to R-25 were added to the initial list of twenty during implementation and the internal security review.

## 8.5 Heat maps

The heat maps place each risk ID in a 5 × 5 grid of likelihood (rows) against impact (columns), coloured by band.

![Figure 8.1: Inherent risk heat map](../../deliverables/figures/heatmap-inherent.png)

*Figure 8.1: Inherent risk heat map*

![Figure 8.2: Residual risk heat map](../../deliverables/figures/heatmap-residual.png)

*Figure 8.2: Residual risk heat map*

The inherent map is concentrated in the upper-right (Likely × Major/Severe); the residual map shifts almost every risk to impact 1–3 or likelihood 1–2. The remaining Medium risks with impact 4 or 5 (R-06, R-10, R-11, R-16, R-21) are those where the control lowers likelihood but cannot lower impact, because any realisation would still be serious.

## 8.6 Risk mitigation plan

Every risk rated High or Critical before controls is listed with its controls, where they are implemented, and how they are verified. Backend tests are in `backend/tests/`, Vitest suites in `frontend/src/crypto/__tests__/`, and Playwright tests in `tools/e2e/tests/`. Attack Lab cards (SDS 10, FR-LAB-01) demonstrate the defence live.

| Risk | Inherent → residual | Controls (IDs) | Where implemented | How verified |
| --- | --- | --- | --- | --- |
| R-01 Database breach exposes files | 20 → 4 | Client-side AES-256-GCM, per-file keys, no server keys (INV-01, INV-02, D-01) | `frontend/src/crypto/files.ts`, `aead.ts`; `backend/app/services/storage.py` (random blob names) | `test_upload_stores_only_ciphertext`; Vitest "INV-02: encryptFile round trip and fresh IV each call"; Attack Lab "Insider DB view"; AC-01 |
| R-02 Database breach exposes passwords | 20 → 4 | PBKDF2 600k + HKDF split + Argon2id (INV-07, D-02); password policy (FR-AUTH-01) | `frontend/src/crypto/kdf.ts`; `backend/app/services/passwords.py` | Vitest "INV-07: KEK is non-extractable and independent of the auth key", "FR-AUTH-01: password derivation matches the Python twin", "FR-AUTH-01: browser refuses weak KDF parameters from the server"; `test_password_and_recovery_derivation` |
| R-03 Credential stuffing | 16 → 4 | Mandatory TOTP (INV-08); lockout (FR-AUTH-06); rate limits (SDS 6.6); generic errors (FR-AUTH-07) | `backend/app/routers/auth.py`, `services/signin.py`, `services/totp.py`, `services/ratelimit.py` | `test_register_requires_totp_then_activates`, `test_lockout_after_five_failures`, `test_wrong_totp_codes_count_toward_lockout`, `test_locked_account_gets_no_more_code_guesses`, `test_rate_limit_per_ip`; Playwright sign-up with mandatory TOTP; Attack Lab "Brute-force login"; AC-05, AC-06 |
| R-04 Server-side tampering | 12 → 4 | GCM with AAD (INV-02); ECDSA manifest (FR-FILE-02); browser verification and audited failure (INV-06, D-15) | `frontend/src/crypto/sign.ts`, `files.ts`; `backend/app/services/signatures.py` | Vitest "INV-02: swapping version id in AAD fails", "INV-06: sign/verify"; `test_upload_with_bad_signature_rejected`; Playwright verified download; Attack Lab "Ciphertext tampering", "Forged sender"; AC-03 |
| R-05 Shared link leaked | 16 → 6 | Expiry, limits, one-time, password, revoke (FR-LNK-01/04); no links for Restricted (D-16) | `frontend/src/crypto/links.ts`; `backend/app/routers/links.py`, `routers/public.py`, `services/access.py` | `test_one_time_password_and_expiry`, `test_list_extend_revoke_links`, `test_link_failures_identical`; Playwright password link; Attack Lab "One-time link replay"; AC-08 |
| R-06 Administrator reads files | 15 → 5 | No admin key path (INV-10); metadata-only admin views (FR-ADM-05); truncated lab rows (D-17) | `backend/app/services/access.py`, `routers/admin.py` | `test_admin_gets_404_on_every_content_endpoint`, `test_admin_sees_metadata_only`; Attack Lab "Admin overreach"; AC-07 |
| R-07 Audit log altered | 12 → 6 | HMAC chain, contiguity, verification (INV-09, D-11); append lock (D-19) | `backend/app/services/audit.py`; CLI `amanah verify-audit` | `test_verify_detects_edit`, `test_verify_detects_deletion`, `test_verify_detects_reorder_and_tail_rewrite`, `test_attacker_without_key_cannot_rebuild`; Attack Lab "Audit tampering"; AC-04 |
| R-08 IDOR / broken access control | 16 → 4 | Single access service, 404 on deny (INV-03, INV-05, D-12); session identity (INV-04); fail closed (INV-11) | `backend/app/services/access.py`, `backend/app/deps.py` | `test_access_matrix`, `test_unknown_file_and_anonymous_denied`, `test_old_epoch_share_denied`, `test_restricted_rules`, `test_link_rules` |
| R-09 XSS steals session | 12 → 4 | HttpOnly SameSite cookies (NFR-SEC-03); CSP (NFR-SEC-02); text rendering (INV-14); memory-only keys (FR-KEY-06) | `backend/app/security/headers.py`, `security/cookies.py`, `security/csrf.py`; ESLint rule `react/no-danger` (`frontend/eslint.config.js`) | `test_health_has_security_headers`, `test_csrf_required_and_cookie_flags`; Vitest "INV-01: unlocked private keys are non-extractable"; Attack Lab "Stored XSS" |
| R-10 Lost password and recovery key | 12 → 8 | Recovery key confirmed at sign-up (FR-KEY-03); regeneration (FR-KEY-07); security score (FR-SEC-01) | `frontend/src/crypto/kdf.ts` (recovery derivation); registration and Security Center pages | `test_recovery_resets_password_and_ends_sessions`, `test_recovery_key_regenerate_invalidates_old`; accepted (Section 8.7) |
| R-11 Malware through shared files | 12 → 8 | Type checks before encryption and after decryption (FR-FILE-03/08); Verified Sender (FR-SHR-08) | `frontend/src/crypto/filetype.ts` | Vitest "FR-FILE-03: exe renamed .pdf is blocked", "FR-FILE-03: trailing dots/spaces and script types are blocked"; Attack Lab "Malicious upload"; partly accepted (Section 8.7) |
| R-13 Public key substitution | 10 → 6 | Fingerprint verification and TOFU pinning (FR-SHR-03, FR-KEY-05, D-14) | `frontend/src/crypto/fingerprint.ts`; share modal | Vitest "FR-KEY-05: fingerprint is 10 groups of 4 uppercase hex", "FR-KEY-05: fingerprint matches"; Playwright share flow with fingerprint check |
| R-16 Secrets leaked from repository | 15 → 5 | Environment-only secrets, startup refusal (NFR-SEC-04); `.gitignore` for `.env` and `data/` | `backend/app/config.py`, `backend/app/cli.py` (`init-env`) | `test_refuses_short_secret`, `test_refuses_missing_secret`, `test_refuses_bad_totp_key_and_equal_keys`, `test_init_env_writes_valid_secrets` |
| R-17 Vulnerable dependency | 12 → 6 | Pinned lock files, audits, static analysis (NFR-SEC-06, NFR-MAINT-02) | `backend/uv.lock`, `frontend/package-lock.json`; ruff (bandit `S` rules), mypy strict | `pip-audit` clean; `npm audit`; ruff and mypy clean (test and evaluation chapter) |
| R-21 Modified JavaScript delivery | 15 → 5 | Self-hosted assets, CSP `script-src 'self'`, no CDNs (NFR-SEC-02, INV-14) | `backend/app/security/headers.py`; Vite build with `@fontsource/inter` | `test_health_has_security_headers`; operator compromise accepted (Section 8.7) |
| R-22 TOTP secrets stolen from DB | 12 → 4 | Fernet encryption under an environment key; HMAC backup codes; replay guard (SDS 5.10) | `backend/app/services/totp.py`, `backend/app/config.py` | `test_totp_replay_rejected`, `test_backup_code_single_use`, `test_refuses_bad_totp_key_and_equal_keys` |
| R-25 Metadata leakage | 12 → 8 | Encrypted names, types and sizes (SDS 5.4); random blob names; EXIF stripping (FR-FILE-04) | `frontend/src/crypto/files.ts`, `metadata.ts`; `backend/app/services/storage.py` | Attack Lab "Insider DB view"; Vitest "FR-FILE-04: jpegHasExif finds APP1 Exif"; residual accepted (Section 8.7) |

*Table 8.6: Mitigation plan for High and Critical inherent risks*

Medium inherent risks are also treated: R-12 (rate limits and caps, `test_size_cap_and_quota`), R-14 (rotation, `test_rotation_replaces_keys_atomically`), R-18 (cleanup job and crypto-shredding, `test_cleanup_purges_quick_and_trash`, `test_crypto_shred`), R-19 (documented backups), R-20 (Shamir approvals, `test_two_of_three_approval_flow`), R-23 (`BEGIN IMMEDIATE`, `test_no_lock_inversion_between_sqlite_and_audit`) and R-24 (`secure_delete`, `test_shredded_keys_leave_no_residue_in_db_file`).

## 8.7 Accepted risks

The following residual risks are formally accepted by the System owner. Each acceptance is reviewed at every periodic review (Section 8.8).

| Risk | Residual | Justification |
| --- | --- | --- |
| R-10 Lost password and recovery key | 8 (Medium) | A server-side recovery path would require the server to hold a decryption capability, contradicting INV-01. Loss is confined to one user's own data. Users must confirm they saved the recovery key before the account is created, can regenerate it at any time (FR-KEY-07), and the Security Center flags an unconfirmed key (FR-SEC-01). |
| R-11 Malware through shared files (scanning part) | 8 (Medium) | Server-side scanning is impossible on ciphertext (D-08) and would break zero-knowledge. Browser checks before encryption and after decryption block executables and type mismatches; the Verified Sender badge shows who signed a file. Recipients' endpoint protection is assumed. |
| R-15 E-mail enumeration at sign-up | 6 (Medium) | Without e-mail verification, sign-up must report a duplicate address (D-09). The impact is limited to learning that an address has an account; login, pre-login and recovery do not leak this (INV-12), and sign-up is rate-limited to 5 per hour per IP. |
| R-21 Modified JavaScript from a compromised server | 5 (Medium) | Browser-delivered end-to-end encryption inherently trusts the served code. Third-party injection is prevented by the CSP and self-hosting; an operator-level compromise would require code signing or a native client, which are out of scope and listed as future work. |
| R-25 Metadata leakage | 8 (Medium) | Storage and access control need ciphertext sizes, timestamps and access lists. All content-bearing metadata (names, types, plaintext sizes) is encrypted. Padding and anonymous sharing graphs are future work. |
| D-21 Audit entries not pruned automatically (part of R-18) | 6 (Medium) | FR-PRV-05 sets one-year audit retention, but deleting old entries would break the contiguity check of INV-09 and look exactly like tampering. Retention is performed as an operational procedure: export the log with its head hash, then start a new chain whose first entry anchors the previous head hash (policy P8, Appendix). This is a documented deviation from FR-PRV-05. |

*Table 8.7: Accepted risks*

## 8.8 Monitoring and review

Risk treatment is monitored continuously through the system's own controls and reviewed periodically.

- **Dashboard counters (FR-ADM-01).** The admin dashboard shows failed sign-ins in the last 24 hours, locked accounts, integrity failures, canary alerts, active links, users, files and storage, plus a 7-day sign-in chart. A spike in failed sign-ins or lockouts indicates credential stuffing (R-03); any integrity failure indicates possible tampering (R-04).
- **Alerts.** Canary access raises a high-severity alert (FR-ADM-04, R-06, R-07); sign-in from a new device raises a user alert in the Security Center (FR-AUTH-11, R-03); a changed contact key raises a red fingerprint warning in the browser (D-14, R-13).
- **Audit chain verification.** Administrators verify the chain from the audit page, and `amanah verify-audit` runs the same check from the CLI (FR-AUD-04). The current head hash is recorded at each review so that a rebuild with a stolen audit key (D-11) would be detectable against the recorded value.
- **Dependency and code checks.** `pip-audit`, `npm audit`, ruff with security rules, mypy and the full test suite (107 backend tests, 91 % line coverage) are run before every release (R-17).
- **Periodic review.** The System owner reviews the register at least every three months and after any incident, significant design change or new decision record: ratings are re-scored, accepted risks re-justified, and the heat maps regenerated from `risk-register.json`.

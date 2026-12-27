# 8 Risk Assessment and Risk Register

This chapter applies information security risk management to Amanah in three steps: **analysis** (assets, threats and vulnerabilities), **assessment** (likelihood × impact) and **mitigation** (treatment and residual risk). The method follows NIST SP 800-30 Rev. 1 [1] and ISO/IEC 27005:2022 [14]. Threats are taken from the threat model (Chapter 7); the full register is also provided as `deliverables/Amanah-Risk-Register.xlsx`, built from `docs/reports/risk-register.json`.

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

The assessment covers the Amanah web application as deployed for the course demonstration: the React frontend, the FastAPI backend, the SQLite database `data/amanah.db`, the blob directory `data/blobs/`, the server secrets in the environment, and the administrative CLI. End-user devices are outside the system boundary (Chapter 7, AT7), but the risk of malware reaching them through the system is assessed (R-11). Risks are owned by the **System owner** (the team operating the service: Hasan Anser and Muhammad Abdullah Masood); where only the user can act, such as safekeeping the recovery key, the owner is the **Data owner (user)**.

Context factors: the service runs as a single process on a modest machine (NFR-PERF-01); it processes synthetic data only (INV-15) but is designed as if it held confidential personal and business files subject to the GDPR; and the strongest assumed attacker is one who fully controls the server (Chapter 7, AT5).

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

Table 8.5 is the compact register: inherent and residual likelihood × impact, treatment and the key controls (by requirement, invariant and decision ID). The full register with assets, vulnerabilities, existing controls, owners and status is in Appendix B and in `Amanah-Risk-Register.xlsx`. Verification of each control is listed in Section 8.6.

| ID | Risk | Inherent L×I | Treatment | Key controls (IDs) | Residual L×I |
| --- | --- | --- | --- | --- | --- |
| R-01 | Database and blob breach exposes files | 4×5=20 Critical | Mitigate | Client-side AES-256-GCM, per-file keys, no server keys (INV-01/02, D-01); random blob names | 4×1=4 Low |
| R-02 | Database breach exposes passwords | 4×5=20 Critical | Mitigate | PBKDF2 600k in browser, HKDF split, Argon2id on server (INV-07, D-02); 12+ characters, zxcvbn ≥ 3. The stored value is a hash of a derived login key, which is password-equivalent for sign-in step 1 only (D-23) | 2×2=4 Low |
| R-03 | Account takeover by credential stuffing or guessing | 4×4=16 High | Mitigate | Mandatory TOTP as the main barrier (INV-08); lockout and rate limits slow guessing (FR-AUTH-06, SDS 6.6), with the trade-off that an attacker can lock a victim out for 15 minutes; generic errors; new-device alerts | 1×4=4 Low |
| R-04 | Server-side tampering with stored files | 3×4=12 High | Mitigate | AES-GCM releases no plaintext unless the tag verifies; ECDSA manifest signature checked in the browser (FR-FILE-02/07, INV-06); failures refused and audited (D-15) | 1×4=4 Low |
| R-05 | Share link leaked | 4×4=16 High | Mitigate | Mandatory expiry ≤ 30 days, download limits, one-time, password, revoke (FR-LNK-01/04); no links for Restricted (D-16) | 3×2=6 Medium |
| R-06 | Administrator reads user files | 3×5=15 High | Mitigate | No admin key path (INV-10); metadata-only admin views (FR-ADM-05); truncated lab rows (D-17) | 1×5=5 Medium |
| R-07 | Insider alters audit log | 3×4=12 High | Mitigate | HMAC chain detects edits, deletions and reordering (INV-09, D-11); key outside the DB; head hash recorded; serialised appends (D-19) | 2×3=6 Medium |
| R-08 | IDOR / broken access control | 4×4=16 High | Mitigate | Single access service, 404 on deny (INV-03/05, D-12); identity from session (INV-04); fail closed (INV-11) | 1×4=4 Low |
| R-09 | XSS steals session or keys | 3×4=12 High | Mitigate | React output escaping prevents XSS (INV-14); CSP as defence in depth (NFR-SEC-02); HttpOnly cookies (NFR-SEC-03); non-extractable keys (FR-KEY-06) | 1×4=4 Low |
| R-10 | User loses password and recovery key | 3×4=12 High | Accept | Recovery key confirmed at sign-up (FR-KEY-03); regeneration (FR-KEY-07); Security Center warnings (FR-SEC-01) | 2×4=8 Medium |
| R-11 | Malware shared through the system | 3×4=12 High | Mitigate / Accept | File-type allowlist with signature checks before encryption and after decryption (FR-FILE-03/08, D-22); Verified Sender badge; hygiene only, scanning impossible (D-08) | 2×4=8 Medium |
| R-12 | Denial of service | 3×3=9 Medium | Mitigate | Rate limits (D-10); 50 MB cap, 1 GB quota (D-07); Quick Share caps (FR-LNK-06); body limits | 2×3=6 Medium |
| R-13 | Public key substitution | 2×5=10 High | Mitigate | Fingerprint before first share; trust-on-first-use pinning with warning on change (FR-SHR-03, D-14) | 2×3=6 Medium |
| R-14 | Revoked recipient keeps file copy | 3×3=9 Medium | Mitigate / Accept | Wrapped key deleted on revoke; key rotation (FR-SHR-06/07, D-20); downloaded copies cannot be recalled | 3×2=6 Medium |
| R-15 | Email enumeration at sign-up | 4×2=8 Medium | Accept | Sign-up rate limit; no enumeration at login, pre-login and recovery (INV-12, D-09) | 3×2=6 Medium |
| R-16 | Secrets leaked from repository | 3×5=15 High | Avoid | Environment-only secrets; startup refusal on missing, short or equal keys (NFR-SEC-04); `.env` and `data/` ignored | 1×5=5 Medium |
| R-17 | Vulnerable dependency | 3×4=12 High | Mitigate | Lock files, pip-audit, npm audit (NFR-SEC-06); ruff with bandit rules, mypy strict | 2×3=6 Medium |
| R-18 | Personal data kept too long | 3×3=9 Medium | Mitigate | Cleanup job (FR-PRV-05); crypto-shredding (FR-PRV-02); audit retention by export procedure (D-21, partial) | 2×3=6 Medium |
| R-19 | Disk failure loses data | 2×4=8 Medium | Transfer / Mitigate | Documented backup of `data/`; ciphertext safe to store with any backup provider | 2×2=4 Low |
| R-20 | Single insider opens a Restricted file | 2×4=8 Medium | Mitigate | Shamir 2-of-3; one-time 24-hour grant; no shares or links (FR-APR-01..06, D-16) | 1×4=4 Low |
| R-21 | Modified JavaScript exfiltrates keys | 3×5=15 High | Mitigate / Accept | Self-hosted assets, CSP `script-src 'self'`, no CDNs; a fully compromised server could still ship modified code | 1×5=5 Medium |
| R-22 | TOTP secrets stolen from a database copy | 3×4=12 High | Mitigate | Fernet encryption under an environment key; HMAC backup codes; replay guard (SDS 5.10) | 1×4=4 Low |
| R-23 | Concurrent requests bypass one-time links or limits | 3×3=9 Medium | Mitigate | `BEGIN IMMEDIATE`; counter updated in the decision transaction (SDS 7, D-19) | 1×3=3 Low |
| R-24 | Deleted keys recovered from DB free pages | 2×4=8 Medium | Mitigate | `PRAGMA secure_delete=ON` (FR-PRV-02) | 1×4=4 Low |
| R-25 | Metadata leakage (sizes, times, sharing graph) | 4×3=12 High | Mitigate / Accept | Names, types and sizes inside encrypted metadata (SDS 5.4); random blob names; metadata stripping (FR-FILE-04) | 4×2=8 Medium |

*Table 8.5: Risk register (R-01 to R-25), compact form.*

Of the 25 risks, 2 are Critical and 15 High before controls; after controls none is High or Critical, 14 are Medium and 11 Low. The total score across all risks falls from 307 to 130. R-21 to R-25 were added to the initial twenty during implementation and the internal reviews. The scores are the team's qualitative judgement using the scales above, not measured probabilities.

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
| R-09 XSS steals session | 12 → 4 | React escaping prevents XSS (INV-14); CSP as defence in depth (NFR-SEC-02); HttpOnly SameSite cookies (NFR-SEC-03); memory-only keys (FR-KEY-06) | `backend/app/security/headers.py`, `security/cookies.py`, `security/csrf.py`; ESLint rule `react/no-danger` (`frontend/eslint.config.js`) | `test_health_has_security_headers`, `test_csrf_required_and_cookie_flags`; Vitest "INV-01: unlocked private keys are non-extractable"; Attack Lab "Stored XSS" |
| R-10 Lost password and recovery key | 12 → 8 | Recovery key confirmed at sign-up (FR-KEY-03); regeneration (FR-KEY-07); security score (FR-SEC-01) | `frontend/src/crypto/kdf.ts` (recovery derivation); registration and Security Center pages | `test_recovery_resets_password_and_ends_sessions`, `test_recovery_key_regenerate_invalidates_old`; accepted (Section 8.7) |
| R-11 Malware through shared files | 12 → 8 | File-type allowlist with signature checks before encryption and after decryption (FR-FILE-03/08, D-22); Verified Sender (FR-SHR-08) | `frontend/src/crypto/filetype.ts` | `files-lab.test.ts` allowlist tests (every allowed type accepted with a valid signature and refused with a mismatched one; every refused type refused even when renamed); Attack Lab "Malicious upload"; partly accepted (Section 8.7) |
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
| R-11 Malware through shared files (scanning part) | 8 (Medium) | Server-side scanning is impossible on ciphertext (D-08) and would break zero-knowledge. The browser's file-type allowlist (D-22) refuses unlisted types, signature mismatches, executables, scripts and macro Office files before encryption and after decryption. This is hygiene that reduces casual abuse, not malware protection: a harmful file of an allowed type passes, and a modified client can skip the upload check. Recipients' endpoint protection is assumed. |
| R-15 E-mail enumeration at sign-up | 6 (Medium) | Without e-mail verification, sign-up must report a duplicate address (D-09). The impact is limited to learning that an address has an account; login, pre-login and recovery do not leak this (INV-12), and sign-up is rate-limited to 5 per hour per IP. |
| R-21 Modified JavaScript from a compromised server | 5 (Medium) | Browser-delivered end-to-end encryption inherently trusts the served code. Third-party injection is made much harder by self-hosting and the CSP; an operator-level compromise would require code signing or a native client, which are out of scope and listed as future work. |
| R-25 Metadata leakage | 8 (Medium) | Storage and access control need ciphertext sizes, timestamps and access lists. All content-bearing metadata (names, types, plaintext sizes) is encrypted. Padding and anonymous sharing graphs are future work. |
| D-21 Audit entries not pruned automatically (part of R-18) | 6 (Medium) | FR-PRV-05 sets one-year audit retention, but deleting old entries would break the contiguity check of INV-09 and look exactly like tampering. Retention is performed as an operational procedure: export the log with its head hash, then start a new chain whose first entry anchors the previous head hash (policy P8, Appendix). This is a documented deviation from FR-PRV-05. |

*Table 8.7: Accepted risks*

## 8.8 Monitoring and review

Risk treatment is monitored continuously through the system's own controls and reviewed periodically.

- **Dashboard counters (FR-ADM-01).** The admin dashboard shows failed sign-ins in the last 24 hours, locked accounts, integrity failures, canary alerts, active links, users, files and storage, plus a 7-day sign-in chart. A spike in failed sign-ins or lockouts indicates credential stuffing (R-03); any integrity failure indicates possible tampering (R-04).
- **Alerts.** Canary access raises a high-severity alert (FR-ADM-04, R-06, R-07); sign-in from a new device raises a user alert in the Security Center (FR-AUTH-11, R-03); a changed contact key raises a red fingerprint warning in the browser (D-14, R-13).
- **Audit chain verification.** Administrators verify the chain from the audit page, and `amanah verify-audit` runs the same check from the CLI (FR-AUD-04). The current head hash is recorded at each review so that a rebuild by someone holding both the database and the audit key (D-11) would be detectable against the recorded value.
- **Dependency and code checks.** `pip-audit`, `npm audit`, ruff with security rules, mypy and the full test suites (108 backend tests with 91% line coverage, 85 frontend unit tests, 8 end-to-end tests) are run before every release (R-17).
- **Periodic review.** The System owner reviews the register at least every three months and after any incident, significant design change or new decision record: ratings are re-scored, accepted risks re-justified, and the heat maps rebuilt from `risk-register.json`.

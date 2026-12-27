# 9 Software Security

This chapter describes how Amanah was developed securely and how it addresses the OWASP Top 10 (2021) [10], using the OWASP ASVS [11] as a checklist. It lists the HTTP security headers, static analysis and dependency audit results, the input validation strategy, and the findings of the internal reviews with their fixes. Every claim refers to a requirement, invariant or decision identifier, to a named test, or to an Attack Lab card (SDS 10).

## 9.1 Secure development approach

The project followed a requirements-first, defence-in-depth process.

1. **Invariants before code.** The SRS fixes fifteen security invariants (INV-01 to INV-15) that hold regardless of feature. Examples are zero-knowledge storage (INV-01), identity only from the session (INV-04), server-side authorisation (INV-05), mandatory 2FA (INV-08), fail-closed behaviour (INV-11) and ORM-only data access (INV-13). A change that breaks an invariant is treated as a defect even if all tests pass.
2. **Threat model first.** The STRIDE analysis (Chapter 7) was written before implementation, and each threat names the requirement that mitigates it. The risk register (Chapter 8) links each risk to its controls and to the evidence that verifies them.
3. **Fixed cryptographic formats.** All algorithms, parameters, labels and byte layouts are specified once in SDS section 5. Known-answer vectors in `backend/tests/fixtures/vectors.json` are checked by both `tests/test_formats.py` (pytest) and `frontend/src/crypto/__tests__/vectors.test.ts` (Vitest), so the browser and the server cannot drift apart (T-FMT).
4. **One decision point for permissions.** Every authorisation decision is made by `require()` in `backend/app/services/access.py` (SDS 7). Routers never contain permission logic, and denial always yields 404, never 403 (D-12).
5. **Tests per requirement.** Each pytest test carries a `@pytest.mark.covers(...)` marker naming the FR, NFR or INV identifiers it verifies, and Vitest test names begin with the identifier. A small script collects these markers into a traceability table (Chapter 11).
6. **Automated quality gates.** `ruff` with the flake8-bandit (`S`) security rules, `mypy --strict`, ESLint with `react/no-danger`, and `tsc` in strict mode run before every commit, alongside the test suites. Dependency audits (`pip-audit`, `npm audit`) are run at each phase.
7. **Internal review rounds.** After the core features were complete, three internal reviews (backend, frontend and cryptography) examined the code against the invariants. They found 31 issues, all fixed with regression tests (section 9.6).
8. **Secrets discipline.** Secrets are read only from the environment; `backend/app/config.py` refuses to start if any secret is missing, shorter than 32 bytes, or if the audit key equals the general secret key (NFR-SEC-04). `.env`, `data/` and demo credentials are excluded from version control.

## 9.2 OWASP Top 10 (2021)

Table 9.1 maps each OWASP Top 10 category to the corresponding controls, the code that implements them and the evidence that verifies them. Test names are given as `file::function` relative to `backend/`.

| Category | How Amanah addresses it | Where in code | Evidence |
| --- | --- | --- | --- |
| **A01 Broken Access Control** | Single access service decides every permission; denial returns 404 (D-12); identity only from the session (INV-04); admins hold no keys (INV-10); Restricted rules enforced for the owner too (D-16); double-submit CSRF token plus `SameSite=Strict` cookies (NFR-SEC-03); one-time links and download limits updated atomically | `app/services/access.py`, `app/deps.py`, `app/security/csrf.py`, `app/db.py` (`BEGIN IMMEDIATE`) | `tests/test_access.py::test_access_matrix`, `test_admin_gets_404_on_every_content_endpoint`, `test_restricted_rules`, `test_link_rules`; `tests/test_account.py::test_cannot_revoke_someone_elses_session`; `tests/test_auth.py::test_csrf_required_and_cookie_flags`; Attack Lab "Admin overreach", "One-time link replay" |
| **A02 Cryptographic Failures** | Client-side AES-256-GCM with per-file keys and fresh IVs (INV-02); RSA-OAEP-3072, ECDSA P-256; PBKDF2-600k plus Argon2id (INV-07); no plaintext, keys or passwords reach the server (INV-01); browser refuses weak KDF parameters; `Cache-Control: no-store` on API responses | `frontend/src/crypto/*.ts`, `app/services/passwords.py`, `app/services/signatures.py`, `app/security/headers.py` | `tests/test_files.py::test_upload_stores_only_ciphertext`; `tests/test_formats.py::test_file_and_wrap`; Vitest `vectors.test.ts`, `review.test.ts`; Attack Lab "Insider database view" |
| **A03 Injection** | Parameterised queries through the SQLAlchemy ORM prevent SQL injection; the code contains no raw SQL outside migrations (INV-13, checked by code search); Pydantic schemas with types, lengths and patterns (NFR-SEC-05); React's output escaping prevents XSS, with no `dangerouslySetInnerHTML` (INV-14); strict CSP without inline script as defence in depth | `app/models/`, `app/schemas/`, `app/security/headers.py`, ESLint config | `tests/test_files.py::test_upload_validation`; `tests/test_auth.py::test_register_rejects_duplicate_and_bad_input`; Attack Lab "SQL injection", "Stored XSS" |
| **A04 Insecure Design** | Threat model and invariants before code; zero-knowledge architecture (D-01); fail-closed defaults (INV-11), including a file-type allowlist instead of a blocklist (D-22); mandatory 2FA by design (INV-08); 2-of-3 approvals for Restricted files (FR-APR-01); key rotation on revoke (FR-SHR-07) | SRS 3, SDS 1, `app/services/access.py`, `app/services/restricted.py` | `tests/test_restricted.py::test_two_of_three_approval_flow`, `test_two_denials_close`; `tests/test_access.py::test_unknown_file_and_anonymous_denied` |
| **A05 Security Misconfiguration** | Security headers on every response (NFR-SEC-02); startup refuses missing, weak or equal secrets (NFR-SEC-04); OpenAPI and docs endpoints disabled; unknown routes and wrong methods return a generic 404; demo features return 404 unless `AMANAH_DEMO_MODE=true` | `app/security/headers.py`, `app/config.py`, `app/main.py`, `app/errors.py`, `app/deps.py` | `tests/test_skeleton.py::test_health_has_security_headers`, `test_hsts_when_https`, `test_refuses_short_secret`, `test_refuses_missing_secret`, `test_refuses_bad_totp_key_and_equal_keys`, `test_unknown_api_route_is_generic_404`; `tests/test_lab.py::test_lab_hidden_without_demo_mode` |
| **A06 Vulnerable and Outdated Components** | Dependencies pinned by `uv.lock` and `package-lock.json` (NFR-SEC-06); `pip-audit` and `npm audit` run; minimal dependency set; no CDN-loaded code | `backend/pyproject.toml`, `backend/uv.lock`, `frontend/package-lock.json` | Section 9.4 audit results |
| **A07 Identification and Authentication Failures** | Mandatory TOTP before any session (INV-08, FR-AUTH-05) as the main barrier; lockout after 5 failures for 15 minutes, including code guesses (FR-AUTH-06), and per-IP and per-email rate limits slow guessing (trade-off: a victim can be locked out temporarily); the derived auth key is stored only as Argon2id and is password-equivalent for step 1 only (D-23); generic errors and fake salts (INV-12); TOTP replay guard; single-use backup codes; idle (15 min) and absolute (12 h) expiry; session rotation on sign-in and password change; revocable opaque sessions (D-06) | `app/routers/auth.py`, `app/services/signin.py`, `app/services/sessions.py`, `app/services/totp.py`, `app/services/ratelimit.py` | `tests/test_auth.py::test_register_requires_totp_then_activates`, `test_lockout_after_five_failures`, `test_wrong_totp_codes_count_toward_lockout`, `test_totp_replay_rejected`, `test_backup_code_single_use`, `test_idle_and_absolute_expiry`, `test_logout_revokes_session_and_replay_fails`; `tests/test_review_fixes.py::test_locked_account_gets_no_more_code_guesses`; Attack Lab "Brute-force sign-in", "Session replay" |
| **A08 Software and Data Integrity Failures** | Every upload signed with ECDSA over a manifest of ciphertext hashes; server verifies on upload, browser verifies on download, and AES-GCM releases no plaintext unless its tag verifies (FR-FILE-02/07, INV-06); integrity failures audited; lock files pin dependency hashes; same-origin scripts only | `app/services/signatures.py`, `frontend/src/crypto/sign.ts`, `frontend/src/files/download.ts` | `tests/test_files.py::test_upload_with_bad_signature_rejected`, `test_rename_resigned`; `tests/test_review_fixes.py::test_integrity_report_after_last_download`; Attack Lab "Ciphertext tampering", "Forged sender" |
| **A09 Security Logging and Monitoring Failures** | HMAC-SHA256 hash-chained audit log with contiguous sequence numbers, which detects edits and deletions as long as the audit key stays outside the database (INV-09, D-11); admin and CLI verification naming the first broken entry (FR-AUD-04); new-device, integrity and canary alerts (FR-AUTH-11, FR-ADM-04); secrets never written to `details` (FR-AUD-06) | `app/services/audit.py`, `app/routers/admin.py`, `app/cli.py` | `tests/test_audit.py::test_verify_detects_edit`, `test_verify_detects_deletion`, `test_verify_detects_reorder_and_tail_rewrite`, `test_attacker_without_key_cannot_rebuild`, `test_details_never_hold_secrets`; `tests/test_admin.py::test_canary_alerts_on_access`; Attack Lab "Audit log tampering" |
| **A10 Server-Side Request Forgery** | The server never fetches user-supplied URLs; it makes no outbound HTTP requests at all. The browser's `connect-src 'self'` limits client requests to the application origin | Architecture (SDS 2); `app/security/headers.py` | Design review: no HTTP client library is imported by `backend/app/` |

*Table 9.1: OWASP Top 10 (2021) coverage.*

## 9.3 Security headers

`SecurityHeadersMiddleware` in `backend/app/security/headers.py` adds the headers below to every response, including error responses such as CSRF rejections, because it is registered as the outermost middleware in `app/main.py`. Their presence is tested by `tests/test_skeleton.py::test_health_has_security_headers` and `test_hsts_when_https`.

| Header | Value | Purpose |
| --- | --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` | No inline or third-party script; `data:`/`blob:` images only for client-side QR codes and the Crypto Lab image demo; no plugins; no framing. Defence in depth behind React's escaping (INV-14, NFR-SEC-02) |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME sniffing of downloaded ciphertext or JSON as script |
| `Referrer-Policy` | `no-referrer` | Page URLs are never sent to other sites |
| `X-Frame-Options` | `DENY` | Clickjacking protection for older browsers (complements `frame-ancestors`) |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Disables powerful browser features the application does not need |
| `Cross-Origin-Opener-Policy` | `same-origin` | Isolates the browsing context from cross-origin windows |
| `Cross-Origin-Resource-Policy` | `same-origin` | Other origins cannot embed Amanah responses |
| `Cache-Control` | `no-store` (all `/api` responses) | Wrapped keys, encrypted metadata and personal data are never cached |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (only when `AMANAH_HTTPS=true`) | Forces HTTPS for one year |

*Table 9.2: HTTP security headers.*

The end-to-end tests run the full application in Microsoft Edge and assert that no Content Security Policy violation is reported in the console during sign-up, upload, sharing, link opening and Quick Share. This confirms that the policy is strict without breaking functionality.

Cookies complement the headers (SDS 6.1, NFR-SEC-03): the session, challenge and device cookies are `HttpOnly` and `SameSite=Strict`, and all cookies are `Secure` when HTTPS is enabled. Only the CSRF cookie is readable by script, by design, because the frontend must copy it into the `X-CSRF-Token` header (`tests/test_auth.py::test_csrf_required_and_cookie_flags`).

## 9.4 Static analysis and dependency audits

| Tool | Scope | Configuration | Result |
| --- | --- | --- | --- |
| `ruff check` | `backend/` | Rule sets E, F, W, I, B, UP, **S (flake8-bandit)**, SIM, RUF | No findings |
| `ruff format --check` | `backend/` | Default style | Clean |
| `mypy` | `backend/app` | `strict = true` | No errors |
| `pip-audit` | Backend dependencies | PyPI advisory database | No known vulnerabilities |
| ESLint | `frontend/` | typescript-eslint, react-hooks, **`react/no-danger`** | No findings |
| `tsc -b` | `frontend/` | `strict` mode | No errors |
| `npm audit` | Frontend dependencies | npm advisory database | 0 vulnerabilities (after upgrading `react-router` to v7, see below) |

*Table 9.3: Static analysis and dependency audit results.*

The bandit rules in `ruff` flag issues such as hard-coded secrets, use of `random` for security purposes, unsafe deserialisation, `assert` used for control flow and shell injection. Rule exclusions are confined to the test directory, where `assert` statements and fixed test passwords are expected. In application code the only inline suppressions are of S101 on `assert` statements that narrow types after `require()` has already denied the request; they are never the protection themselves, since `require()` raises `NotFound` first (SDS 7). `mypy --strict` ensures that every function is fully typed, which prevents a class of errors where, for example, an optional user is passed to a function that requires one.

**Resolved finding: react-router 6.x.** An early `npm audit` run reported advisories affecting `react-router` 6.x (open redirect and regular-expression denial of service in route matching). Although Amanah's routes are static and no route uses a user-controlled redirect target, the dependency was upgraded to React Router v7; the end-to-end suite was re-run on the upgraded build and passed, and `npm audit` now reports 0 vulnerabilities (NFR-SEC-06, risk R-17).

## 9.5 Input validation strategy

Every request body is validated by a Pydantic v2 model before any business logic runs (NFR-SEC-05). The strategy has five layers.

1. **Unknown fields are rejected.** All request models inherit from `Strict`, which sets `extra="forbid"` (`backend/app/schemas/common.py`). This makes it impossible to smuggle an `owner_id` or `user_id` field into a request; combined with INV-04, the acting user always comes from the session (`tests/test_auth.py::test_register_rejects_duplicate_and_bad_input`, `tests/test_files.py::test_upload_validation`).
2. **Binary fields have exact lengths.** Base64url fields use annotated types that check the alphabet, a maximum length, and, where the size is fixed, the exact decoded length: `Iv` must decode to 12 bytes, `Salt16` to 16, `Key32` and `Sha256B64` to 32, `Signature` to 64 (raw `r‖s`) and `Wrapped384` to 384 (RSA-OAEP-3072 output). Malformed cryptographic material is therefore refused at the boundary (`tests/test_sharing.py::test_share_validation`).
3. **Identifiers are canonical.** Client-chosen identifiers must be lowercase UUIDv4 strings (D-13); emails are normalised and length-limited. Login and pre-login accept any email text so that a malformed address receives the same generic answer as an unknown one (INV-12).
4. **Bodies are bounded before they are read.** `BodySizeMiddleware` (`backend/app/security/limits.py`) rejects any request whose `Content-Length` exceeds its route's limit with 413 before the body is read: 256 KiB for ordinary endpoints, the file cap plus 1 MiB of framing for uploads, 10 MiB plus framing for Quick Share, and four times the upload limit for key rotation. Chunked requests without a length are refused with 411. Blob storage additionally enforces the cap while streaming and checks the user quota (`tests/test_files.py::test_size_cap_and_quota`).
5. **Errors never echo values.** The validation error handler in `backend/app/errors.py` returns only the names of the offending fields ("Invalid request: check wrapped_key."), never the submitted values, which could be secrets. Unexpected exceptions are logged by type only and answered with a generic 500 (INV-11), and database integrity errors become a generic 409.

Untrusted text that must be stored (approval reasons, user names) is length-limited on input and rendered strictly as text on output (INV-14). Decrypted file names are untrusted too, since another user chose them; the Attack Lab "Stored XSS" card uploads a file named `<img src=x onerror=alert(1)>` and shows that it renders as literal text.

## 9.6 Internal reviews

After the feature phases, three internal reviews checked the code against the invariants and the OWASP categories: backend (10 findings), frontend (14) and cryptography (7). All 31 findings were fixed and covered by regression tests (`backend/tests/test_review_fixes.py`, frontend tests named after the review items). Table 9.4 lists representative findings.

| # | Finding | Risk | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Lockout was not enforced on session-protected code checks (for example, password change or account deletion), allowing unlimited TOTP guesses by a holder of a stolen session | A07 | All code checks go through the same lockout counter; locked accounts receive no further guesses (FR-AUTH-06) | `test_locked_account_gets_no_more_code_guesses` |
| 2 | Check-then-update race on one-time links and download limits: two concurrent downloads could both pass the check | A01 | Counting transactions start with SQLite `BEGIN IMMEDIATE`, taking the write lock before the check (INV-03) | `app/db.py`; `tests/test_sharing.py::test_one_time_password_and_expiry` |
| 3 | Lock-order deadlock between the audit lock and the database write lock | Availability | Fixed lock order and audit lock held until the transaction ends (D-19) | `test_no_lock_inversion_between_sqlite_and_audit` |
| 4 | Canary probes by users without access were not recorded, because the denial occurred before the canary check | A09 | Canary access attempts are recorded and alerted before the access decision (FR-ADM-04) | `test_canary_probe_by_outsider_is_recorded` |
| 5 | Integrity reports were refused after a share's last download, so the final tampered download could not be reported | A09 | Integrity reports require access proof but not remaining downloads (INV-06, D-15) | `test_integrity_report_after_last_download` |
| 6 | Deleted wrapped keys remained in free pages of the SQLite file after crypto-shredding | A02 | `PRAGMA secure_delete=ON` zeroes freed pages (FR-PRV-02) | `test_shredded_keys_leave_no_residue_in_db_file` |
| 7 | An owner could share a Restricted file directly with a person, bypassing approvals | A01 | Restricted rule moved into `access.py` before the owner shortcut (D-16, FR-APR-02) | `tests/test_access.py::test_restricted_rules` |
| 8 | The browser trusted server-supplied KDF parameters, allowing a malicious server to weaken password stretching | A02 | Browser refuses fewer than 600 000 iterations or a non-16-byte salt (FR-AUTH-01) | Vitest "FR-AUTH-01: browser refuses weak KDF parameters from the server" |
| 9 | AES-GCM decryption accepted IVs of any length | A02 | Decryption rejects any IV that is not 12 bytes (INV-02) | Vitest "INV-02: decrypt rejects a non-12-byte IV and a tampered tag" |
| 10 | PDF metadata stripping removed only the reference to the Info dictionary, leaving its contents in the file | Privacy | The Info dictionary contents are fully blanked, preserving byte length (FR-FILE-04) | Vitest "FR-FILE-04: PDF Info dictionary contents are removed, length kept" |
| 11 | The executable-extension check could be bypassed with trailing dots or spaces (`run.bat.`), which Windows strips on save; more generally, a blocklist fails open for unlisted types | A04 | Names are NFKC-normalised and trailing dots and spaces removed; the blocklist was replaced by an allowlist with signature checks (FR-FILE-03, D-22) | Vitest "FR-FILE-03: trailing dots/spaces and script types are blocked"; `files-lab.test.ts` allowlist tests |

*Table 9.4: Representative review findings and fixes.*

All findings were fixed before the final release, and the full test suites, linters and type checkers passed after each fix. The review process itself is evidence for the secure development policy (Appendix A) and is summarised again in Chapter 11.

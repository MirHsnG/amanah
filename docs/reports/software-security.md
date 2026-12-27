# 9 Software Security

Development was requirements-first: invariants and the threat model before code, one access-control decision point, fixed crypto formats with shared known-answer vectors, tests tagged with requirement IDs, and gates (ruff with bandit `S` rules, mypy strict, ESLint `react/no-danger`, `tsc` strict) on every commit. Table 9.1 maps the OWASP Top 10 (2021) [22], using ASVS 4.0 [23] as a checklist.

| Category | Controls | Evidence |
| --- | --- | --- |
| A01 Broken Access Control | `services/access.py` decides all; 404 on deny; session identity; admins hold no keys; CSRF token; atomic counters | `test_access_matrix`; Attack Lab "Admin overreach" |
| A02 Cryptographic Failures | Client-side AES-256-GCM, RSA-OAEP-3072, ECDSA P-256, PBKDF2 + Argon2id; weak KDF parameters refused; `Cache-Control: no-store` | `test_upload_stores_only_ciphertext`; shared vectors |
| A03 Injection | Parameterised queries through the ORM prevent SQL injection; no raw SQL outside migrations (checked); Pydantic validation; React's output escaping prevents XSS, CSP is defence in depth | Attack Lab "SQL injection", "Stored XSS" |
| A04 Insecure Design | Zero-knowledge architecture; fail closed; allowlist not blocklist; 2-of-3 approvals | `test_two_of_three_approval_flow` |
| A05 Security Misconfiguration | Security headers; startup refuses missing or weak secrets; API docs disabled; demo features off by default | `test_health_has_security_headers`, `test_refuses_short_secret` |
| A06 Vulnerable Components | Lock files; pip-audit and npm audit clean; no CDN code | Section 11.1 |
| A07 Authentication Failures | Mandatory TOTP; lockout and rate limits slow guessing; TOTP replay guard; revocable sessions | `test_lockout_after_five_failures`, `test_totp_replay_rejected` |
| A08 Integrity Failures | ECDSA-signed manifests verified on upload and download; pinned dependencies | `test_upload_with_bad_signature_rejected`; "Ciphertext tampering" |
| A09 Logging Failures | HMAC-chained audit log detects edits and deletions; alerts; no secrets in entries | `test_verify_detects_edit`, `test_details_never_hold_secrets` |
| A10 SSRF | Server makes no outbound HTTP requests; `connect-src 'self'` | Design review |

*Table 9.1: OWASP Top 10 (2021) coverage.*

**Headers** (every response): CSP `default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, restrictive `Permissions-Policy`, COOP/CORP `same-origin`, and HSTS when HTTPS is enabled. End-to-end tests assert no CSP violations.

**Input validation.** Pydantic models reject unknown fields (`extra="forbid"`), so no `user_id` can be smuggled in; binary fields must decode to exact lengths (IV 12, salt 16, signature 64, wrapped key 384 bytes); bodies are size-checked before reading; errors name fields but never echo values.

**Internal reviews.** Backend, frontend and cryptography reviews found 31 issues (10, 14 and 7), all fixed with regression tests; examples are lockout missing on session-protected code checks, a race on one-time links (fixed with `BEGIN IMMEDIATE`), deleted keys left in SQLite free pages (fixed with `secure_delete`) and trust in server-supplied KDF parameters.

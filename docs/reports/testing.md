# 11 Testing and Evaluation

All numbers come from real runs on 27 December 2026 on the development laptop (Intel i7-6600U, 2 cores, 8 GB RAM, Windows 10, Microsoft Edge). Backend tests use pytest with FastAPI `TestClient`, a temporary database per test and an injected clock; frontend units use Vitest with Web Crypto; end-to-end tests use Playwright in Edge.

## 11.1 Results

| Kind | Result | Coverage / note |
| --- | --- | --- |
| Backend unit, API and security tests | **108 passed, 0 failed** | **91%** lines (3,591 statements, 323 missed) |
| Frontend unit tests (14 files) | **85 passed, 0 failed** | Crypto module **93.8%** lines; 77.3% overall |
| End-to-end (Playwright, Edge) | **8 passed, 0 failed** | Sign-up, sharing, links, Quick Share, Attack Lab, tamper, Restricted |
| Attack simulations | **12 of 12 blocked or detected** | 10 automated, 2 by dedicated tests |
| Static analysis and audits | ruff, mypy strict (59 files), ESLint, `tsc`: clean | pip-audit: none; npm audit: 0 |

*Table 11.1: Test results.*

Coverage shows how much code the tests ran; security evidence comes from the attack simulations and access-control tests.

<!-- TRACEABILITY TABLE -->

## 11.2 Acceptance checks and Attack Lab

All ten acceptance checks pass: ciphertext-only storage (AC-01), end-to-end sharing (AC-02), tamper detection (AC-03), audit verification (AC-04), lockout (AC-05), mandatory TOTP (AC-06), no admin content path (AC-07), revocation and expiry (AC-08), crypto-shredding (AC-09) and all Attack Lab cards blocked (AC-10).

| # | Attack | Outcome | Evidence |
| --- | --- | --- | --- |
| 1 | Ciphertext tampering | Tag and hash fail; download refused, logged | E2E AC-03 |
| 2 | Forged sender | Signature fails; "Unverified sender" | `test_seed_and_lab` |
| 3 | Brute-force sign-in | Lockout after 5, then 429 | `test_lockout_after_five_failures` |
| 4 | Session replay after sign-out | 401, session revoked | `test_logout_revokes_session_and_replay_fails` |
| 5 | One-time link replay | Generic 404 | `test_one_time_password_and_expiry` |
| 6 | SQL injection | Treated as data; generic 401/404 | `test_generic_errors_and_fake_salt` |
| 7 | Stored XSS file name | Rendered as text | `components.test.tsx` |
| 8 | `.exe` renamed `.pdf` | Refused by allowlist | `files-lab.test.ts` |
| 9 | Insider database view | Only ciphertext, hashes, wrapped keys | `test_upload_stores_only_ciphertext` |
| 10 | Audit log tampering | Edited entry reported | `test_verify_detects_edit` |
| 11 | Link guessing | Identical 404s, then 429 | `test_link_guessing_rate_limited` |
| 12 | Admin overreach | 404 | `test_admin_gets_404_on_every_content_endpoint` |

*Table 11.2: Attack Lab results; all 12 passed (blocked or detected).*

These simulations show that the listed attacks are blocked or detected, not that no other attack exists; card 8 shows type hygiene, not malware protection.

![Figure 11.1: Download blocked by the integrity check](../../deliverables/figures/integrity-blocked.png)

*Figure 11.1: A tampered file refused by the browser's integrity check (AC-03).*

## 11.3 Performance

Encrypt, sign and upload medians: 1 MB **0.37 s**, 10 MB **3.4 s** (target < 5 s, NFR-PERF-02, met), 50 MB **17.7 s**. Idle backend memory: **93 MB** working set (target < 200 MB, NFR-PERF-01, met).

# 11 Testing and Evaluation

This chapter describes how Amanah was tested and reports the results by kind: unit tests, integration (API) tests, security and attack simulations, and end-to-end tests. It then gives requirement traceability, the acceptance checks, the Attack Lab results, performance and the internal reviews. Every number comes from real runs on the development laptop (Intel i7-6600U, 2 cores, 8 GB RAM, Windows 10, Microsoft Edge) on 27 December 2026, recorded with the command used in `docs/reports/metrics.md`.

## 11.1 Strategy and tools

Testing follows the requirements: every invariant and functional requirement is checked by at least one automated test, and the most important properties are also shown in the Attack Lab.

| Kind | Tool | Scope |
| --- | --- | --- |
| Unit (frontend) | Vitest with jsdom and Web Crypto | Every function in `frontend/src/crypto/`: round trips, wrong key fails, tampering fails, Shamir properties, file-type allowlist and metadata checks; file workflow helpers |
| Unit and integration (backend) | pytest with FastAPI `TestClient`, a temporary database and blob folder per test, and an injected clock | Every API group: authentication, sessions, access control, files, sharing, links, approvals, audit, privacy, admin, Attack Lab, configuration |
| Cross-language formats | pytest `test_formats.py` and Vitest `vectors.test.ts` over shared known-answer vectors | Key derivation, manifest bytes, signatures, fingerprints, file encryption, key wrapping, link tokens (T-FMT) |
| Security simulations | Attack Lab (browser), access-control matrix tests, dedicated attack tests | Twelve attacks (Section 11.5); every row of the access rules and its negatives |
| End-to-end | Playwright in Microsoft Edge (`tools/e2e/`) | Complete journeys through the built application, with console checks for CSP violations |
| Static analysis | ruff (with flake8-bandit `S` rules), mypy strict, ESLint (`react/no-danger`), `tsc` strict, pip-audit, npm audit | Code quality, security lint, types, known-vulnerable dependencies |

*Table 11.1: Test kinds and tools.*

Backend tests carry `@pytest.mark.covers(...)` markers naming the requirements they verify, and Vitest test names start with the requirement ID (for example "FR-SHR-02: wrap/unwrap round trip"). Time-dependent behaviour (lockout expiry, session idle timeout, link and grant expiry) uses an injected clock rather than real waiting. Tests use only synthetic `@amanah.test` users (INV-15).

## 11.2 Results

| Kind | Suite | Result | Coverage |
| --- | --- | --- | --- |
| Unit + integration (API) + security, backend | pytest, `uv run pytest` | **108 passed, 0 failed** | **91%** line coverage of `backend/app/` (3,591 statements, 323 missed) |
| Unit, frontend | Vitest, `npx vitest run` | **85 passed, 0 failed** in 14 files | Crypto module **93.8%** lines (98.4% functions); 77.3% lines over all modules loaded by tests |
| Security simulations | Attack Lab "Run all" plus dedicated tests | **12 of 12 attacks blocked or detected** (10 in the automated browser run, 2 by dedicated tests) | – |
| End-to-end | Playwright, Edge, `npx playwright test` | **8 passed, 0 failed** | – |
| Traceability | `tools/reports/traceability.py` | 105 requirement IDs traced to at least one test | – |

*Table 11.2: Test results by kind.*

| Check | Result |
| --- | --- |
| ruff (including bandit `S` rules) | All checks passed |
| mypy strict | No issues in 59 source files |
| ESLint (including `react/no-danger`) and TypeScript strict | Clean |
| pip-audit | No known vulnerabilities |
| npm audit | 0 vulnerabilities (after upgrading react-router to v7) |

*Table 11.3: Static analysis and dependency audits.*

Backend coverage of 91% exceeds the 80% target of NFR-MAINT-01. Coverage shows how much code the tests ran; it is not a measure of security. The security evidence is the access-control matrix tests, the attack simulations and the end-to-end tests below.

The eight end-to-end tests are:

1. "AC-02 (part): sign up with mandatory TOTP, upload, verified download" (`core.spec.ts`).
2. "AC-02: share with a person, recipient downloads with verified sender" (`sharing.spec.ts`).
3. "FR-LNK-01..03: password share link opened by a visitor" (`sharing.spec.ts`): records every network request and asserts that the fragment secret never appears in any URL or body (FR-LNK-02).
4. "FR-LNK-06: anonymous Quick Share from the landing page" (`sharing.spec.ts`).
5. "AC-10: every automated Attack Lab card is blocked; AC-04 chain verification" (`demo.spec.ts`).
6. "AC-03: a flipped ciphertext byte blocks the recipient download" (`demo.spec.ts`).
7. "FR-APR: restrict (with rotation), request, 2-of-3 approve, single download" (`restricted.spec.ts`).
8. "screenshots of the main pages (report and slides)" (run with `E2E_SCREENS=1`), which walks every main page with demo data.

The tests also assert that no Content Security Policy violation or uncaught script error appears in the browser console.

## 11.3 Requirement coverage

The script `tools/reports/traceability.py` collects the pytest markers and Vitest ID prefixes and produces Table 11.4, which lists, for every FR, NFR and INV identifier, the tests that verify it. Every invariant INV-01 to INV-14 is covered by at least one automated test; INV-15 (synthetic data only) is checked by inspection of fixtures and the demo seed.

<!-- TRACEABILITY TABLE -->

*Table 11.4: Requirement-to-test traceability, built from the test markers.*

## 11.4 Acceptance checks

| ID | Check | Verified by | Result |
| --- | --- | --- | --- |
| AC-01 | The database and blob folder contain no plaintext names, contents, passwords or keys | `test_upload_stores_only_ciphertext`; Attack Lab "Insider database view" | Pass |
| AC-02 | Register, sign in, upload, share, recipient download works | E2E `core.spec.ts`, `sharing.spec.ts` | Pass |
| AC-03 | Flipping one byte of a blob blocks the download with an integrity warning and an audit entry | E2E `demo.spec.ts` AC-03; `test_lab.py::test_seed_and_lab` | Pass |
| AC-04 | Editing any audit row makes Verify chain report that row | `test_verify_detects_edit`; E2E `demo.spec.ts` | Pass |
| AC-05 | Five wrong passwords lock the account; the sixth attempt, even correct, is refused | `test_lockout_after_five_failures`; Attack Lab "Brute-force sign-in" | Pass |
| AC-06 | An account cannot be used before its TOTP code is verified | `test_register_requires_totp_then_activates` | Pass |
| AC-07 | An admin cannot download or read another user's file through any page or API | `test_admin_gets_404_on_every_content_endpoint`; Attack Lab "Admin overreach" | Pass |
| AC-08 | A revoked share and an expired link both stop working immediately | `test_revoke_and_role_change`, `test_one_time_password_and_expiry` | Pass |
| AC-09 | After account deletion no one can decrypt the user's files and no wrapped key addressed to them remains | `test_crypto_shred`; `test_shredded_keys_leave_no_residue_in_db_file` | Pass |
| AC-10 | Every Attack Lab card shows the attack blocked | E2E `demo.spec.ts` ("10 of 10 attacks blocked") plus the two manual cards (Section 11.5) | Pass |

*Table 11.5: Acceptance check results.*

![Figure 11.1: Attack Lab with all attacks blocked](../../deliverables/figures/attack-lab.png)

*Figure 11.1: Attack Lab after "Run all" (AC-10).*

![Figure 11.2: Audit chain verification reporting the tampered entry](../../deliverables/figures/audit-verify.png)

*Figure 11.2: Audit chain verification reporting the first broken entry after tampering (AC-04).*

![Figure 11.3: Download blocked by the integrity check](../../deliverables/figures/integrity-blocked.png)

*Figure 11.3: A tampered file refused by the browser's integrity check (AC-03).*

## 11.5 Attack Lab results

The Attack Lab (FR-LAB-01) is available only to administrators in demo mode (`test_lab_hidden_without_demo_mode`). Each card either asks the server to modify dedicated demo data, simulating an insider or a compromised database, or performs the attack from the browser, and then carries out the normal user action. Ten cards run automatically with "Run all"; the end-to-end test printed "10 of 10 attacks blocked". The two remaining cards (1 and 2) prepare the attack and need a manual download as another user; they were verified by dedicated tests.

| # | Attack | Expected outcome | Actual outcome | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Ciphertext tampering (one byte of a blob flipped) | Hash no longer matches the signed manifest; AES-GCM releases no plaintext because the tag fails; download refused; `integrity_failure` audited (INV-06) | Pass | E2E `demo.spec.ts` AC-03; `test_lab.py::test_seed_and_lab` |
| 2 | Forged sender (signature replaced with another user's) | Signature does not verify against the owner's key; "Unverified sender"; download refused (FR-FILE-07) | Pass | `test_lab.py::test_seed_and_lab`; `files.test.ts` |
| 3 | Brute-force sign-in (ten rapid wrong passwords) | Lockout after five failures, then 429 from the rate limiter (FR-AUTH-06) | Pass | Run all; `test_lockout_after_five_failures` |
| 4 | Session replay after sign-out | 401: the session was revoked on the server (D-06) | Pass | Run all; `test_logout_revokes_session_and_replay_fails` |
| 5 | One-time link replay | Second download receives the generic 404 (FR-LNK-01, INV-03) | Pass | Run all; `test_one_time_password_and_expiry` |
| 6 | SQL injection (`' OR 1=1 --` as email and lookup) | Generic 401/404; parameterised queries treat it as data (INV-13) | Pass | Run all; `test_generic_errors_and_fake_salt` |
| 7 | Stored XSS (file named `<img src=x onerror=alert(1)>`) | Name rendered as text by React escaping; CSP as defence in depth (INV-14) | Pass | Run all; `components.test.tsx` |
| 8 | Malicious upload (`.exe` renamed to `.pdf`) | Refused by the file-type allowlist: signature does not match the extension (FR-FILE-03, D-22) | Pass | Run all; `files-lab.test.ts` |
| 9 | Insider database view (raw rows, truncated, D-17) | Only ciphertext, hashes, Argon2 strings and wrapped keys visible (INV-01) | Pass | Run all; `test_upload_stores_only_ciphertext` |
| 10 | Audit log tampering (one entry edited) | Chain verification reports the edited sequence number (INV-09) | Pass | Run all; `test_verify_detects_edit` |
| 11 | Link guessing (fifty random link IDs) | Identical 404 responses, then 429 (FR-LNK-05) | Pass | Run all; `test_link_guessing_rate_limited` |
| 12 | Admin overreach (admin requests a user's blob) | 404: the admin role grants nothing in the access service (INV-10) | Pass | Run all; `test_admin_gets_404_on_every_content_endpoint` |

*Table 11.6: Attack Lab results (expected versus actual).*

No attack succeeded in the final run. These simulations show that the listed attacks are blocked or detected; they do not show that no other attack exists. Card 8 shows type hygiene, not malware protection: a harmful file of an allowed type would pass (Chapter 13).

## 11.6 Performance

NFR-PERF-02 requires a 10 MB file to be encrypted and uploaded in under 5 seconds locally; NFR-PERF-01 requires the backend to idle below 200 MB. Upload timings run from choosing the file to "Done" (type check, metadata stripping, encryption, signing and upload), measured by `PERF=1 npx playwright test perf` in Edge against the single-process server.

| Measurement | Runs | Median | Target |
| --- | --- | --- | --- |
| Encrypt + sign + upload, 1 MB | 0.37, 0.37, 0.54 s | **0.37 s** | – |
| Encrypt + sign + upload, 10 MB | 2.9, 3.4, 4.6 s | **3.4 s** | < 5 s (NFR-PERF-02), met |
| Encrypt + sign + upload, 50 MB | 17.2, 17.7, 20.1 s | **17.7 s** | – |
| Backend memory when idle (`amanah serve`, after start-up and one request) | 1 | **93 MB** working set (77 MB private) | < 200 MB (NFR-PERF-01), met |

*Table 11.7: Upload timings and backend memory use.*

## 11.7 Internal reviews

Three internal reviews were run against the SRS and SDS after the feature phases: a backend review, a frontend review and a cryptography review. They found 31 issues in total (backend 10, frontend 14, cryptography 7). All were fixed and covered by regression tests (`backend/tests/test_review_fixes.py` and frontend tests named after the review items). Representative findings, such as lockout missing on session-protected code checks, a race on one-time links, key residue in database free pages and server-supplied weak KDF parameters, are listed in Table 9.4.

## 11.8 Evaluation

All ten acceptance checks pass, 12 of 12 simulated attacks were blocked or detected, every automated suite passes and backend coverage exceeds the target. The strongest evidence for the central claim, that the server cannot read files, is the combination of AC-01 (stored data is ciphertext only), AC-07 (no administrative path to content) and AC-09 (deletion leaves no usable key), each checked by an automated test. The limits of this evidence are discussed in Chapter 13: the tests check the system as designed, but cannot exclude a malicious server serving modified JavaScript, which is an inherent limitation of browser-based end-to-end encryption.

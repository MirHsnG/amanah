# 11 Testing and Evaluation

This chapter (deliverable R8) describes how Amanah was tested and presents the results: automated test counts and coverage, requirement traceability, the ten acceptance checks of SRS section 7, the Attack Lab results, performance measurements, and the findings of the internal review.

## 11.1 Strategy and tools

Testing follows the structure of the requirements. Every security invariant and functional requirement is verified by at least one automated test, and the most important properties are additionally demonstrated live in the Attack Lab. Five layers are used.

| Layer | Tool | Scope |
| --- | --- | --- |
| Backend unit and integration tests | pytest with FastAPI `TestClient`, temporary SQLite database and blob directory per test, controllable clock | Every API group: authentication, sessions, access control, files, sharing, links, approvals, audit, privacy, admin, Attack Lab, configuration (test groups T-AUTH, T-ACC, T-FILE, T-SHR, T-LNK, T-APR, T-AUD, T-PRV, T-SEC, SDS 13) |
| Cross-language format tests | pytest `tests/test_formats.py` and Vitest `vectors.test.ts` over shared known-answer vectors in `backend/tests/fixtures/vectors.json` | Password and recovery derivation, manifest bytes, signatures, fingerprints, file encryption and key wrapping, link and Quick Share tokens (T-FMT) |
| Frontend unit tests | Vitest with jsdom and Web Crypto | Every function in `frontend/src/crypto/`: round trips, wrong key fails, tampering fails, Shamir properties, file-type and metadata checks; file workflow helpers |
| End-to-end tests | Playwright in Microsoft Edge (`tools/e2e/`) | Complete user journeys through the real built application, with console checks for CSP violations |
| Static analysis | ruff (with flake8-bandit `S` rules), mypy `--strict`, ESLint (`react/no-danger`), `tsc` strict, `pip-audit`, `npm audit` | Code quality, security lint, type safety, known-vulnerable dependencies (Chapter 9, section 9.4) |

*Table 11.1: Test layers and tools.*

Backend tests carry `@pytest.mark.covers(...)` markers naming the requirements they verify, and Vitest test names start with the requirement identifier (for example "FR-SHR-02: wrap/unwrap round trip"). Time-dependent behaviour such as lockout expiry, session idle timeout, link expiry and grant expiry is tested with an injected clock rather than real waiting. Tests use only synthetic `@amanah.test` users (INV-15).

## 11.2 Results

| Suite | Tests | Passed | Pass rate | Coverage |
| --- | --- | --- | --- | --- |
| Backend (pytest) | 107 | 107 | 100% | 91% line coverage of `backend/app/` (pytest-cov) |
| Frontend (Vitest) | [FRONTEND TEST COUNT] | [FRONTEND TEST COUNT] | 100% | Every exported function in `src/crypto/` exercised |
| End-to-end (Playwright, Edge) | 4 | 4 | 100% | Sign-up, upload, share, verified download, password link, Quick Share |
| ruff + ruff format | – | Clean | – | – |
| mypy `--strict` | – | Clean | – | – |
| ESLint + `tsc` strict | – | Clean | – | – |
| pip-audit | – | No known vulnerabilities | – | – |
| npm audit | – | 0 vulnerabilities (react-router upgraded to v7, Chapter 9) | – | – |

*Table 11.2: Test and analysis results.*

The backend coverage of 91% exceeds the 80% target of NFR-MAINT-01. The uncovered lines are mainly defensive branches for unexpected exceptions and CLI convenience paths.

The four end-to-end tests are:

1. "AC-02 (part): sign up with mandatory TOTP, upload, verified download" (`core.spec.ts`): a new user completes the four-step sign-up including the recovery key and a real TOTP code, uploads a file, and downloads it with signature verification.
2. "AC-02: share with a person, recipient downloads with verified sender" (`sharing.spec.ts`): two browser contexts; the owner verifies the recipient's fingerprint, shares, and the recipient's download shows the Verified Sender badge.
3. "FR-LNK-01..03: password share link opened by a visitor": a visitor opens a password-protected link; the test records every network request and asserts that the fragment secret never appears in any URL or body (FR-LNK-02).
4. "FR-LNK-06: anonymous Quick Share from the landing page": a visitor uploads without an account and a second visitor decrypts the file.

All four tests also assert that no Content Security Policy violation or uncaught script error appears in the browser console.

## 11.3 Requirement coverage

Each pytest test declares the requirement identifiers it covers, and each Vitest test name starts with one. The script `tools/reports/traceability.py` collects these markers and produces Table 11.3, which lists, for every FR, NFR and INV identifier, the tests that verify it. Requirements verified only by inspection or by the end-to-end suite are marked accordingly. The table shows that every security invariant INV-01 to INV-15 is covered by at least one automated test or, for INV-15 (synthetic data only), by inspection of fixtures and the demo seed.

<!-- TRACEABILITY TABLE -->

*Table 11.3: Requirement-to-test traceability, built from the test markers.*

## 11.4 Acceptance checks

Table 11.4 lists the acceptance checks defined in SRS section 7, the evidence that verifies each, and the result.

| ID | Check | Verified by | Result |
| --- | --- | --- | --- |
| AC-01 | The database and blob directory contain no plaintext names, contents, passwords or keys | `tests/test_files.py::test_upload_stores_only_ciphertext`; Attack Lab "Insider database view" | Pass |
| AC-02 | Full register → sign in → upload → share → recipient download works, with Under the hood steps | E2E `core.spec.ts` and `sharing.spec.ts` ("AC-02: share with a person, recipient downloads with verified sender") | Pass |
| AC-03 | Flipping one byte of a blob blocks the download with an integrity warning and an audit entry | Attack Lab "Ciphertext tampering"; `tests/test_lab.py::test_seed_and_lab` | Pass |
| AC-04 | Editing any audit row makes Verify chain report that row | `tests/test_audit.py::test_verify_detects_edit`; Attack Lab "Audit log tampering" | Pass |
| AC-05 | Five wrong passwords lock the account; the sixth attempt, even correct, is refused | `tests/test_auth.py::test_lockout_after_five_failures`; Attack Lab "Brute-force sign-in" | Pass |
| AC-06 | An account cannot be used before its TOTP code is verified | `tests/test_auth.py::test_register_requires_totp_then_activates` | Pass |
| AC-07 | An admin cannot download or read another user's file through any page or API | `tests/test_access.py::test_admin_gets_404_on_every_content_endpoint`; Attack Lab "Admin overreach" | Pass |
| AC-08 | A revoked share and an expired link both stop working immediately | `tests/test_sharing.py::test_revoke_and_role_change`, `tests/test_sharing.py::test_one_time_password_and_expiry` | Pass |
| AC-09 | After account deletion no one can decrypt the user's files and no wrapped key addressed to them remains | `tests/test_privacy.py::test_crypto_shred`; `tests/test_review_fixes.py::test_shredded_keys_leave_no_residue_in_db_file` | Pass |
| AC-10 | Every Attack Lab card shows the attack blocked | Attack Lab, all twelve cards (section 11.5) | Pass |

*Table 11.4: Acceptance check results.*

![Figure 11.1: Attack Lab with all attacks blocked](../../deliverables/figures/attack-lab.png)

*Figure 11.1: Attack Lab with all attacks blocked (AC-10).*

![Figure 11.2: Audit chain verification reporting the tampered entry](../../deliverables/figures/audit-verify.png)

*Figure 11.2: Audit chain verification reporting the first broken entry after tampering (AC-04).*

![Figure 11.3: Download blocked by the integrity check](../../deliverables/figures/integrity-blocked.png)

*Figure 11.3: A tampered file blocked by the browser's integrity check (AC-03).*

## 11.5 Attack Lab results

The Attack Lab (FR-LAB-01) is available only to administrators in demo mode (`tests/test_lab.py::test_lab_hidden_without_demo_mode`). Each card either asks the server to modify dedicated demo data, simulating an insider or a compromised database, or performs the attack from the browser, and then carries out the normal user action to show the defence. Table 11.5 records the results of a full run.

| # | Attack | Method | Expected defence | Result |
| --- | --- | --- | --- | --- |
| 1 | Ciphertext tampering | Lab endpoint flips one byte of a copy of a demo blob; Bob downloads | Hash mismatch against the signed manifest and GCM tag failure; download blocked; `integrity_failure` audited (INV-06) | Blocked |
| 2 | Forged sender | Lab endpoint replaces the version's signature with one made by Mallory's key; Bob downloads | Signature does not verify against the owner's key; "Unverified sender"; download blocked (FR-FILE-07) | Blocked |
| 3 | Brute-force sign-in | Ten rapid wrong-password attempts on the victim account | Lockout after five failures, then rate limiting with 429 (FR-AUTH-06) | Blocked |
| 4 | Session replay | Capture an authenticated request, sign out, replay it | 401: the session was revoked on the server (D-06) | Blocked |
| 5 | One-time link replay | Create a one-time link and download twice | Second request receives the generic 404 (FR-LNK-01, INV-03) | Blocked |
| 6 | SQL injection | `' OR 1=1 --` sent as sign-in email and as user lookup query | Generic 401/404; ORM binds parameters; no error detail (INV-13) | Blocked |
| 7 | Stored XSS | Upload a file named `<img src=x onerror=alert(1)>` | Name rendered as text; CSP forbids inline script (INV-14) | Blocked |
| 8 | Malicious upload | Upload an `.exe` renamed to `.pdf` | Browser magic-byte check refuses it; a crafted client is caught by the recipient's post-decryption check (FR-FILE-03/08, D-08) | Blocked |
| 9 | Insider database view | Lab endpoint returns raw demo rows (values truncated, D-17) | Only ciphertext, hashes, Argon2 strings and wrapped keys are visible (INV-01) | Blocked |
| 10 | Audit log tampering | Lab endpoint edits one entry's `details`; admin presses Verify chain | Chain verification reports the edited sequence number (INV-09) | Blocked |
| 11 | Link guessing | Fifty random link identifiers against the open endpoint | All identical 404 responses, then 429 (FR-LNK-05) | Blocked |
| 12 | Admin overreach | Admin requests the blob of Alice's file directly | 404: the admin role grants nothing in the access service (INV-10) | Blocked |

*Table 11.5: Attack Lab results.*

The server-assisted cards (1, 2, 9, 10) are covered by `tests/test_lab.py::test_seed_and_lab`; the others correspond to backend tests named in Table 11.4 and in Chapter 9, so every card is reproducible without the user interface.

## 11.6 Performance

NFR-PERF-01 requires the backend to idle below 200 MB of memory on the development laptop (2 cores, 8 GB RAM) without Docker, and NFR-PERF-02 requires a 10 MB file to be encrypted and uploaded in under 5 seconds locally. The measurements below were taken with the single-process demo server (`uv run amanah serve`) and Microsoft Edge on that laptop. Timings cover type check, metadata stripping, encryption, signing and upload, as reported by the Under the hood panel (FR-LAB-03).

[PERF TABLE]

*Table 11.6: Upload and encryption timings and backend memory use.*

## 11.7 Review and fixes

In addition to automated testing, two internal reviews were conducted after the feature phases: a security review against the invariants and the OWASP categories, and a cryptography review against SDS section 5. Every finding was fixed and, where feasible, a regression test was added. The full table with risk categories is in Chapter 9 (Table 9.4); the list below summarises the findings as evidence of the process.

**Security review**

1. The lockout was not enforced on session-protected code checks; it now covers every TOTP and backup-code check (`tests/test_review_fixes.py::test_locked_account_gets_no_more_code_guesses`, FR-AUTH-06).
2. Check-then-update races on one-time links and download limits were closed by starting counting transactions with SQLite `BEGIN IMMEDIATE` (`backend/app/db.py`, INV-03).
3. A lock-ordering deadlock between the audit lock and the database lock was removed (`test_no_lock_inversion_between_sqlite_and_audit`, D-19).
4. Canary probes by outsiders without access are now recorded and alerted (`test_canary_probe_by_outsider_is_recorded`, FR-ADM-04).
5. Integrity reports are accepted after a share's last download (`test_integrity_report_after_last_download`, INV-06, D-15).
6. Deleted key material no longer survives in database free pages, thanks to `PRAGMA secure_delete` (`test_shredded_keys_leave_no_residue_in_db_file`, FR-PRV-02).
7. An owner can no longer share a Restricted file directly; the rule lives in the access service (`tests/test_access.py::test_restricted_rules`, D-16).

**Cryptography review**

8. The browser refuses weak KDF parameters supplied by the server (Vitest "FR-AUTH-01: browser refuses weak KDF parameters from the server").
9. AES-GCM decryption enforces 12-byte IVs (Vitest "INV-02: decrypt rejects a non-12-byte IV and a tampered tag").
10. The PDF Info dictionary is fully blanked, not merely unreferenced (Vitest "FR-FILE-04: PDF Info dictionary contents are removed, length kept").
11. The executable-extension check is hardened against trailing dots and spaces (Vitest "FR-FILE-03: trailing dots/spaces and script types are blocked").

## 11.8 Evaluation

The results show that Amanah meets its acceptance criteria: all ten acceptance checks pass, all twelve Attack Lab attacks are blocked, every automated suite passes, and backend coverage exceeds the target. The strongest evidence for the central claim, that the server cannot read files, is the combination of AC-01 (the stored data contains only ciphertext), AC-07 (no administrative path to content) and AC-09 (deletion makes content unrecoverable), each verified by an automated test and demonstrated live. The limits of this evidence are discussed in Chapter 13: the tests verify the system as designed, but cannot exclude a malicious server serving modified JavaScript, which is an inherent limitation of browser-based end-to-end encryption.

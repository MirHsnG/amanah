# Metrics (G-2: real runs only)

Every number used in the deck, report, brochure or video comes from this file. Machine: the development laptop (Intel i7-6600U, 2 cores, 8 GB RAM, Windows 10), Microsoft Edge for browser runs. Date of all runs: 2026-12-27.

## Tests

| Metric | Value | Command (working directory) |
| --- | --- | --- |
| Backend tests (unit + API integration + security) | **108 passed, 0 failed** | `uv run pytest -o addopts="" -q` (backend/) |
| Backend line coverage | **91%** (3,591 statements, 323 missed) | `uv run pytest -q --cov=app --cov-report=term` (backend/) |
| Frontend unit tests (Vitest) | **85 passed, 0 failed** in 14 files | `npx vitest run` (frontend/) |
| Frontend line coverage, crypto module | **93.8%** lines, 98.4% functions | `npx vitest run --coverage --coverage.include='src/crypto/**'` (frontend/) |
| Frontend line coverage, all modules loaded by tests | 77.3% lines | `npx vitest run --coverage` (frontend/) |
| End-to-end tests (Playwright, Microsoft Edge) | **8 passed, 0 failed** | `npx playwright test` (tools/e2e/): core 1, sharing 3, demo 2 (Attack Lab, tamper), restricted 1, plus screenshots 1 with `E2E_SCREENS=1` |
| Requirement IDs traced to at least one test | 105 | `uv run python traceability.py` (tools/reports/) |

Coverage measures how much code the tests executed; it is not a measure of security (G-3). Security evidence is the access-control matrix tests, the attack simulations below and the end-to-end tests.

## Attack simulations

| Source | Result |
| --- | --- |
| Attack Lab "Run all" in the browser (10 automated cards) | **10 of 10 blocked** (`npx playwright test demo`, test AC-10, printed "10 of 10 attacks blocked") |
| Ciphertext tampering (manual card) | Blocked: recipient download refused with the integrity warning (`demo.spec.ts` AC-03, browser) and `backend/tests/test_lab.py::test_seed_and_lab` |
| Forged sender (manual card) | Blocked: signature does not verify (`backend/tests/test_lab.py::test_seed_and_lab`; browser pipeline `frontend/src/files/__tests__/files.test.ts`) |
| **Total** | **12 of 12 attacks blocked** (10 in the automated browser run, 2 verified by dedicated tests) |

## Code quality and dependencies

| Check | Result | Command |
| --- | --- | --- |
| ruff (incl. flake8-bandit `S` security rules) | All checks passed | `uv run ruff check .` (backend/) |
| mypy strict | No issues in 59 source files | `uv run mypy app` (backend/) |
| pip-audit | No known vulnerabilities | `uv run pip-audit` (backend/) |
| ESLint (incl. `react/no-danger`) + TypeScript strict | Clean | `npx eslint .`, `npx tsc -b` (frontend/) |
| npm audit | 0 vulnerabilities (after upgrading react-router to v7) | `npm audit` (frontend/) |

## Performance

| Metric | Value | How |
| --- | --- | --- |
| Encrypt + sign + upload, 1 MB | median **0.37 s** (3 runs: 0.37, 0.37, 0.54 s) | `PERF=1 npx playwright test perf` (tools/e2e/); time from choosing the file to "Done", in Edge |
| Encrypt + sign + upload, 10 MB | median **3.4 s** (2.9, 3.4, 4.6 s); target < 5 s (NFR-PERF-02) met | same |
| Encrypt + sign + upload, 50 MB | median **17.7 s** (17.2, 17.7, 20.1 s) | same |
| Backend memory when idle | **93 MB** working set (77 MB private); target < 200 MB (NFR-PERF-01) met | `uv run amanah serve`, measured with PowerShell `Get-Process` after start-up and one request |

## Security reviews

Two internal reviews (backend, frontend) plus one crypto review were run against the SRS/SDS. All findings were fixed and covered by regression tests (`backend/tests/test_review_fixes.py`, frontend tests named after the review items). Count of fixed findings: backend 10, frontend 14, crypto 7.

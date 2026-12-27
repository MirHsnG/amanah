<p align="center"><img src="deliverables/figures/logo.png" width="84" alt="Amanah logo"></p>

<h1 align="center">Amanah</h1>

<p align="center"><b>Zero-knowledge secure file sharing.</b> Your files, held in trust.<br>
Files are encrypted and signed in the browser before upload, so the server stores only ciphertext and cannot read them.</p>

<p align="center">
<a href="https://github.com/MirHsnG/amanah/actions/workflows/ci.yml"><img src="https://github.com/MirHsnG/amanah/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

![Amanah landing page with anonymous Quick Share](deliverables/figures/landing.png)

Amanah (أمانة) means "a trust held in safe keeping". CS-484 Information Security project, NUST SEECS, Fall 2026.

**Demo video:** see the link in [`docs/project-info.md`](docs/project-info.md) (added after upload) · **Deliverables:** [report](deliverables/Amanah-Project-Report.pdf), [presentation](deliverables/Amanah-Presentation.pdf), [brochure](deliverables/Amanah-Brochure-screen.pdf), [risk register](deliverables/Amanah-Risk-Register.xlsx)

## Features

- **End-to-end encryption:** every file has its own AES-256-GCM key; file keys are wrapped with each recipient's RSA-OAEP-3072 public key, all in the browser (Web Crypto API).
- **Signed uploads and verified senders:** uploads are signed with ECDSA P-256; the server checks the signature on upload and the recipient's browser checks it again before anything is saved.
- **Mandatory two-factor login (TOTP)**, account lockout and rate limits, HttpOnly session cookies, CSRF protection and a strict Content Security Policy.
- **Sharing:** viewer/editor roles, expiry, download limits, revocation and key rotation; share links with the key in the URL fragment; anonymous Quick Share.
- **Restricted files:** opening needs 2 of 3 approvers (Shamir's Secret Sharing).
- **Tamper-evident audit log:** an HMAC hash chain detects edited or deleted entries.
- **Privacy:** data export (ZIP built in the browser), account deletion by crypto-shredding, image/PDF metadata stripping.
- **Attack Lab** (demo mode, admins) runs 12 attack simulations against the live system; **Crypto Lab** shows classical ciphers and ECB vs GCM.

## How the security works

![Key hierarchy](deliverables/figures/diagrams/6e50c22cef0f-lg.png)

1. The password is stretched with PBKDF2 (600,000 rounds, random salt) and split with HKDF into an **auth key** and a **key-encryption key (KEK)**.
2. The server receives only the auth key and stores it as an Argon2id hash. The auth key is password-equivalent for sign-in step 1 (decision D-23), so a TOTP code is always required as step 2.
3. The KEK never leaves the browser. It decrypts the user's private keys, which unwrap per-file keys, which decrypt files.
4. Sharing locks a copy of the file key with the recipient's public key after a fingerprint check (trust on first use).

The browser encrypts, the server stores and enforces, and neither trusts the other blindly. Design details: [docs/SDS.md](docs/SDS.md).

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Web Crypto API |
| Backend | Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, SQLite, Pydantic v2, argon2-cffi, pyotp, cryptography |
| Testing | pytest, Vitest, Playwright (end-to-end in Microsoft Edge), ruff, mypy, ESLint |

No Docker and no external services: one process, SQLite and files on disk.

## Quick start (Windows)

Prerequisites: [Python 3.12+](https://www.python.org/), [uv](https://docs.astral.sh/uv/), [Node.js 20+](https://nodejs.org/).

```powershell
# 1. Backend
cd backend
uv sync
uv run amanah init-env           # writes backend/.env with fresh random secrets (never commit it)
uv run alembic upgrade head      # optional: the server also migrates on start

# 2. Frontend (built once, served by the backend)
cd ..\frontend
npm install
npm run build

# 3. Run everything on http://localhost:8000
cd ..\backend
uv run amanah serve
```

Create the first admin from the command line: `uv run amanah create-admin --email you@example.org` (an existing account is promoted; a new account finishes 2FA setup at its first sign-in).

### Demo mode

`uv run amanah init-env --demo` enables demo mode. Then `uv run amanah seed-demo` creates synthetic `@amanah.test` users and files; their credentials are written to `data/demo-credentials.txt`, which is git-ignored. `uv run amanah demo-totp alice` prints a demo user's current 2FA code and `uv run amanah reset-demo` wipes `data/` and re-seeds. The Attack Lab is available only in demo mode.

## Project structure

```
backend/     FastAPI app: routers, services (access control, audit chain, sessions...), models, tests
frontend/    React app: src/crypto (all file cryptography), vault, pages, components
tools/       e2e (Playwright), reports (report/deck/XLSX generators), brochure, video
docs/        SRS, SDS, WORKFLOW, REPORTS, decision records, report sources
deliverables/ report, presentation, brochure, risk register, demo script, Q&A sheet
```

## Tests and checks

```powershell
cd backend;  uv run pytest; uv run ruff check .; uv run mypy app
cd frontend; npm test; npm run lint; npm run typecheck
cd tools/e2e; npm install; npx playwright test      # needs the frontend built
```

Latest results (see [docs/reports/metrics.md](docs/reports/metrics.md)): 108 backend tests (91% line coverage), 85 frontend unit tests, 8 end-to-end tests, 12 of 12 simulated attacks blocked or detected; pip-audit and npm audit report no known vulnerabilities.

## Limitations

- A fully malicious server could serve modified JavaScript: the limit of web-based end-to-end encryption.
- The auth key is password-equivalent for sign-in step 1 (D-23); OPAQUE/SRP is future work.
- The server cannot scan ciphertext; the file-type allowlist is hygiene, not malware protection (D-08, D-22).
- Fingerprint checks depend on users comparing them (trust on first use, D-14).
- Link fragments can leak through browser history, extensions or a compromised device; revoked recipients keep copies they already downloaded.
- Single process, 50 MB per file, no email delivery.

## Documentation

- [Requirements (SRS)](docs/SRS.md) · [Design (SDS)](docs/SDS.md) · [Decision records](docs/decisions/) · [Screens and flows](docs/WORKFLOW.md) · [Deliverables spec](docs/REPORTS.md)
- [Security policy](SECURITY.md)

## Team

Hasan Anser (422023) and Muhammad Abdullah Masood (404593) · Supervised by Dr. Muhammad Ashraf · CS-484 Information Security, 2K23-BESE-14, NUST SEECS, Fall 2026.

Academic project, all rights reserved.

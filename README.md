# Amanah

**Zero-knowledge secure file sharing.** Files are encrypted and signed in the browser before upload, so the server stores only ciphertext and can never read them. Amanah (أمانة) means "a trust held in safe keeping".

Information Security course project (BSCS).

> The browser encrypts, the server stores and enforces, and neither trusts the other blindly.

## Features

- **End-to-end encryption**: AES-256-GCM per file, keys wrapped with each recipient's RSA-OAEP-3072 public key, in the browser (Web Crypto).
- **Digital signatures**: every upload is signed (ECDSA P-256) and verified by the server on upload and by the recipient's browser on download; tampering blocks the download.
- **Password never leaves the browser**: PBKDF2 (600k) split by HKDF into an auth key (Argon2id-hashed on the server) and a key-encryption key that never leaves the browser.
- **Mandatory two-factor login** (TOTP), lockout after 5 failures, rate limits, sessions in HttpOnly cookies, CSRF protection, strict CSP.
- **Sharing**: viewer/editor roles, expiry, download limits, revoke, key rotation; share links with the key in the URL fragment; anonymous Quick Share.
- **Restricted files**: 2-of-3 approvals using Shamir's Secret Sharing.
- **Tamper-evident audit log** (HMAC hash chain) with verification.
- **GDPR**: data export, crypto-shredding account deletion, metadata stripping.
- **Attack Lab** (demo mode) and **Crypto Lab** for the presentation.

## Requirements

- Python 3.12+ and [uv](https://docs.astral.sh/uv/)
- Node.js 20+ and npm

No Docker, no external services: SQLite and files on disk.

## Run the demo (one process)

```bash
# backend/
cd backend
uv sync
uv run amanah init-env --demo     # writes backend/.env with fresh random secrets
uv run amanah seed-demo           # synthetic @amanah.test users; credentials in data/demo-credentials.txt

# frontend/
cd ../frontend
npm install
npm run build

# serve everything on http://localhost:8000
cd ../backend
uv run amanah serve
```

Demo helpers (demo mode only): `uv run amanah demo-totp alice` prints alice's current 2FA code; `uv run amanah reset-demo` wipes `data/` and re-seeds.

## Development

```bash
cd backend && uv run uvicorn app.main:app --reload --port 8000
cd frontend && npm run dev        # http://localhost:5173, proxies /api to :8000
```

Create the first admin from the command line: `uv run amanah create-admin --email you@example.org` (an existing account is promoted; a new one finishes 2FA setup at first sign-in). Verify the audit chain: `uv run amanah verify-audit`.

## Tests and checks

```bash
cd backend && uv run pytest && uv run ruff check . && uv run mypy app
cd frontend && npm test && npm run lint && npm run typecheck
cd tools/e2e && npm install && npx playwright test     # end-to-end, uses Microsoft Edge
```

## Documentation

- [Requirements (SRS)](docs/SRS.md)
- [Design (SDS)](docs/SDS.md) and [decision records](docs/decisions/)
- [Screens and user flows](docs/WORKFLOW.md)
- [Reports and presentation plan](docs/REPORTS.md)

## Security notes

Secrets come only from the environment (`backend/.env`, never committed); the server refuses to start with missing or weak secrets. Only synthetic data is used. Known limitations (for example, a fully malicious server could ship modified JavaScript) are discussed in the project report.

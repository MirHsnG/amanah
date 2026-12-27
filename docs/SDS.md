# Amanah: Software Design Specification (SDS) v1.0

**Audience:** the developers of Amanah. This document decides *how* the system is built. Requirements are in `docs/SRS.md` (IDs `FR-*`, `NFR-*`, `INV-*`); screens and UX are in `docs/WORKFLOW.md`. If WORKFLOW and SDS disagree on a technical detail, the SDS wins. Do not re-decide what this document decides; if something seems wrong, propose a change in `docs/decisions/` and say so.

Contents: 1 Principles · 2 Architecture · 3 Code layout · 4 Configuration · 5 Cryptographic design · 6 Authentication and sessions · 7 Access control · 8 Data model · 9 API · 10 Attack Lab · 11 Audit log · 12 Frontend design · 13 Testing · 14 Build phases · 15 Decisions

---

## 1. Principles

1. **The browser encrypts; the server stores.** All file cryptography happens in the browser with the Web Crypto API. The server handles accounts, authorization, storage, rate limits and the audit log, and holds nothing that lets it read a file (INV-01).
2. **The server still verifies what it can.** It checks ciphertext hashes and upload signatures against public keys, and enforces every permission (INV-05), so a malicious *client* cannot forge or overreach either.
3. **The client verifies the server.** Downloads are checked against the signer's public key, so a malicious *server* (or DB attacker) cannot substitute content unnoticed (INV-06).
4. **One decision point for permissions.** Every authorization goes through `app/services/access.py` (section 7). Routers never do ad-hoc permission logic.
5. **Fail closed** (INV-11). Missing session, unknown id, expired grant, malformed input, exception: deny, reveal nothing, log it.
6. **Keep it light.** Single process, SQLite, files on disk. Must run well on a 2-core, 8 GB laptop (NFR-PERF-01).

## 2. Architecture

```
Browser (React + Vite + TS)
  ├─ UI pages (WORKFLOW.md)
  ├─ crypto/      Web Crypto: KDF, AES-GCM, RSA-OAEP, ECDSA, Shamir, encoding
  ├─ vault/       in-memory unlocked keys (React context, never persisted)
  └─ api/         fetch wrapper (cookies + CSRF header)
          │  HTTPS (HTTP on localhost for dev), JSON + multipart
          ▼
FastAPI (single process, uvicorn)
  ├─ middleware   security headers, CSRF check, session loading, rate limit, error handler
  ├─ routers/     auth, account, users, folders, files, shares, links, public, approvals, admin, lab
  ├─ services/    access (permissions), audit, storage, signatures, totp, sessions, ratelimit, cleanup
  ├─ models/      SQLAlchemy 2 ORM
  └─ static/      built frontend (production/demo)
          │
          ├─ SQLite  data/amanah.db  (metadata, wrapped keys, audit log)
          └─ Disk    data/blobs/     (ciphertext only, random names)
```

**Dev mode:** Vite dev server on `:5173` proxies `/api` to FastAPI on `:8000`.
**Demo mode:** `npm run build` writes `frontend/dist`; FastAPI serves it at `/` with SPA fallback; one process on `:8000`.

Background jobs (no Celery): an asyncio task started in the FastAPI lifespan runs `services/cleanup.py` every 10 minutes: delete pending accounts older than 24 h, purge trash older than 30 days, purge expired links older than 7 days, expire approval grants, delete expired sessions and login challenges.

## 3. Code layout

```
amanah/                       (repo root)
├─ README.md
├─ docs/  SRS.md  SDS.md  WORKFLOW.md  REPORTS.md  STATUS.md  project-info.md  decisions/  reports/
├─ tools/  reports/ (docx, pptx, xlsx generators, traceability)  screens/ (Playwright screenshots)
├─ deliverables/               final report, deck, risk register, demo script
├─ backend/
│  ├─ pyproject.toml          (uv; Python 3.12+)
│  ├─ alembic.ini, migrations/
│  ├─ app/
│  │  ├─ main.py              app factory, lifespan, middleware, static mount
│  │  ├─ config.py            pydantic-settings; refuses to start on bad secrets
│  │  ├─ db.py                engine (SQLite, WAL, foreign_keys=ON), session dependency
│  │  ├─ deps.py              current_user, require_admin, require_demo_mode
│  │  ├─ errors.py            AppError -> {"error":{"code","message"}}
│  │  ├─ models/              one file per aggregate (user.py, file.py, share.py, link.py, approval.py, audit.py, session.py)
│  │  ├─ schemas/             Pydantic request/response models (extra="forbid")
│  │  ├─ routers/             one file per API group in section 9
│  │  ├─ services/
│  │  │  ├─ access.py         the only place that decides permissions
│  │  │  ├─ audit.py          append + verify hash chain
│  │  │  ├─ passwords.py      argon2id hash/verify, dummy verify for timing
│  │  │  ├─ totp.py           pyotp + Fernet-encrypted secrets, replay guard, backup codes
│  │  │  ├─ sessions.py       create/load/rotate/revoke sessions, login challenges
│  │  │  ├─ ratelimit.py      in-memory sliding window per key
│  │  │  ├─ signatures.py     ECDSA P-256 verify (raw r||s -> DER), manifest building
│  │  │  ├─ storage.py        blob write/read/delete, streaming, size limits
│  │  │  └─ cleanup.py        retention jobs
│  │  ├─ security/headers.py, security/csrf.py
│  │  └─ cli.py               `amanah serve | init-env | create-admin | verify-audit`; demo mode only: `seed-demo | reset-demo | demo-totp <user>`
│  └─ tests/
└─ frontend/
   ├─ package.json, vite.config.ts, tailwind.config.ts, tsconfig.json
   └─ src/
      ├─ crypto/   encoding.ts kdf.ts keys.ts aead.ts wrap.ts sign.ts files.ts links.ts shamir.ts fingerprint.ts filetype.ts metadata.ts classical.ts
      ├─ vault/    VaultContext.tsx (keys in memory), useVault.ts
      ├─ api/      client.ts (fetch, CSRF, errors), endpoints per group
      ├─ hood/     UnderTheHood logger + drawer
      ├─ components/  design-system components (WORKFLOW 1)
      ├─ layouts/  PublicLayout, AppLayout (sidebar), AdminLayout
      └─ pages/    one folder per route in WORKFLOW 2
```

Rules: routers call services; services call models; nothing else touches the DB session directly except through `db.py`. No raw SQL outside migrations (INV-13).

## 4. Configuration

All via environment (`backend/.env`, never committed; `.env.example` committed). `config.py` validates on startup and **refuses to start** if a secret is missing or shorter than 32 bytes (NFR-SEC-04).

| Variable | Meaning |
| --- | --- |
| `AMANAH_SECRET_KEY` | 32+ random bytes (base64). Base for the fake-salt HMAC and backup-code pepper. |
| `AMANAH_AUDIT_KEY` | 32+ random bytes. HMAC key for the audit chain. Different from the secret key. |
| `AMANAH_TOTP_KEY` | Fernet key for encrypting TOTP secrets at rest. |
| `AMANAH_DATA_DIR` | Default `../data`. Holds `amanah.db` and `blobs/`. |
| `AMANAH_HTTPS` | `false` locally. When `true`: `Secure` cookies and HSTS. |
| `AMANAH_DEMO_MODE` | `false` by default. Enables `/api/admin/lab/*` and the seeded demo data. |
| `AMANAH_MAX_FILE_MB` | 50. `AMANAH_QUOTA_MB` 1024. `AMANAH_QUICK_MAX_MB` 10. `AMANAH_QUICK_TOTAL_MB` 500. |

`amanah init-env` (CLI) generates a fresh `.env` with random secrets.

## 5. Cryptographic design

**Encoding:** all binary values in JSON are base64url without padding (`b64u`). Strings are UTF-8, passwords normalised with NFKC before use. Every AES-GCM operation uses a fresh 12-byte random IV and a 128-bit tag. Every AES-GCM call passes an *associated data* (AAD) string that binds the ciphertext to its purpose and owner, so a ciphertext cannot be swapped into another slot.

Version prefix in every label: `amanah/v1/`.

### 5.1 Password-derived keys (FR-AUTH-01, INV-07)

Web Crypto has no Argon2, so the browser uses PBKDF2; the server adds Argon2id on top.

```
salt          = 16 random bytes (per user, created at sign-up)
master        = PBKDF2-HMAC-SHA256(NFKC(password), salt, 600_000 iterations, 256 bits)
auth_key      = HKDF-SHA256(master, salt="", info="amanah/v1/auth", 32 bytes)   -> sent to server
kek           = HKDF-SHA256(master, salt="", info="amanah/v1/kek",  AES-GCM-256, non-extractable) -> never leaves browser
server stores = argon2id(auth_key)   params: time_cost=2, memory_cost=19456 KiB, parallelism=1
```

Because `auth_key` and `kek` come from independent HKDF branches, knowing `auth_key` (what the server sees) gives no information about `kek`.

**Pre-login:** the browser needs the salt before deriving. `POST /api/auth/prelogin {email}` returns `{salt, iterations}`. For an unknown email it returns a fake salt `HMAC-SHA256(SECRET_KEY, "fake-salt|" + email)[:16]`, stable across calls, so responses look identical (INV-12).

### 5.2 Recovery key (FR-KEY-03, FR-AUTH-10)

```
recovery      = 32 random bytes, shown once as Crockford base32 (52 chars, groups of 4)
recovery_auth = HKDF-SHA256(recovery, info="amanah/v1/recovery-auth", 32 bytes) -> server stores argon2id(recovery_auth)
recovery_kek  = HKDF-SHA256(recovery, info="amanah/v1/recovery-kek", AES-GCM-256)
```

### 5.3 User key pairs and vault key (FR-KEY-01/02/06)

| Key | Algorithm | Use |
| --- | --- | --- |
| Encryption pair | RSA-OAEP, 3072-bit modulus, e=65537, SHA-256 | wrap/unwrap file keys and Shamir shares |
| Signing pair | ECDSA P-256, SHA-256 | sign/verify upload manifests |
| Vault key | AES-GCM-256 random | encrypt the user's own folder names |

Stored on the server per user:
- `public_enc_key`, `public_sign_key`: SPKI, b64u.
- `priv_enc_by_kek`, `priv_sign_by_kek`, `vault_key_by_kek`: each `{iv, ct}` = AES-GCM(kek, PKCS8-or-raw bytes, AAD=`amanah/v1/privkey/enc` | `/sign` | `/vault`).
- Same three again under `recovery_kek` (`*_by_recovery`).

After unlocking, the browser imports private keys as **non-extractable** `CryptoKey`s held in `VaultContext` (memory only). For password change the browser re-decrypts the PKCS8 bytes with the old kek (it has the old password at that moment), re-encrypts under the new kek, and discards the bytes.

**Fingerprint (FR-KEY-05):** `SHA-256(spki_enc || spki_sign)`, first 20 bytes as hex in 10 groups of 4 (e.g. `3F2A 9C01 …`). The frontend pins contacts' fingerprints in `localStorage` (public data only) on first share and shows a red warning if a contact's keys ever change (trust on first use).

### 5.4 File encryption (FR-FILE-01, INV-02)

Ids for files, versions and folders are UUIDv4 generated **in the browser** (needed in the AAD before upload); the server rejects duplicates and malformed ids.

```
file_key   = 32 random bytes (AES-GCM-256), one per file per key epoch
content_ct = AES-GCM(file_key, iv_c, plaintext, AAD="amanah/v1/file/{file_id}/{version_id}")
meta       = JSON {"name": "...", "type": "mime", "size": n}
meta_ct    = AES-GCM(file_key, iv_m, meta, AAD="amanah/v1/meta/{file_id}/{version_id}")
```

Files are encrypted in one shot (max 50 MB, D-07). Before encryption the browser runs `filetype.ts` and `metadata.ts`.

**File-type allowlist (D-22, fail closed).** `filetype.ts` accepts a file only if its extension is on this list **and** its first bytes match the expected signature. Everything else is refused with a message naming the allowed types. The same check runs again after decryption on download (FR-FILE-08).

| Group | Extensions | Signature check |
| --- | --- | --- |
| Documents | pdf | `%PDF-` |
| | docx, xlsx, pptx, odt, ods, odp | ZIP header `PK\x03\x04` and the expected internal part (`[Content_Types].xml` for OOXML, `mimetype` for ODF) |
| | txt, csv, md | valid UTF-8, no NUL bytes |
| | rtf | `{\rtf` |
| Images | jpg/jpeg, png, gif, webp | `FF D8 FF`, `89 50 4E 47`, `GIF8`, `RIFF....WEBP` |
| Audio / video | mp3, wav, mp4, webm | `ID3` or frame sync, `RIFF....WAVE`, `ftyp` at offset 4, `1A 45 DF A3` |
| Archives | zip | `PK\x03\x04`; UI shows "Archives can hide other files; only open if you trust the sender" |

Explicitly refused even if renamed: Windows/Linux/macOS executables (`MZ`, `\x7fELF`, Mach-O magic), installers and scripts (exe, dll, msi, bat, cmd, ps1, vbs, js, jar, sh, apk, scr, com, lnk, hta, iso), and macro-enabled Office files (docm, xlsm, pptm). In the report and slides this is described as **type hygiene that reduces casual abuse, not malware protection**: a modified client can skip it, and the server cannot check ciphertext (D-08).

`metadata.ts`: re-encode JPEG/PNG/WebP through a canvas to drop EXIF/GPS; strip the PDF Info dictionary where feasible; on by default for images.

### 5.5 Key wrapping (FR-SHR-02)

```
wrapped_key = RSA-OAEP-SHA256-Encrypt(recipient.public_enc_key, file_key)    (384 bytes)
```

The owner wraps for themselves on upload. A share adds a row wrapped for the recipient. Folder names: `AES-GCM(vault_key, name, AAD="amanah/v1/folder/{folder_id}")`.

### 5.6 Signatures (FR-FILE-02/07)

Manifest (exact bytes, newline-separated, UTF-8):

```
amanah/v1/manifest
{file_id}
{version_id}
{signer_id}
{b64u(SHA-256(content_ct))}
{b64u(SHA-256(meta_ct))}
```

`signature = ECDSA-P256-SHA256(signer.priv_sign, manifest)`, raw 64-byte `r||s` as Web Crypto outputs.

- **Upload:** server recomputes both hashes from the bytes it received, rebuilds the manifest with the session user as `signer_id`, converts `r||s` to DER and verifies with the user's `public_sign_key` (`services/signatures.py`, `cryptography` library). Mismatch → 400 `bad_signature`, audited.
- **Download:** browser recomputes hashes, rebuilds manifest, verifies with the signer's public key (fetched from `/api/users/{id}/public-keys` and checked against the pinned fingerprint). Any failure → block save, red modal, `POST /api/files/{id}/integrity-failure` (INV-06).
- **Rename:** a new `meta_ct` for the current version; the renamer re-signs; `signer_id` becomes the renamer.

### 5.7 Share links (FR-LNK-*)

```
link_secret  = 32 random bytes, placed in the URL fragment: /s/{link_id}#k={b64u(link_secret)}
pw_part      = has_password ? PBKDF2-SHA256(NFKC(password), link_salt, 600_000, 256 bits) : empty
ikm          = link_secret || pw_part
link_key     = HKDF-SHA256(ikm, info="amanah/v1/link-key",    AES-GCM-256)
access_token = HKDF-SHA256(ikm, info="amanah/v1/link-access", 32 bytes)
wrapped      = AES-GCM(link_key, file_key, AAD="amanah/v1/link/{file_id}")
server stores: wrapped, iv, link_salt (if password), has_password, access_hash = SHA-256(access_token)
```

The server proves the visitor holds the secret (and password) by comparing `SHA-256(access_token)` with `access_hash` in constant time, before returning anything or counting a download. Link ids: 16 random bytes, b64u, generated by the server.

**Quick Share (FR-LNK-06):** the fragment carries the file key itself: `#k={b64u(file_key)}`. `access_token = HKDF(file_key, info="amanah/v1/quick-access")`. No wrapped key is stored, no signature (signer "Anonymous"). The file row has `owner_id = NULL`, `is_anonymous = true`.

### 5.8 Shamir's Secret Sharing (FR-APR-*)

`crypto/shamir.ts`: split the 32-byte file key byte-wise over GF(2^8) with the AES polynomial `x^8+x^4+x^3+x+1` (0x11B), threshold 2, shares at x = 1, 2, 3. Random coefficients from `crypto.getRandomValues`. Each share = 1 byte x + 32 bytes y. Must have Vitest tests: any 2 of 3 shares reconstruct; 1 share reveals nothing testable (all keys equally likely for a fixed share, checked on small fields); round-trip over 1000 random keys.

Shares are wrapped with RSA-OAEP for each approver. On approval the approver's browser unwraps its share and re-wraps it for the requester.

### 5.9 Key rotation (FR-SHR-07)

Owner's browser: decrypt every version, generate a new file key, re-encrypt all versions with new IVs, re-sign, re-wrap for every remaining recipient (and approver shares if Restricted), send everything in one `POST /api/files/{id}/rotate`. Server replaces atomically in one transaction, increments `files.key_epoch`, deletes old wrapped keys and revokes all links. Marking a file Restricted that already has other recipients or links forces a rotation.

### 5.10 Server-side primitives

| Use | Primitive |
| --- | --- |
| Auth key and recovery auth storage | argon2id (`argon2-cffi`) |
| TOTP secret at rest | Fernet (`cryptography`) with `AMANAH_TOTP_KEY` |
| Session tokens, challenge tokens, access hashes | 32 random bytes (`secrets.token_bytes`), stored as SHA-256 |
| Backup codes | 10 codes × 10 chars Crockford base32 (50 bits each), stored as HMAC-SHA256(SECRET_KEY, code) |
| Audit chain | HMAC-SHA256(AUDIT_KEY, …) (section 11) |
| Constant-time compare | `hmac.compare_digest` |

## 6. Authentication and sessions

### 6.1 Cookies and CSRF

| Cookie | Content | Flags |
| --- | --- | --- |
| `amanah_session` | session token (32 bytes b64u) | HttpOnly, SameSite=Strict, Path=/, Secure if HTTPS |
| `amanah_challenge` | login/registration/recovery challenge token, 5 min | HttpOnly, SameSite=Strict |
| `amanah_csrf` | random token, readable by JS | SameSite=Strict |
| `amanah_device` | random device id, 1 year | HttpOnly, SameSite=Strict |

CSRF: double submit. Every non-GET request under `/api` (except `/api/public/*` reads and `/api/auth/prelogin`) must send header `X-CSRF-Token` equal to the `amanah_csrf` cookie; middleware rejects with 403 otherwise. The frontend `api/client.ts` adds it automatically.

### 6.2 Sessions

`sessions` row stores SHA-256(token). Each request: look up, check `revoked_at IS NULL`, `now < expires_at` (12 h absolute) and `now - last_seen_at < 15 min` (idle), then update `last_seen_at` at most once a minute. Session id is rotated (new token) after sign-in, password change and recovery. `force_password_change` users can only call password-change and logout endpoints.

### 6.3 Registration (FR-AUTH-01..04, INV-08)

1. Browser: generate salt, keys, vault key, recovery key; derive `auth_key`, `kek`, `recovery_auth`, `recovery_kek`; encrypt private material (5.3).
2. `POST /api/auth/register` with name, email, salt, iterations, auth_key, recovery_auth, public keys, six encrypted blobs. Server: validate, rate-limit (5/hour/IP), argon2 the two auth values, create user `status=pending_2fa`, generate TOTP secret, create a `registration` challenge, set `amanah_challenge`, return `{otpauth_uri}`. Duplicate email → 409 `email_taken` (accepted risk, SRS INV-12).
3. UI order (WORKFLOW 4.1): the recovery key is generated in step 2 and shown in step 3; the `register` call is made only when the user ticks "I saved my recovery key". The browser then shows the TOTP QR (rendered client-side from `otpauth_uri` with `qrcode`).
4. `POST /api/auth/register/verify {code}` with the challenge cookie: verify TOTP; on success `status=active`, `recovery_confirmed=true`, create 10 backup codes, create session, return `{user, backup_codes}`. 5 wrong codes → challenge burned, start again by signing in (which continues registration for `pending_2fa` users after password).

### 6.4 Sign-in (FR-AUTH-05..07, 11)

1. `POST /api/auth/prelogin {email}` → `{salt, iterations}` (5.1).
2. Browser derives `auth_key` and `kek` (keeps `kek` in memory for the unlock step).
3. `POST /api/auth/login {email, auth_key}`. Server: rate limit (10/min/IP and 20/hour/email). Unknown email → run `passwords.dummy_verify()` for equal timing, 401. Locked (`locked_until > now`) → 401 same body. Wrong → `failed_attempts += 1`; at 5 set `locked_until = now + 15 min`, audit `account_locked`; 401. Right → reset counter, create `login` challenge, set cookie, return `{next: "totp"}`. If `pending_2fa`: return `{next: "register_totp", otpauth_uri}`.
   Generic 401 body: `{"error":{"code":"signin_failed","message":"Sign-in failed. Check your details, or try again in 15 minutes."}}`.
4. `POST /api/auth/login/totp {code}` or `{backup_code}` with challenge cookie. TOTP: `valid_window=1`, reject reuse of a time step ≤ `totp_last_step`. Wrong code counts toward the same lockout. Success → session, device check (unknown `amanah_device` → `alert(kind=new_signin)` + audit), return `{user, vault}` where `vault` = salt, iterations, public keys and the `*_by_kek` blobs.
5. Browser decrypts with `kek`, imports keys, enters the app.

`GET /api/auth/me` returns the same `{user, vault}` so a reloaded page can show the **unlock screen** (password only, decrypted locally; wrong password = GCM failure, shown as "Wrong password"). The unlock does not call the server.

### 6.5 Recovery (FR-AUTH-10)

1. `POST /api/auth/recover/start {email, recovery_auth}` (rate-limited, generic 401). Success → `recover` challenge + `{vault_recovery: *_by_recovery blobs}`.
2. Browser decrypts with `recovery_kek`, chooses new password, derives new salt/auth_key/kek, re-encrypts under new kek.
3. `POST /api/auth/recover/complete {code_or_backup, salt, iterations, auth_key, *_by_kek}`. Server verifies TOTP/backup code, replaces credentials, revokes all sessions, creates a new one, audits `account_recovered`.

### 6.6 Rate limiting

`services/ratelimit.py`: in-memory sliding window keyed by `(bucket, key)`; returns 429 with `Retry-After`. Single-process only (D-10). Buckets: `login_ip`, `login_email`, `register_ip`, `recover_ip`, `prelogin_ip`, `link_open_ip` (30/min), `quick_upload_ip` (5/hour), `user_lookup` (30/min/user), `totp` (shares lockout counter).

## 7. Access control (`services/access.py`)

Single function family used by every router:

```python
def require(db, user: User | None, action: Action, file: File, *, link: ShareLink | None = None) -> Grant
```

It raises `NotFound` (never `Forbidden`, to avoid confirming existence) unless allowed, and returns a `Grant` naming the basis (`owner`, `share:<id>`, `approval:<id>`, `link:<id>`). Rules:

| Action | Allowed when |
| --- | --- |
| `read_meta` | owner; or a valid share (not expired, downloads left); or approved, unused, unexpired request; or valid link with access token |
| `download` | as `read_meta`, and for shares/links the download counter is incremented in the same transaction; Restricted: owner or approved grant only |
| `upload_version` | owner, or share role `editor` (valid) |
| `share` / `create_link` | owner; or valid share with `allow_reshare` (people only, never links); never for Restricted (links) |
| `revoke`, `rename`, `move`, `classify`, `delete`, `rotate` | owner only |
| `request_access` | any active user who is not owner, file is Restricted |
| `approve` | user is one of the file's 3 approvers and has not voted |

- `deleted_at` set → only owner, only `restore`/`delete_permanent`/`read_meta`.
- **Role `admin` grants nothing here** (INV-10). Admin endpoints never return wrapped keys, shares, ciphertext or `enc_meta`.
- Canary files: any `download`/`read_meta` by someone other than the creating admin → `alert(severity=high, kind=canary)` + audit, then the normal decision continues.

Tests in `tests/test_access.py` cover every row and every negative (T-ACC).

## 8. Data model (SQLAlchemy 2, SQLite)

Conventions: primary keys are UUID strings unless noted; timestamps UTC `DateTime(timezone=True)`; binary stored as b64u `String` for simplicity; JSON as `JSON`. Foreign keys with `ON DELETE CASCADE` where noted.

**users**: `id`, `email` (unique, lowercased), `name`, `role` (`user`|`admin`), `status` (`pending_2fa`|`active`), `kdf_salt`, `kdf_iterations`, `auth_hash`, `recovery_auth_hash`, `public_enc_key`, `public_sign_key`, `priv_enc_by_kek`, `priv_sign_by_kek`, `vault_key_by_kek`, `priv_enc_by_recovery`, `priv_sign_by_recovery`, `vault_key_by_recovery` (JSON `{iv, ct}` each), `totp_secret_enc`, `totp_last_step`, `failed_attempts`, `locked_until`, `force_password_change`, `recovery_confirmed`, `password_score`, `settings` (JSON), `created_at`, `activated_at`, `last_login_at`.

**backup_codes**: `id`, `user_id` (cascade), `code_hmac`, `used_at`.

**sessions**: `id`, `user_id` (cascade), `token_hash` (unique), `device_hash`, `ip`, `user_agent`, `created_at`, `last_seen_at`, `expires_at`, `revoked_at`.

**challenges**: `id`, `user_id` (cascade), `kind` (`registration`|`login`|`recover`|`totp_reset`), `token_hash`, `attempts`, `data` (JSON, e.g. pending new TOTP secret encrypted), `expires_at`.

**known_devices**: `user_id`, `device_hash`, `first_seen_at`, `last_seen_at` (PK user_id+device_hash).

**alerts**: `id`, `user_id` (nullable = system), `severity` (`info`|`warning`|`high`), `kind`, `message`, `ref_id`, `created_at`, `acknowledged_at`.

**folders**: `id`, `owner_id` (cascade), `parent_id` (nullable, cascade), `name_ct` (JSON), `created_at`.

**files**: `id`, `owner_id` (nullable for Quick Share, cascade), `folder_id` (nullable, set null), `classification` (`public`|`internal`|`confidential`|`restricted`), `key_epoch` (int), `current_version_id`, `is_anonymous`, `is_canary`, `deleted_at`, `created_at`, `updated_at`.

**file_versions**: `id`, `file_id` (cascade), `version_no`, `uploader_id`, `signer_id`, `content_iv`, `meta_iv`, `meta_ct`, `blob_path`, `blob_size`, `content_sha256`, `meta_sha256`, `signature`, `created_at`.

**file_keys** (wrapped keys): `id`, `file_id` (cascade), `user_id` (cascade), `key_epoch`, `wrapped_key`, `role` (`owner`|`editor`|`viewer`), `granted_by`, `allow_reshare`, `expires_at`, `max_downloads`, `downloads`, `created_at`. Unique (`file_id`, `user_id`).

**share_links**: `id` (16-byte b64u), `file_id` (cascade), `kind` (`link`|`quick`), `created_by` (nullable), `wrapped_key` (nullable for quick), `wrap_iv`, `link_salt`, `has_password`, `access_hash`, `expires_at`, `max_downloads`, `downloads`, `one_time`, `revoked_at`, `creator_ip_hash`, `created_at`.

**restricted_shares**: `file_id` (cascade), `approver_id` (cascade), `key_epoch`, `x` (1..3), `wrapped_share`. PK (`file_id`, `approver_id`).

**access_requests**: `id`, `file_id` (cascade), `requester_id` (cascade), `reason`, `status` (`pending`|`approved`|`denied`|`used`|`expired`), `created_at`, `decided_at`, `grant_expires_at`, `used_at`.

**approval_votes**: `request_id` (cascade), `approver_id`, `decision` (`approve`|`deny`), `rewrapped_share` (nullable), `x`, `created_at`. PK (`request_id`, `approver_id`).

**audit_log**: `seq` (integer PK, autoincrement), `ts`, `actor_id` (nullable, **not** a FK so deletion keeps the log), `actor_label` (`user`|`admin`|`visitor`|`system`), `ip`, `user_agent`, `event`, `target_type`, `target_id`, `details` (JSON), `prev_hash`, `hash`.

Blobs: `data/blobs/{aa}/{bb}/{32 random hex}.bin`, where `aa`/`bb` are the first hex pairs. Never derived from file ids or names.

**Crypto-shredding (FR-PRV-02)**, one transaction then blob deletion: delete the user's `file_keys`, `restricted_shares`, approval rows, links, sessions, backup codes, challenges, known devices, alerts; for files they own delete versions + blobs + all `file_keys` of those files; null out and then delete the user row. Audit `account_deleted` with `target_id = user id` and no email or name.

## 9. API

Base path `/api`. JSON unless noted. Errors: `{"error": {"code": "snake_case", "message": "human text"}}` with status 400 (validation), 401 (no session / sign-in failed), 403 (CSRF), 404 (not found or not allowed), 409 (conflict), 413 (too large), 423 never used (locks look like 401), 429 (rate limit). Every endpoint lists the audit event it writes (if any).

### 9.1 Auth (no session needed)

| Method, path | Body → response | Audit |
| --- | --- | --- |
| POST `/auth/prelogin` | `{email}` → `{salt, iterations}` | – |
| POST `/auth/register` | registration bundle (6.3) → `{otpauth_uri}` | `user_registered` |
| POST `/auth/register/verify` | `{code}` → `{user, backup_codes}` + session | `totp_enabled`, `signin_success` |
| POST `/auth/login` | `{email, auth_key}` → `{next}` | `signin_failed`, `account_locked` |
| POST `/auth/login/totp` | `{code}` or `{backup_code}` → `{user, vault}` + session | `signin_success`, `signin_failed`, `backup_code_used`, `new_device` |
| POST `/auth/recover/start` | `{email, recovery_auth}` → `{vault_recovery}` | `recovery_failed` |
| POST `/auth/recover/complete` | `{code \| backup_code, salt, iterations, auth_key, *_by_kek}` → `{user, vault}` | `account_recovered` |

### 9.2 Session and account (session required)

| Method, path | Notes | Audit |
| --- | --- | --- |
| GET `/auth/me` | `{user, vault}` | – |
| POST `/auth/logout` | revoke this session | `signout` |
| GET `/account/sessions` | list with `current: bool` | – |
| DELETE `/account/sessions/{id}` · POST `/account/sessions/revoke-others` | | `session_revoked` |
| POST `/account/password` | `{auth_key (current), code, salt, iterations, new_auth_key, *_by_kek}` → rotates session | `password_changed` |
| POST `/account/recovery-key` | `{code, recovery_auth, *_by_recovery}` | `recovery_key_regenerated` |
| POST `/account/backup-codes` | `{code}` → `{backup_codes}` | `backup_codes_regenerated` |
| POST `/account/totp/reset/start` · `/complete` | `{auth_key, code}` → `{otpauth_uri}`; then `{code}` from new app | `totp_reset` |
| GET `/account/signins` · POST `/account/signins/{audit_seq}/not-me` | not-me: revoke all sessions, `force_password_change=true` | `signin_disowned` |
| GET `/account/security-score` | `{score, items[]}` | – |
| GET `/account/alerts` · POST `/account/alerts/{id}/ack` | | – |
| GET `/account/activity?event=&from=&to=&format=json\|csv` | own audit entries only | – |
| GET `/account/export` | metadata JSON for FR-PRV-01 (files fetched by client) | `data_exported` |
| DELETE `/account` | `{auth_key, code}` → crypto-shred (8) | `account_deleted` |
| GET/PUT `/account/settings` | | – |

### 9.3 Users

| Endpoint | Notes | Audit |
| --- | --- | --- |
| GET `/users/lookup?email=` | `{id, name, public_enc_key, public_sign_key}`; active users only; rate-limited | – |
| GET `/users/{id}/public-keys` | for signature checks | – |

### 9.4 Folders and files

| Method, path | Notes | Audit |
| --- | --- | --- |
| GET `/folders` · POST `/folders` `{id, parent_id, name_ct}` · PATCH `/folders/{id}` · DELETE `/folders/{id}` (must be empty) | own folders only | – |
| GET `/files?scope=mine\|shared\|trash&folder_id=` | rows with `my_wrapped_key`, `my_role`, current version (`meta_ct`, `meta_iv`, ivs, hashes, signature, `signer_id`), classification, share count | – |
| POST `/files` (multipart: `meta` JSON part + `blob` part) | `meta` = `{file_id, version_id, folder_id, classification, content_iv, meta_iv, meta_ct, wrapped_key, signature}`; server streams blob to disk with size cap, hashes, verifies signature (5.6), checks quota | `file_uploaded` |
| GET `/files/{id}` | details; access list, links and approvers only for owner | – |
| PATCH `/files/{id}` | `{folder_id}` (owner) | `file_moved` |
| PUT `/files/{id}/meta` | rename: `{meta_iv, meta_ct, signature}` | `file_renamed` |
| PUT `/files/{id}/classification` | `{classification, approvers?: [{user_id, x, wrapped_share}] x3}`; Restricted requires approvers and (if needed) a prior rotation | `classification_changed` |
| POST `/files/{id}/versions` (multipart) | new version | `version_uploaded` |
| GET `/files/{id}/versions/{vid}/blob` | `application/octet-stream`, streams ciphertext; increments share/grant counters | `file_downloaded` |
| POST `/files/{id}/integrity-failure` | `{version_id, reason}` | `integrity_failure` (+ alert to owner) |
| POST `/files/{id}/rotate` (multipart) | all versions re-encrypted + new wrapped keys + new shares | `key_rotated` |
| DELETE `/files/{id}` · POST `/files/{id}/restore` · DELETE `/files/{id}/permanent` | | `file_trashed`, `file_restored`, `file_deleted` |

### 9.5 Shares

| Endpoint | Notes | Audit |
| --- | --- | --- |
| GET `/files/{id}/shares` | owner | – |
| POST `/files/{id}/shares` | `{recipient_id, role, wrapped_key, expires_at?, max_downloads?, allow_reshare}`; `wrapped_key` must decode to 384 bytes | `share_created` |
| PATCH `/shares/{id}` | `{role?, expires_at?, max_downloads?, allow_reshare?}` | `share_updated` |
| DELETE `/shares/{id}` | revoke | `share_revoked` |

### 9.6 Links

| Endpoint | Notes | Audit |
| --- | --- | --- |
| POST `/files/{id}/links` | `{wrapped_key, wrap_iv, link_salt?, has_password, access_hash, expires_at, max_downloads?, one_time}` → `{id}`; expiry ≤ 30 days; refused for Restricted | `link_created` |
| GET `/links` | own links with status | – |
| PATCH `/links/{id}` | `{expires_at}` | `link_extended` |
| DELETE `/links/{id}` | | `link_revoked` |

### 9.7 Public (no session; rate-limited; CSRF not required)

| Endpoint | Notes | Audit |
| --- | --- | --- |
| GET `/public/links/{id}/info` | `{has_password, link_salt}`; unknown ids get a fake stable salt and `has_password: false` | – |
| POST `/public/links/{id}/open` | `{access_token}` → `{kind, file_id, version_id, wrapped_key?, wrap_iv?, meta_ct, meta_iv, content_iv, content_sha256, meta_sha256, signature?, signer?: {id, name, public_sign_key}, expires_at, downloads_left}`; any failure → identical 404 | `link_opened` |
| POST `/public/links/{id}/download` | `{access_token}` → ciphertext stream; increments `downloads`; `one_time` revokes after | `link_downloaded` |
| POST `/public/links/{id}/integrity-failure` | `{access_token, reason}`; same proof as open (D-15) | `integrity_failure` |
| POST `/public/quick` (multipart) | `meta` = `{file_id, version_id, content_iv, meta_iv, meta_ct, access_hash, expires_in_hours ≤ 168, max_downloads ≤ 10}` + `blob` ≤ 10 MB → `{id}` | `quick_share_created` |

Access tokens travel only in POST bodies, never in URLs or logs.

### 9.8 Approvals

| Endpoint | Notes | Audit |
| --- | --- | --- |
| POST `/files/{id}/access-requests` | `{reason}` (≤ 500 chars) | `access_requested` |
| GET `/approvals?box=waiting\|mine\|history` | | – |
| GET `/access-requests/{id}` | approver sees own `wrapped_share`; requester sees status | – |
| POST `/access-requests/{id}/approve` | `{rewrapped_share}` (for requester) | `access_approved` |
| POST `/access-requests/{id}/deny` | | `access_denied` |
| GET `/access-requests/{id}/grant` | requester, when approved: 2 rewrapped shares + version info | – |

On the 2nd approval: `status=approved`, `grant_expires_at=now+24h`. The blob download under that grant sets `status=used`.

### 9.9 Admin (role admin)

| Endpoint | Notes | Audit |
| --- | --- | --- |
| GET `/admin/stats` | counts + 7-day sign-in series | – |
| GET `/admin/users` · PATCH `/admin/users/{id}` `{role?, locked?}` · POST `/admin/users/{id}/signout` · DELETE `/admin/users/{id}` | an admin cannot demote or delete themself | `admin_*` |
| GET `/admin/audit?event=&actor=&from=&to=&page=` | | – |
| POST `/admin/audit/verify` | `{ok, checked, first_bad_seq?, reason?}` | `audit_verified` |
| POST `/admin/canaries` (multipart, like `/files`) · GET `/admin/alerts` | | `canary_created` |

### 9.10 Lab (role admin and `AMANAH_DEMO_MODE=true`; otherwise 404)

See section 10.

## 10. Attack Lab

`amanah seed-demo` (only in demo mode) creates synthetic users `alice@amanah.test`, `bob@amanah.test`, `carol@amanah.test`, `mallory@amanah.test`, `victim@amanah.test` and `admin@amanah.test` with known demo passwords and TOTP secrets written to `data/demo-credentials.txt` (git-ignored). Because file crypto is client-side, seeding uses a small Python helper that implements the same formats as the browser (`cryptography` RSA-OAEP, AES-GCM, ECDSA) to create alice's demo files and shares with bob; a pytest checks the Python and the formats in section 5 agree (T-FMT).

Each lab endpoint modifies **only demo data** and returns what it did; the frontend then performs the normal user action and shows the outcome.

| Attack (FR-LAB-01) | Server lab endpoint | Frontend then | Expected defence |
| --- | --- | --- | --- |
| Ciphertext tampering | `POST /admin/lab/tamper-blob` flips one byte in a copy of alice's demo blob and points a demo version at it | download as bob | GCM tag / hash mismatch, blocked, `integrity_failure` |
| Forged sender | `POST /admin/lab/forge-signature` replaces the demo version's signature with one by mallory's key (simulates a malicious server/DB) | download as bob | signature invalid, "Unverified sender" |
| Brute-force login | – | 10 rapid `/auth/login` attempts on victim with wrong passwords | lockout after 5, then 429 |
| Session replay | – | capture a request, log out, replay it | 401 (session revoked) |
| One-time link replay | – | create one-time link, download twice | 2nd: 404 |
| SQL injection | – | send `' OR 1=1 --` as email and as lookup query | 401/404, no error leak (ORM binds) |
| Stored XSS | – | upload a demo file named `<img src=x onerror=alert(1)>` | name renders as text; CSP blocks inline script |
| Malicious upload | – | try uploading an `.exe` renamed `.pdf` | browser magic-byte check refuses; explained that a crafted client is caught at the recipient's post-decryption check |
| Insider DB view | `GET /admin/lab/raw-rows?table=files\|file_versions\|users` returns raw rows (limited columns, demo users only) | show table | only ciphertext, hashes, wrapped keys visible |
| Audit tampering | `POST /admin/lab/tamper-audit` edits one entry's `details` via the ORM | press Verify chain | chain broken at that seq |
| Link guessing | – | 50 random link ids against `/public/links/{id}/open` | all 404, then 429 |
| Admin overreach | – | as admin call `/files/{alice_file}/versions/{v}/blob` | 404 (INV-10) |

## 11. Audit log

`services/audit.py`:

```
canonical = JSON of {seq, ts (ISO 8601 UTC), actor_id, actor_label, ip, event, target_type, target_id, details}
            with sorted keys, no spaces, ensure_ascii=False
hash      = HMAC-SHA256(AUDIT_KEY, prev_hash_bytes || canonical_bytes)
prev_hash = hash of seq-1, or 32 zero bytes for the first entry
```

Appends run inside the caller's transaction under a process-wide `threading.Lock` and SQLite `BEGIN IMMEDIATE`, so the chain has no forks. `seq` values must be contiguous; verification checks contiguity (detects deletion), recomputes every hash (detects edits) and compares each `prev_hash`. `amanah verify-audit` runs the same check from the CLI. `details` never contains secrets, keys, tokens, codes, plaintext names or reasons longer than 100 chars (FR-AUD-06).

Limitation (for the report): someone holding both the DB and `AUDIT_KEY` could rebuild the chain. Mitigation documented: keep the key outside the DB, and the dashboard shows the current head hash so it can be written down / exported periodically.

## 12. Frontend design

- **Routing:** React Router. `PublicLayout` for public pages, `AppLayout` (sidebar + top bar + Under the hood drawer) for `/app/*`, `AdminLayout` for `/admin/*`. Route guards: no session → `/login`; session but locked vault → unlock screen; `force_password_change` → password page.
- **Data:** TanStack Query for server state; `VaultContext` for keys. Never put keys in query caches, Redux, or storage.
- **Crypto module API** (`src/crypto/`), pure functions, each with Vitest tests and each reporting to the Under the hood logger:
  `deriveFromPassword(password, salt, iterations) -> {authKey, kek}` · `generateUserKeys()` · `encryptPrivate(kek, keys)` / `decryptPrivate(...)` · `encryptFile(file, fileId, versionId) -> {fileKey, contentCt, contentIv, metaCt, metaIv}` · `decryptFile(...)` · `wrapKey(publicEncKey, fileKey)` / `unwrapKey(privEnc, wrapped)` · `signManifest(...)` / `verifyManifest(...)` · `createLinkSecrets(fileKey, fileId, password?)` · `openLink(secret, password?, info)` · `shamirSplit(key)` / `shamirCombine(shares)` · `fingerprint(spkiEnc, spkiSign)` · `detectType(bytes, name)` · `stripMetadata(file)`.
- **Under the hood:** `hood/logger.ts` exposes `hood.step(label, details?, ms?)`; the drawer subscribes. Off by default; toggle in the top bar persists in `localStorage`.
- **Styling:** Tailwind with the tokens in WORKFLOW section 1 as theme extensions (`primary`, `ink`, `muted`, glass utilities). Icons: `lucide-react`. Fonts: Inter (self-hosted via `@fontsource/inter`, no external CDN, keeps the CSP strict).
- **Untrusted text:** always rendered via React text nodes. `dangerouslySetInnerHTML` is forbidden (lint rule).
- **Downloads:** decrypted bytes → `Blob` → object URL → programmatic `<a download>` → revoke URL.

## 13. Testing

Markers: `@pytest.mark.covers("FR-AUTH-06", "INV-11")` (register the marker in `conftest.py`). Test DB: temporary SQLite per test session; blobs in a tmp dir.

| Group | What |
| --- | --- |
| T-AUTH | register (pending until TOTP), login two-step, lockout at 5, generic errors, dummy-verify timing path, TOTP replay rejected, backup codes single-use, recovery, password change rotates session, idle/absolute expiry |
| T-ACC | every row of the access table, every negative, admin gets 404 everywhere on file content |
| T-FILE | upload size cap, quota, signature verify rejects tampered hash/signature, versions, trash/restore/permanent delete removes blob |
| T-SHR | share wrap length check, expiry and download limits, revoke, reshare flag, rotation replaces keys atomically |
| T-LNK | access hash check, identical 404s, one-time, expiry, password links, quick share limits, rate limit |
| T-APR | 3 approvers required, 2 approvals grant, deny path, grant single-use and 24 h expiry |
| T-AUD | chain appends, verify detects edit, deletion (gap) and reorder; details never hold secrets |
| T-PRV | crypto-shred leaves no rows referencing the user except audit; blobs gone |
| T-SEC | security headers present, CSRF required on non-GET, cookies flags, Pydantic rejects extra fields |
| T-FMT | Python demo-seed crypto produces data the formats in section 5 accept (manifest, AAD strings, wrap sizes) |
| Vitest | every `src/crypto/` function: round trips, wrong key fails, tamper fails, Shamir properties, KDF test vector |
| Playwright (stretch) | AC-02 happy path end to end |

Commands (from `backend/`): `uv run pytest`, `uv run ruff check . && uv run ruff format --check . && uv run mypy app`. From `frontend/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## 14. Build phases

Each phase ends with tests passing and something demo-able. Update `docs/STATUS.md` at the end of each.

| Phase | Deliverable | Main IDs |
| --- | --- | --- |
| P1 Skeleton | repo layout, configs, `.env` generation, FastAPI app with health route and headers, Vite + Tailwind + design-system components, landing page (static), app shell with mock data | NFR-USE-01, NFR-SEC-02/04 |
| P2 Crypto core | `src/crypto/*` with Vitest tests; Under the hood logger | 5.x, FR-LAB-03 |
| P3 Auth | models, register + mandatory TOTP, login, sessions, CSRF, lockout, rate limit, unlock screen, recovery | FR-AUTH-*, FR-KEY-*, INV-07/08/12 |
| P4 Files | folders, upload/download with signatures and verification, versions, trash, details drawer, access service | FR-FILE-*, INV-02/03/06 |
| P5 Sharing | shares, links, public link page, Quick Share on landing | FR-SHR-*, FR-LNK-* |
| P6 Audit + security | audit chain + verify, activity page, Security Center, alerts, admin dashboard + users | FR-AUD-*, FR-SEC-*, FR-ADM-01..03/05/06 |
| P7 Showpieces | Attack Lab + demo seed, Crypto Lab, GDPR export + delete | FR-LAB-*, FR-PRV-* |
| P8 Stretch | Shamir approvals, key rotation, canaries, Playwright | FR-APR-*, FR-SHR-07, FR-ADM-04 |
| P9 Submission deliverables | everything in `docs/REPORTS.md`, following its global rules G-1..G-9: B1 brochure, R1 report (DOCX + PDF) with R2–R8, risk register (XLSX), P1 deck (PPTX + PDF), P2 demo script, P3 Q&A sheet, GH submission-ready repo, V1 demo video | course weeks 1–2, 10–15 |

## 15. Decisions

| ID | Decision | Why |
| --- | --- | --- |
| D-01 | All file crypto in the browser (zero-knowledge) | Core security claim; server compromise reveals nothing (INV-01) |
| D-02 | PBKDF2 (600k) in browser + Argon2id on server, split by HKDF into auth key and KEK | Web Crypto has no Argon2; HKDF split keeps the KEK away from the server |
| D-03 | RSA-OAEP-3072 for key wrapping, ECDSA P-256 for signatures | Native in Web Crypto, simple single-call wrap; RSA maps to the asymmetric week; ECDSA keeps signatures short |
| D-04 | One file key per file; versions differ by IV; rotation re-encrypts all versions | Sharing a file shares all its versions with one wrapped key |
| D-05 | SQLite + files on disk, no Docker | Laptop limits; one-folder portability for the demo |
| D-06 | Opaque session tokens in HttpOnly cookies, not JWT | Instantly revocable sessions (sign out everywhere, "not me") |
| D-07 | One-shot encryption, 50 MB cap, no chunking | Simpler and fast enough; chunked streaming noted as future work |
| D-08 | Server cannot type-check or virus-scan uploads | It only sees ciphertext; checks happen in browsers before encryption and after decryption; documented trade-off |
| D-09 | Sign-up reveals whether an email exists | Unavoidable without email verification; rate-limited; in risk register |
| D-10 | In-memory rate limiter | Single process; Redis would be overkill for this deployment |
| D-11 | HMAC (not plain hash) audit chain | A DB-only attacker cannot recompute valid hashes |
| D-12 | Not-found instead of forbidden for denied resources | Does not confirm existence to unauthorised users |
| D-13 | Client-generated UUIDv4 ids for files/versions/folders | Ids are needed in AAD and manifests before upload; server enforces uniqueness |
| D-14 | Trust-on-first-use fingerprint pinning in localStorage | Detects a server swapping public keys without a full PKI |
| D-15 | Public `POST /public/links/{id}/integrity-failure` with the access token | Visitors' browsers can report tampering too (INV-06) |
| D-16 | Restricted: no shares or links even for the owner, enforced in `access.py` | One decision point for FR-APR-02 |
| D-17 | Attack Lab raw-rows values truncated to 24 chars | Shows the insider view without handing out usable ciphertext (INV-10) |
| D-18 | CLI-created admins stay `pending_2fa` until they verify TOTP on the web | No activation without a verified code (INV-08) |
| D-19 | Audit lock held until the caller's transaction ends | Prevents duplicate `seq` and chain forks |
| D-20 | Rotation multipart: one `meta` part + one `blobs` part per version (filename = version id), epoch check | Atomic, race-safe rotation |
| D-21 | Audit entries not auto-pruned; retention by export + anchored new chain | Pruning would break contiguity checks (deviation from FR-PRV-05) |
| D-22 | File-type allowlist instead of a blocklist | Fail closed: unknown types are refused; easier to justify than an ever-growing blocklist |
| D-23 | The auth key is accepted as a password-equivalent login secret | Whoever captures `auth_key` in transit could pass step 1 of sign-in (not step 2: TOTP is still required) but learns nothing that decrypts data (the KEK is an independent HKDF branch). Mitigations: HTTPS in any real deployment, Argon2id storage (a DB thief cannot reuse the stored hash), mandatory TOTP, lockout. A password-authenticated key exchange (OPAQUE or SRP) would remove it; listed as future work and stated honestly in slides and Q&A |

New decisions go in `docs/decisions/D-NN-short-name.md` (context, decision, consequences) and in this table.

---

## Change log

| Date | Version | Change |
| --- | --- | --- |
| 2026-12-27 | 1.0 | First version. |
| 2026-12-27 | 1.1 | Added decisions D-15 to D-21 made during implementation; public integrity-failure endpoint (9.7). |
| 2026-12-27 | 1.2 | File-type allowlist in 5.4 (D-22, replaces the blocklist); auth key recorded as password-equivalent for sign-in step 1 (D-23); P9 covers all five submission deliverables. |

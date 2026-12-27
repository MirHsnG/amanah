# Amanah: Site Workflow and UI Spec

Information Security course project: **Secure File Sharing System**.
Product name **Amanah** (أمانة, "a trust placed in safe keeping"). Tagline: *Your files, held in trust.* Do not reuse "cloudly", that is the reference design's brand.

Backend requirements and design: `docs/SRS.md` and `docs/SDS.md`. If this file and the SDS disagree on a technical detail, the SDS wins.

**Core idea:** zero-knowledge. Files are encrypted in the browser before upload; the server stores only ciphertext and wrapped keys, so it can never read a file, even if its database leaks or an admin turns malicious.

This document describes what the user sees, screen by screen, from first visit to every feature, and the design system to build it in. It is the single source of truth for the frontend and the flows the backend must support.

---

## 0. Stack and constraints

- **Laptop:** i7-6600U (2 cores), 8 GB RAM, integrated GPU. Keep everything light: no Docker, no heavy background services, no ClamAV.
- **Backend:** FastAPI (Python 3.12+), SQLite via SQLAlchemy, `argon2-cffi`, `pyotp`, `qrcode`.
- **Frontend:** React + Vite + TypeScript, Tailwind CSS, `lucide-react` icons, Web Crypto API (built into the browser) for all cryptography.
- **Demo:** `vite build` output is served by FastAPI, so the presentation runs as one process.

---

## 1. Design system (from the reference images)

Reference look: light, airy, soft blue-lavender gradient backgrounds, white "glass" cards with very soft shadows, rounded corners, large bold black headings, one blue accent.

| Token | Value |
| --- | --- |
| Font | Inter (headings 700, body 400/500) |
| Page background | Gradient `#EEF4FF` to `#E6E9FF` with blurred lavender/blue blobs |
| Card | White at 70-90% opacity, `backdrop-blur`, 1px border `#FFFFFF` at 60%, radius 16-20px, shadow `0 10px 30px rgba(30,60,150,0.08)` |
| Primary | Blue `#2F6BFF` (buttons, toggles, links, active states) |
| Strong CTA | Black `#0B0B0F` pill button with white text (landing hero only) |
| Text | Heading `#0B0B0F`, body `#4B5563`, muted `#9CA3AF` |
| Status | Success `#16A34A`, warning `#F59E0B`, danger `#DC2626` |
| Badge/pill | Small rounded pill, light tint background, colored text (e.g. "Secure Cloud File Sharing" pill) |
| Inputs | White, radius 10px, light border, icon on the left, placeholder in muted grey |
| Dropzone | Dashed border, centered round icon, "Choose a file or drag & drop it here" + small "Browse File" outline button |
| Dark section | Near-black section with a light gradient card inside (landing CTA + footer) |

Components to build once and reuse: `Navbar`, `GlassCard`, `Button` (primary, black, outline, ghost, danger), `Input` with icon, `Toggle`, `Pill/Badge`, `Dropzone`, `Modal`, `Drawer` (right side panel), `Table`, `Toast`, `Stepper`, `EmptyState`, `FileIcon` (by type), `ClassificationBadge`, `VerifiedBadge`.

**Honesty rule:** the reference shows customer photos, a 4.9 star rating and testimonials. Do not fake these. Replace them with true facts (e.g. "AES-256-GCM", "Zero-knowledge", "2FA protected") and a security strip.

---

## 2. Sitemap

```
PUBLIC
  /                     Landing page (with working anonymous Quick Share card)
  /how-it-works         How the encryption works (visual)
  /security             Security features + threat model summary
  /crypto-lab           Classical vs modern crypto playground (educational)
  /privacy              Privacy policy (GDPR)
  /s/:id#key            Public share-link download page
  /login                Log in (step 1: password, step 2: 2FA code)
  /signup               Sign up (account, keys, recovery key, 2FA setup)
  /recover              Forgot password: recover with recovery key

APP (logged in, unlocked)
  /app                  My Files (default)
  /app/shared           Shared with me
  /app/links            My share links
  /app/approvals        Approvals (restricted files, 2-of-3)
  /app/activity         My activity log
  /app/security         Security Center (2FA, sessions, password, keys)
  /app/privacy          Privacy and data (export, delete account, consent)
  /app/settings         Profile and preferences

ADMIN (role = admin)
  /admin                Security dashboard
  /admin/users          User management
  /admin/audit          System audit log + chain verification
  /admin/attack-lab     Live attack demonstrations
```

```mermaid
flowchart LR
  L[Landing /] -->|Quick Share, no account| QS[Encrypt in browser -> share link]
  L --> SU[Sign up] --> KEYS[Generate keys] --> RK[Save recovery key] --> TOTP[Set up 2FA] --> APP
  L --> LI[Log in] --> PW[Password] --> CODE[2FA code] --> UNLOCK[Unlock private key in browser] --> APP[My Files]
  LI --> FP[Forgot password] --> REC[Recovery key] --> NEWPW[New password] --> APP
  APP --> UP[Upload] & SH[Share] & DL[Download/Verify] & LINKS[Links] & APR[Approvals] & ACT[Activity] & SEC[Security Center] & PRIV[Privacy]
  APP -->|admin| ADM[Admin dashboard] --> USERS[Users] & AUD[Audit + Verify chain] & LAB[Attack Lab]
  QS --> RCV[/s/:id#key/] --> DEC[Decrypt + verify in browser]
```

---

## 3. Public pages

### 3.1 Landing page `/`

Layout follows the reference.

1. **Navbar** (glass bar, floating, rounded): logo left; links: Features, How It Works, Security, Crypto Lab; right: `Log In` (blue) and `Sign Up` (outline).
2. **Hero** (two columns):
   - Left: pill "🔒 Zero-knowledge file sharing"; heading "Share Files Securely. / Even We Can't Read Them."; one line of body text; black pill button `Get Started Free`; below it a strip of three small facts with icons: AES-256-GCM · End-to-end encrypted · 2FA.
   - Right: **Quick Share card** (this is a working feature, not decoration, and it is what makes the landing page different):
     - Tabs: `Add File` / `Add Folder` (folder zips first; can be phase 2).
     - Dropzone.
     - Options row: `Expires in` (1 hour / 1 day / 7 days), `Max downloads` (1 / 5 / 10), toggle `Password protect` (shows a password input).
     - Button `Encrypt & Get Link`.
     - After upload, the card flips to a result: the share link `https://host/s/abc123#k=...`, a `Copy` button, a QR code, and a note: "The part after # is the key. It never reaches our server."
     - Anonymous uploads: max 10 MB, max 7 days, rate-limited per IP.
3. **How it works** (three cards, numbered): Encrypt in your browser → Upload ciphertext only → Recipient decrypts with the key.
4. **Features grid** (cards like the reference's "Secure Cloud Storage / Easy File Sharing / Access Anywhere / Smart File Organization", each with a small UI mock inside the card):
   - End-to-end encryption
   - Digital signatures (verified sender, tamper detection)
   - Fine-grained access (roles, expiry, download limits, revoke)
   - Two-factor login
   - Tamper-evident audit log
   - GDPR: export and crypto-shredding delete
5. **"Under the hood" teaser**: an animated strip showing `file → AES key → ciphertext → wrapped key → server`, with a button to `/how-it-works`.
6. **Dark CTA section** (as in the reference): "Start Sharing Files Securely Today" + blue button `Create Free Account`.
7. **Footer**: product links, Crypto Lab, Security, Privacy policy, project credit (course name, team).

### 3.2 How It Works `/how-it-works`

A step-by-step illustrated page (also useful in the presentation): key generation, file encryption with AES-GCM, key wrapping with the recipient's public key, signatures with ECDSA, what the server stores (show a mock DB row of ciphertext), what an attacker gets.

### 3.3 Security `/security`

Feature list grouped by course topic, threat model summary (STRIDE table), and the list of attacks the system defends against with links to the Attack Lab.

### 3.4 Crypto Lab `/crypto-lab` (educational, covers Week 3)

Tabs:
- **Caesar / Vigenère:** type text and a key, see ciphertext; "Break it" button runs frequency analysis / brute force and recovers the text.
- **ECB vs GCM:** encrypt a bitmap image with AES-ECB and AES-GCM side by side; ECB visibly leaks the picture's outline.
- **Hashing:** type text, see SHA-256; change one character, see the avalanche effect.

### 3.5 Public share page `/s/:id#key`

1. Page reads the key from the URL fragment (never sent to the server).
2. Card shows: file name, size, sender (or "Anonymous"), expiry countdown, downloads left.
3. If password-protected: password input first.
4. Button `Decrypt & Download`: browser downloads ciphertext, decrypts, verifies integrity (and signature if from a registered user), then saves the file.
5. States: expired, download limit reached, revoked, wrong password, **tampered** (red card: "This file was modified after it was shared. Download blocked."), key missing from link.

---

## 4. Authentication

### 4.1 Sign up `/signup` (stepper with 4 steps)

1. **Account:** full name, email, password + confirm. Live strength meter (zxcvbn), rules shown as a checklist, block common passwords. Accept privacy policy checkbox (unticked by default).
2. **Generating your keys:** short animated screen. In the browser:
   - generate an RSA-OAEP 3072 key pair (for wrapping file keys) and an ECDSA P-256 key pair (for signatures);
   - stretch the password (PBKDF2-SHA256, 600k iterations, random salt) and split it into an *auth key* and a *key-encryption key* (HKDF);
   - encrypt the private keys with the key-encryption key (AES-GCM);
   - send to the server: email, auth key, public keys, encrypted private keys, salt.
   The server never sees the password or the key-encryption key; it stores the auth key only as an Argon2id hash (SDS 5).
3. **Save your recovery key:** shown once, a 52-character code in groups of four. Buttons: `Download .txt`, `Copy`, `Print`. Checkbox "I saved my recovery key" required to continue. Explain: "We can't reset your password for you; without this key, a lost password means lost files." (The private keys are also stored encrypted under the recovery key.)
4. **Set up 2FA (required):** QR code for Google/Microsoft Authenticator (TOTP), enter a 6-digit code to confirm. Show 10 one-time backup codes (download/copy). **2FA is mandatory:** there is no skip button, and the account is not activated until a valid code is entered. An account that abandons sign-up at this step is unusable and is deleted after 24 hours.

Then: welcome toast, land on `/app` with an empty state and a short guided tour (3 tooltips: upload, share, under-the-hood toggle).

### 4.2 Log in `/login`

1. **Email + password.** Generic error ("Email or password is incorrect"), no hint which one was wrong.
   - 5 failed attempts → account locked for 15 minutes, email-style notice in the activity log.
   - Rate limit per IP.
2. **2FA code** (6 digits, or `Use a backup code`).
3. **Unlocking your vault:** browser re-derives the password key and decrypts the private keys locally. Keys live in memory only (never localStorage).
4. New device or new location → "New sign-in" alert shown in Security Center and Activity.

Session: HttpOnly, Secure, SameSite=Strict cookie; CSRF token; idle timeout 15 min shows a **lock screen** (re-enter password to unlock keys, session stays).

### 4.3 Forgot password `/recover`

Email → enter recovery key → browser decrypts private keys with it → choose new password → keys re-encrypted under the new password. No file needs re-encrypting. All other sessions are signed out. If the recovery key is also lost: the account can only be reset empty (old files are unrecoverable); say this plainly.

---

## 5. App shell (logged in)

- **Left sidebar** (white glass): logo; `My Files`, `Shared with me`, `Share links`, `Approvals` (badge with pending count), `Activity`; divider; `Security Center`, `Privacy & Data`, `Settings`; admin-only section: `Dashboard`, `Users`, `Audit Log`, `Attack Lab`. Storage usage bar at the bottom.
- **Top bar:** search (file names are encrypted too, so search runs in the browser over decrypted names), blue `Upload` button, **"Under the hood" toggle**, notifications bell, avatar menu (Profile, Lock now, Log out).
- **Under the hood panel:** when on, a right-side drawer logs every crypto step live, e.g.
  `Generated AES-256 key` → `Encrypted 2.4 MB in 38 ms` → `SHA-256: 9f2c…` → `Signed with ECDSA` → `Wrapped key for alice@…` → `Uploaded ciphertext (server never saw plaintext)`.
  This is the main presentation tool.

---

## 6. App pages and functions

### 6.1 My Files `/app`

- Breadcrumbs, grid/list toggle, sort, `New folder`, `Upload`.
- File card/row: type icon, name, size, modified, **classification badge** (Public / Internal / Confidential / Restricted), shared-with avatars, lock icon.
- Row menu: Open/Download, Share, Rename, Move, Change classification, Details, Versions, Delete.
- **Details drawer:** owner, size, created, SHA-256 fingerprint, signature status, who has access (with roles), active links, version history, file activity.
- Empty state with dropzone.

**Upload flow (modal):**
1. Drop files (multi). Client checks size (max 50 MB) and the file-type allowlist (SDS 5.4); refused files show which types are allowed.
2. Option toggles: `Strip metadata (EXIF/GPS)` on by default for images and PDFs (GDPR); classification select (default Internal).
3. Progress per file with stages: Encrypting → Signing → Uploading → Done.
4. Server enforces size and quota and stores the ciphertext under a random name. (The server cannot inspect file types: it only ever sees ciphertext. Type checks happen in the browser before encryption, and again after decryption on download, where a mismatch between extension and real type shows a warning. This trade-off goes in the report.)

**Download flow:** fetch ciphertext + wrapped key → unwrap with private key → decrypt → verify GCM tag and ECDSA signature → save. If verification fails: red modal "File integrity check failed", download blocked, event logged.

**Delete:** goes to Trash (restore within 30 days) → `Delete permanently` destroys the file key and ciphertext.

### 6.2 Share modal (from any file)

Two tabs:

**People**
- Search registered users by email. Before the first share, show the recipient's **key fingerprint** ("Verify this matches what Alice sees in her Security Center"), like Signal safety numbers.
- Role: `Viewer` (download) or `Editor` (download + upload new version). Owner is fixed.
- Optional: expiry date, download limit, `Allow re-sharing` off by default.
- Under the hood: the browser unwraps the file key and wraps it with the recipient's public key.
- List of current people with role dropdown and `Remove` (revoke). Revoking an Editor/Viewer on a Confidential+ file offers `Rotate key` (re-encrypt with a new key so cached keys stop working).

**Link**
- Expiry (required, max 30 days), max downloads, one-time toggle, optional password (adds a PBKDF2 layer over the key).
- Generates `/s/:id#key`, copy + QR.
- Links are disabled for **Restricted** files.

**Restricted files:** sharing or opening needs approval (see 6.5).

### 6.3 Shared with me `/app/shared`

- Same list UI, plus a "From" column with a **Verified sender** badge (signature valid) or warning.
- Filter by person. `Remove from my list`.
- Opening works like download, with the recipient's role limiting actions.

### 6.4 Share links `/app/links`

Table of every active link: file, created, expires, downloads used / max, password yes/no, status (active, expired, revoked, exhausted). Actions: copy, extend, revoke. Revoked/expired links kept in a history tab.

### 6.5 Approvals `/app/approvals` (Shamir threshold)

For files marked **Restricted**, the file key is split with Shamir's Secret Sharing into 3 shares held by 3 chosen approvers; any 2 are needed.

- Owner sets approvers when marking a file Restricted.
- A user requests access → request appears for approvers: who, which file, reason (untrusted text, shown escaped), `Approve` / `Deny`.
- Each approval contributes a share (wrapped for the requester). At 2 approvals the requester's browser rebuilds the key and gets one-time access.
- Tabs: `Waiting for me`, `My requests`, `History`.

### 6.6 Activity `/app/activity`

Timeline of the user's own events: sign-ins (device, IP, time), failed logins, uploads, downloads, shares, revokes, link downloads, integrity failures. Filters by type and date. `Export CSV`.

### 6.7 Security Center `/app/security`

- **Security score** card (e.g. 80%: 2FA on, recovery key saved, strong password).
- 2FA: status, regenerate backup codes, reset authenticator.
- Change password: needs current password; re-wraps private keys only (fast).
- Recovery key: regenerate (invalidates old one).
- **Active sessions:** device, browser, IP, last active; `Sign out` per session and `Sign out everywhere else`.
- Recent sign-ins with "This wasn't me" → signs out all sessions and forces password change.
- **My key fingerprint** for others to verify.

### 6.8 Privacy & Data `/app/privacy` (Week 15, GDPR)

- **Export my data** (right of access / portability): a ZIP with profile JSON, activity log, list of files and shares; files included decrypted, done in the browser.
- **Delete my account** (right to erasure) via **crypto-shredding**: type your email + password to confirm → server destroys the user's encrypted private keys and all wrapped file keys → every file becomes permanently unreadable at once (even in backups) → ciphertext purged → account removed. Show a clear explanation diagram before confirming.
- Consent settings (e.g. security emails on/off), cookie notice choice.
- What we store and why (data inventory table: field, purpose, retention).

### 6.9 Settings `/app/settings`

Name, avatar (initials), email (change needs password + 2FA), theme (light only is fine), default classification, default link expiry, idle lock timeout.

---

## 7. Admin pages

The admin manages accounts but **cannot read anyone's files**. Make this visible: clicking a user's file shows "Encrypted, no key available to admin".

### 7.1 Security dashboard `/admin`

Cards: users, files, storage, active links, failed logins (24h), locked accounts, integrity failures, canary alerts. Chart of sign-ins vs failed sign-ins over 7 days. Latest security alerts list.

### 7.2 Users `/admin/users`

Table: name, email, role, 2FA on/off, status, last login. Actions: change role (user/admin), lock/unlock, force sign-out, delete (crypto-shred). Every admin action is written to the audit log with the admin's identity.

### 7.3 Audit log `/admin/audit`

- All system events, filterable.
- **Hash chain:** each entry stores `hash = SHA-256(previous_hash + entry)`. A `Verify chain` button walks the whole log: green "Chain intact (1,284 entries)" or red "Chain broken at entry #512: entry was altered or deleted".
- **Canary files:** admin can plant decoy files; any download raises a high-severity alert.

### 7.4 Attack Lab `/admin/attack-lab` (presentation centrepiece)

Each card: what the attack is, a `Run attack` button, live result, and which defence stopped it.

| Attack | Demo | Expected result |
| --- | --- | --- |
| Ciphertext tampering | Flip one byte of a stored file, then download | GCM tag check fails, download blocked |
| Forged sender | Replace the signature with one from another key | "Signature invalid" warning |
| Brute-force login | Script 10 wrong passwords | Lockout after 5, rate limit |
| Replay | Resend a captured download request with an old token | Rejected (expired / one-time token) |
| SQL injection | `' OR 1=1 --` in search and login | No effect (ORM parameters) |
| Stored XSS | Upload a file named `<img src=x onerror=alert(1)>` | Shown as text (escaping + CSP) |
| Malicious upload | `.exe` renamed to `.pdf` | Blocked by the browser's magic-byte check before encryption; a crafted client that skips it is caught on the recipient's side by the post-decryption type check |
| Insider DB access | Open the SQLite DB in a viewer | Only ciphertext and hashes visible |
| Log tampering | Edit one audit row directly in the DB | `Verify chain` turns red |
| Link guessing | Request random link IDs | 404 + rate limit; IDs are 128-bit random |

---

## 8. Roles and permissions

| Action | Anonymous | User | Viewer (on a file) | Editor (on a file) | Owner | Admin |
| --- | --- | --- | --- | --- | --- | --- |
| Quick Share (10 MB, 7 days) | ✓ | ✓ | | | | ✓ |
| Download via link | ✓ (with link) | ✓ | | | | |
| Upload to own space | | ✓ | | | ✓ | ✓ |
| Download file | | | ✓ | ✓ | ✓ | ✗ (no key) |
| Upload new version | | | | ✓ | ✓ | |
| Share / revoke / links | | | | re-share only if allowed | ✓ | |
| Change classification, delete | | | | | ✓ | |
| Approve restricted access | | if chosen approver | | | | |
| Manage users, audit log, Attack Lab | | | | | | ✓ |

Server enforces every check; the UI only hides buttons.

---

## 9. What the server stores (per table, short)

- `users`: id, name, email, argon2 hash, role, totp secret (encrypted), public keys, encrypted private keys (under password and under recovery key), salts, lock state.
- `files`: id, owner, encrypted name, size, classification, storage path (random), SHA-256 of ciphertext, signature, created, deleted_at.
- `file_keys`: file id, user id, wrapped key, role, expiry, download limit.
- `share_links`: id (random 128-bit), file id, wrapped/encrypted key data (if password), expiry, max/used downloads, revoked.
- `approvals`: file id, requester, approver, encrypted share, status.
- `sessions`, `audit_log` (with prev_hash, hash), `canaries`.

Never stored: plaintext files, plaintext names, file keys, private keys, passwords, link keys.

---

## 10. Build order (each phase ends demo-able)

1. **Skeleton + design system:** Vite app, Tailwind theme, shared components, landing page static, app shell with fake data.
2. **Auth:** sign up stepper with key generation and recovery key, login with lockout, sessions, 2FA.
3. **Files:** encrypted upload, list, download with verification, folders, delete/trash, Under the hood panel.
4. **Sharing:** share with people (key wrapping, roles, revoke), share links + public page, Quick Share on landing.
5. **Audit + security:** activity log, hash-chained audit log + verify, Security Center, admin users and dashboard.
6. **Showpieces:** Attack Lab, Crypto Lab, GDPR export + crypto-shredding delete.
7. **Stretch:** Shamir approvals, key rotation on revoke, canary files, folder upload.

Reports written alongside: threat model (STRIDE), risk register (assets, threats, likelihood x impact, mitigations mapped to features), GDPR mapping, OWASP Top 10 checklist, crypto design.

# Amanah: Zero-Knowledge Secure File Sharing System

**Project report**

| | |
| --- | --- |
| Course | Information Security |
| Programme | BSCS |
| University | [UNIVERSITY] |
| Team | [TEAM NAMES] |
| Instructor | [INSTRUCTOR] |
| Date | [DATE] |

---

## Abstract

Cloud storage providers typically hold the keys to the files they store, so a breach, a malicious insider or a legal demand can expose user data in plaintext. This report presents Amanah (Arabic for "a trust held in safe keeping"), a zero-knowledge file sharing web application in which every file is encrypted and signed in the user's browser and the server stores only ciphertext and wrapped keys. The browser derives an authentication key and a separate key-encryption key from the user's password with PBKDF2 and HKDF; files are protected with AES-256-GCM under per-file keys, shared by wrapping those keys with RSA-OAEP-3072, and signed with ECDSA P-256 so that recipients can detect tampering by the server itself. The server enforces mandatory TOTP two-factor authentication, account lockout, a single access-control service, share links whose secret never leaves the URL fragment, two-of-three Shamir approvals for Restricted files, a hash-chained audit log and GDPR erasure by crypto-shredding. The report covers the requirements, design, cryptography, threat model, risk assessment, OWASP Top 10 analysis, privacy assessment and evaluation. All 107 backend tests, the frontend and end-to-end suites, ten acceptance checks and twelve live Attack Lab scenarios pass, demonstrating that the principal security claims hold in practice.

---

# 1 Introduction

## 1.1 Problem

Mainstream cloud storage services encrypt data in transit and at rest, but they manage the encryption keys themselves. Whoever controls the provider's infrastructure can therefore read stored files: a compromised server or database, a curious or malicious administrator, or a lawful order addressed to the provider. Breaches of stored data are routinely reported, and when the stolen data is plaintext the damage is immediate and irreversible. Users who share files face additional risks: links forwarded beyond their intended audience, recipients who keep access after they should have lost it, and no reliable way to know whether a received file is the one the sender uploaded.

## 1.2 Objectives

The project set out to build a working system that answers these problems with demonstrable, testable controls:

1. **Zero-knowledge storage.** The server must never receive a plaintext file, file name, file key, private key, password or link secret (INV-01). A full copy of the server's database and disk should reveal nothing about file contents.
2. **Secure sharing.** Users must be able to share with registered people and through links with expiry, download limits and passwords, revoke access, and verify that a file really comes from its claimed sender.
3. **Strong authentication and access control.** Two-factor authentication must be mandatory, brute force must be stopped, and every permission must be decided on the server in one place.
4. **Demonstrable defences.** Each important property must be verifiable by an automated test and, where possible, shown live in an Attack Lab during the presentation.
5. **Coverage of the course syllabus.** The system should exercise classical and modern cryptography, hashing and signatures, authentication, access control, risk management, software security and data protection.

The guiding principle is summarised in one sentence: *the browser encrypts, the server stores and enforces, and neither trusts the other blindly.*

## 1.3 Scope

In scope are a single-process web application (FastAPI backend, React frontend), user accounts with mandatory TOTP, encrypted upload, download, versions, folders and trash, sharing with people and by link, anonymous Quick Share, approvals for Restricted files, a Security Center, an audit log with verification, an administrator dashboard, GDPR export and deletion, an educational Crypto Lab and an Attack Lab.

Out of scope (SRS 1) are mobile applications, real email delivery (notifications are shown in the application), payment, server-side virus scanning (impossible on ciphertext, D-08) and multi-server deployment. Malware on the user's own device is outside the threat model.

## 1.4 Report structure

Chapter 2 compares Amanah with existing services. Chapter 3 summarises the requirements and security invariants. Chapter 4 presents the system design and Chapter 5 authentication and access control. Chapter 6 details the cryptography. Chapters 7 and 8 contain the threat model and risk assessment, Chapter 9 the software security analysis and Chapter 10 the privacy and GDPR assessment. Chapter 11 reports testing and evaluation, Chapter 12 the implementation, Chapter 13 limitations and future work, and Chapter 14 concludes. The appendices contain the security policies, the full risk register, an API summary and the test list.

---

# 2 Background and related systems

## 2.1 End-to-end encryption and zero knowledge

In *server-side encryption*, data is encrypted on the provider's disks with keys the provider manages; this protects against stolen disks but not against the provider. In *end-to-end encryption* (E2EE), data is encrypted on the user's device and decrypted only on the recipient's device. A service is called *zero-knowledge* when the provider holds no key that can decrypt user content, so that even full control of the servers yields only ciphertext. Zero-knowledge systems must solve three further problems: how users authenticate without revealing the password that protects their keys, how keys are delivered to recipients, and how a recipient can trust a public key supplied by the very server that is not trusted. Web-based E2EE adds a fourth: the server delivers the code that performs the encryption.

## 2.2 Comparison

Table 2.1 compares Amanah with five well-known services on the features most relevant to this project. The comparison is deliberately conservative. Entries are based on the vendors' public documentation at the time of writing [17]–[22]; "vendor-described" marks properties claimed in that documentation that were not independently verified, and several features depend on the subscription plan.

| Feature | Google Drive | Dropbox | Tresorit | Proton Drive | Firefox Send (discontinued 2020) | Amanah |
| --- | --- | --- | --- | --- | --- | --- |
| End-to-end encryption by default | No; client-side encryption only in some Google Workspace editions [17] | No; end-to-end encrypted folders on some business plans [18] | Yes (vendor-described) [19] | Yes (vendor-described) [20] | Yes [21] | Yes (INV-01, D-01) |
| Zero-knowledge (provider cannot read content) | No (provider-managed keys by default) | No (provider-managed keys by default) | Yes (vendor-described) | Yes (vendor-described) | Yes | Yes; verified by AC-01, AC-07 |
| Share links with key in URL fragment | No | No | Encrypted links (vendor-described) | Link secret kept from server (vendor-described) | Yes [21] | Yes (FR-LNK-02) |
| Two-factor authentication | Optional | Optional | Optional | Optional | Not applicable (no account needed) | Mandatory (INV-08) |
| Sender signatures checked by recipient | No | No | Not documented in the sources used | Yes, content signed (vendor-described) | No | Yes, ECDSA verified on every download (INV-06) |
| User-verifiable tamper-evident audit log | Admin audit logs on business editions; not hash-chained | Activity logs on team plans | Activity logs on business plans | Not documented in the sources used | No | HMAC hash chain with verification (INV-09) |
| GDPR erasure mechanism | Account deletion per provider policy | Account deletion per provider policy | Account deletion per provider policy | Account deletion per provider policy | Files expired automatically | Crypto-shredding (FR-PRV-02) |

*Table 2.1: Comparison with related systems.*

Google Drive and Dropbox are representative of conventional cloud storage: strong transport and at-rest encryption, but the provider can decrypt. Tresorit and Proton Drive are commercial zero-knowledge services and demonstrate that the approach is practical at scale. Firefox Send, discontinued by Mozilla in 2020, popularised the idea of putting the decryption key in the URL fragment so that the server never sees it; Amanah's share links and Quick Share follow the same principle. Amanah does not claim to be more secure than the commercial zero-knowledge services. Its distinguishing features for this project are that its security properties are enforced as explicit invariants, verified by automated tests and demonstrated live: mandatory 2FA, signature verification on every download, a verifiable audit chain, threshold approvals, crypto-shredding, and an Attack Lab that runs real attacks against the running system.

---

# 3 Requirements summary

The full Software Requirements Specification defines functional requirements (`FR-*`), non-functional requirements (`NFR-*`), security invariants (`INV-*`), use cases (`UC-*`) and acceptance checks (`AC-*`). This chapter summarises them.

## 3.1 Actors

| Actor | Description |
| --- | --- |
| Visitor | Not signed in; can use Quick Share and open share links |
| User | Registered, 2FA enabled, signed in, vault unlocked |
| Owner | The user who uploaded a file |
| Recipient | A user a file was shared with, as Viewer or Editor |
| Approver | One of three users chosen to hold a Shamir share of a Restricted file's key |
| Admin | Manages accounts and views the system audit log; holds no file keys (INV-10) |
| Attacker | Outsider, malicious recipient, curious admin, holder of a stolen database, or someone controlling the server |

*Table 3.1: Actors.*

## 3.2 Key functional requirements

| Area | Key requirements |
| --- | --- |
| Authentication | Registration with ≥ 12-character password and strength check (FR-AUTH-01); mandatory TOTP before activation (FR-AUTH-03); 10 single-use backup codes (FR-AUTH-04); two-step sign-in (FR-AUTH-05); lockout after 5 failures for 15 minutes (FR-AUTH-06); generic errors (FR-AUTH-07); 15-minute idle and 12-hour absolute sessions (FR-AUTH-08); recovery with recovery key (FR-AUTH-10); new-device alerts (FR-AUTH-11) |
| Key management | RSA-OAEP-3072 encryption pair (FR-KEY-01); ECDSA P-256 signing pair (FR-KEY-02); private keys stored only encrypted, twice (FR-KEY-03); fingerprints (FR-KEY-05); keys in memory only (FR-KEY-06) |
| Files | Client-side encryption of content and name, 50 MB per file, 1 GB quota (FR-FILE-01); signed manifest (FR-FILE-02); magic-byte type check (FR-FILE-03); metadata stripping (FR-FILE-04); classifications (FR-FILE-05); verify before save (FR-FILE-07); versions (FR-FILE-09); trash (FR-FILE-10) |
| Sharing | Share by email as Viewer or Editor (FR-SHR-01); key wrapped in the owner's browser (FR-SHR-02); fingerprint check (FR-SHR-03); expiry and download limits (FR-SHR-04); revoke and key rotation (FR-SHR-06/07); Verified Sender badge (FR-SHR-08) |
| Links | Expiry, limits, one-time use and password (FR-LNK-01); secret in URL fragment (FR-LNK-02); identical 404s and rate limits (FR-LNK-05); anonymous Quick Share (FR-LNK-06) |
| Approvals | Restricted files split 2-of-3 with Shamir (FR-APR-01); no direct shares or links (FR-APR-02); one-time 24-hour grant (FR-APR-05) |
| Audit | Security events recorded (FR-AUD-01); HMAC hash chain (FR-AUD-03); verification (FR-AUD-04); no secrets in entries (FR-AUD-06) |
| Security Center | Security score, sessions, password change, backup codes, authenticator reset, recent sign-ins (FR-SEC-01..06) |
| Privacy | Export (FR-PRV-01); deletion by crypto-shredding (FR-PRV-02); necessary cookies only (FR-PRV-03); data inventory (FR-PRV-04); retention (FR-PRV-05) |
| Admin | Dashboard (FR-ADM-01); user management (FR-ADM-02); audit view (FR-ADM-03); canary files (FR-ADM-04); metadata only (FR-ADM-05) |
| Labs | Attack Lab (FR-LAB-01); Crypto Lab (FR-LAB-02); Under the hood panel (FR-LAB-03) |

*Table 3.2: Key functional requirements by area.*

The main non-functional requirements are security headers and cookie flags (NFR-SEC-02/03), secrets from the environment only with a refusal to start otherwise (NFR-SEC-04), strict request validation (NFR-SEC-05), audited dependencies (NFR-SEC-06), operation on a 2-core, 8 GB laptop without Docker (NFR-PERF-01), a 10 MB upload in under 5 seconds (NFR-PERF-02), at least 80% backend coverage (NFR-MAINT-01), and clean linters and type checks (NFR-MAINT-02).

## 3.3 Security invariants

The fifteen invariants in Table 3.3 must hold at all times. Breaking one is treated as a defect even if all tests pass.

| ID | Invariant |
| --- | --- |
| INV-01 | The server never receives a plaintext file, plaintext file name, file key, private key, user password, key-encryption key, recovery key or link key. |
| INV-02 | Every stored file is encrypted with AES-256-GCM under a key unique to that file, with a fresh random IV for every version and every re-encryption. |
| INV-03 | A user can obtain a file key only if a wrapped copy addressed to them exists and has not expired or been revoked; the server checks this before returning any wrapped key or ciphertext. |
| INV-04 | The user's identity comes only from the server session, never from request bodies or query parameters. |
| INV-05 | Every authorisation check happens on the server; hiding a button in the UI is never the protection. |
| INV-06 | A file whose ciphertext or signature has been altered is never presented as valid: download is blocked and the event is logged. |
| INV-07 | Passwords are never stored; only an Argon2id hash of a client-derived auth key is stored. |
| INV-08 | No account can be active without TOTP enabled. |
| INV-09 | Audit entries are append-only and hash-chained; any alteration or deletion is detectable. |
| INV-10 | Admins cannot obtain any file key or plaintext through any API. |
| INV-11 | Fail closed: on missing session, unknown resource, failed check, invalid token or internal error, deny and reveal nothing. |
| INV-12 | Errors and timing do not reveal whether an email is registered at login, pre-login and recovery (sign-up is an accepted exception, D-09). |
| INV-13 | No raw SQL outside migrations; all queries go through the ORM with bound parameters. |
| INV-14 | Untrusted text is always rendered as text, never as HTML. |
| INV-15 | Only synthetic data in the repository, fixtures and demo seed. |

*Table 3.3: Security invariants.*

The SRS also defines ten acceptance checks (AC-01 to AC-10) for the final demonstration; their results are reported in Chapter 11.

---

# 4 System design

## 4.1 Principles

The design follows six principles (SDS 1): the browser encrypts and the server stores (INV-01); the server still verifies what it can, such as upload signatures and permissions, so that a malicious client cannot forge or overreach; the client verifies the server, so that a malicious server cannot substitute content unnoticed (INV-06); all permissions are decided in one place; the system fails closed (INV-11); and it stays light enough for a modest laptop (NFR-PERF-01).

## 4.2 Architecture

Figure 4.1 shows the architecture. The browser application contains the cryptographic module, an in-memory vault for unlocked keys and an API client that adds the CSRF header. The backend is a single FastAPI process. Middleware applies security headers, CSRF checks and body size limits; routers delegate to services; services use the SQLAlchemy ORM. Metadata, wrapped keys and the audit log live in SQLite; ciphertext lives on disk under random names. A background task inside the same process runs the retention jobs every ten minutes, so no external job queue is needed.

```mermaid
flowchart LR
    subgraph Browser["Browser (React + TypeScript)"]
        UI["Pages and components"]
        CR["crypto/: PBKDF2, HKDF, AES-GCM,<br/>RSA-OAEP, ECDSA, Shamir"]
        VA["vault/: unlocked keys in memory"]
        API["api/: fetch + CSRF header"]
        UI --> CR
        UI --> VA
        UI --> API
    end
    subgraph Server["FastAPI (single process)"]
        MW["Middleware: headers, CSRF, body limits"]
        RT["Routers: auth, account, files, shares,<br/>links, public, approvals, admin, lab"]
        SV["Services: access, audit, signatures,<br/>sessions, totp, ratelimit, storage, cleanup"]
        MW --> RT --> SV
    end
    DB[("SQLite: metadata, wrapped keys,<br/>audit log")]
    BL[("Disk: ciphertext blobs")]
    API -->|"HTTPS: ciphertext, wrapped keys,<br/>auth key, signatures"| MW
    SV --> DB
    SV --> BL
```

*Figure 4.1: System architecture. Only ciphertext, wrapped keys, public keys, signatures and the derived auth key cross from browser to server.*

In development the Vite dev server proxies `/api` to the backend; for the demonstration the built frontend is served by FastAPI, so a single command starts the whole system (NFR-PORT-01).

## 4.3 Data model overview

The main tables are `users` (profile, KDF salt, Argon2id hashes, public keys, encrypted private keys, encrypted TOTP secret, lockout state), `sessions`, `challenges` (short-lived sign-in, registration and recovery steps), `files` and `file_versions` (classification, IVs, encrypted metadata, hashes, signature, blob path), `file_keys` (one RSA-wrapped key per user with role, expiry and download limit), `share_links`, `restricted_shares`, `access_requests`, `approval_votes`, `alerts` and `audit_log`. Blob names are random and never derived from file identifiers or names (SDS 8). The key hierarchy that connects these tables is shown in Chapter 6, Figure 6.1.

## 4.4 Main flows

The following sequence diagrams show the six main flows. Message labels name only what actually crosses the network.

### 4.4.1 Registration

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>B: Create salt, key pairs, vault key, recovery key
    B->>B: PBKDF2 then HKDF gives auth key and KEK, encrypt private keys
    B->>B: Show recovery key, user confirms it is saved
    B->>S: register: email, name, auth key, public keys, encrypted private keys
    S->>S: Argon2id hashes, user pending_2fa, TOTP secret
    S-->>B: otpauth URI (challenge cookie)
    B->>B: Render QR code locally
    B->>S: register/verify: TOTP code
    S->>S: Verify code, activate, create session
    S-->>B: 10 backup codes (shown once)
```

*Figure 4.2: Registration with mandatory TOTP (FR-AUTH-01..04, INV-08).*

### 4.4.2 Sign-in

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>S: prelogin: email
    S-->>B: salt and iterations (fake but stable for unknown email)
    B->>B: Check parameters, derive auth key and KEK
    B->>S: login: email, auth key
    S->>S: Rate limit, lockout check, Argon2id verify
    S-->>B: next step totp (challenge cookie)
    B->>S: login/totp: code or backup code
    S->>S: Verify, replay guard, new-device check
    S-->>B: Session cookie, encrypted private keys
    B->>B: Decrypt private keys with KEK, keep in memory
```

*Figure 4.3: Two-step sign-in (FR-AUTH-05..07, FR-AUTH-11).*

### 4.4.3 Upload

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>B: Magic-byte type check, strip metadata
    B->>B: New file key, AES-GCM encrypt content and name with AAD
    B->>B: Wrap file key for self with RSA-OAEP
    B->>B: Sign manifest of ciphertext hashes with ECDSA
    B->>S: POST files: ciphertext, encrypted name, wrapped key, signature
    S->>S: Stream to disk with size cap, hash, check quota
    S->>S: Rebuild manifest with session user, verify signature
    S-->>B: Stored, audit file_uploaded
```

*Figure 4.4: Encrypted, signed upload (FR-FILE-01..04, INV-02).*

### 4.4.4 Share with a person

```mermaid
sequenceDiagram
    participant O as Owner browser
    participant S as Server
    participant R as Recipient browser
    O->>S: lookup recipient by email
    S-->>O: Recipient id and public keys
    O->>O: Show fingerprint, compare and pin
    O->>O: Unwrap file key, re-wrap with recipient public key
    O->>S: POST shares: wrapped key, role, expiry, limit
    S->>S: access.require share, check 384-byte wrap
    R->>S: Download blob
    S->>S: access.require download, count download
    S-->>R: Ciphertext and wrapped key
    R->>R: Unwrap, verify signature, decrypt, save
```

*Figure 4.5: Sharing with a registered user (FR-SHR-01..04, FR-SHR-08).*

### 4.4.5 Link download

```mermaid
sequenceDiagram
    participant V as Visitor browser
    participant S as Server
    V->>V: Read secret from URL fragment (never sent)
    V->>S: GET link info
    S-->>V: has password, link salt
    V->>V: HKDF gives link key and access token
    V->>S: POST open: access token
    S->>S: Constant-time compare of SHA-256 hash, check expiry and limits
    S-->>V: Wrapped key, encrypted metadata, signature, signer key
    V->>S: POST download: access token
    S-->>V: Ciphertext, download counted
    V->>V: Unwrap with link key, verify, decrypt, save
```

*Figure 4.6: Opening a share link (FR-LNK-02/03/05).*

### 4.4.6 Restricted approval

```mermaid
sequenceDiagram
    participant Q as Requester
    participant S as Server
    participant A as Approvers (2 of 3)
    Q->>S: Access request with reason
    A->>S: Fetch own wrapped share
    A->>A: Unwrap share, re-wrap for requester
    A->>S: Approve: re-wrapped share
    S->>S: Second approval sets grant for 24 h
    Q->>S: Fetch grant
    S-->>Q: Two re-wrapped shares
    Q->>Q: Unwrap, Shamir combine, recover file key
    Q->>S: Download once, grant marked used
```

*Figure 4.7: Two-of-three approval for a Restricted file (FR-APR-01..06).*

---

# 5 Authentication and access control

## 5.1 Sign-in flow

Authentication is designed so that the server can verify a user without learning anything that decrypts their data. The browser stretches the password with PBKDF2 (600 000 iterations) and splits the result with HKDF into an auth key, which is sent, and a key-encryption key, which never leaves the browser (D-02, Chapter 6). The server stores only an Argon2id hash of the auth key (INV-07). The browser refuses KDF parameters from the server that are weaker than specified, so that a malicious server cannot downgrade password stretching.

Sign-in has two steps (FR-AUTH-05, Figure 4.3). The first verifies the auth key and, if correct, issues a short-lived challenge cookie, not a session. The second verifies a TOTP code or a backup code; only then is a session created. To avoid revealing which emails are registered (INV-12), pre-login returns a stable fake salt for unknown emails, an unknown email triggers a dummy Argon2id verification for equal timing, and all failures, including locked accounts, receive the same body: "Sign-in failed. Check your details, or try again in 15 minutes." (FR-AUTH-07; `tests/test_auth.py::test_generic_errors_and_fake_salt`). After a page reload the session survives but the keys do not; the unlock screen asks for the password again and decrypts the private keys locally without contacting the server.

## 5.2 Mandatory two-factor authentication

Two-factor authentication cannot be skipped or disabled (INV-08). A new account stays in status `pending_2fa` until a valid TOTP code is entered; it cannot sign in and is deleted after 24 hours if not activated (FR-AUTH-03; `tests/test_auth.py::test_register_requires_totp_then_activates`). Even the first administrator created from the command line remains pending until TOTP is verified on the web (D-18). TOTP follows RFC 6238 [8] with a ±1 step window for clock drift, and a used time step can never be reused (`test_totp_replay_rejected`). TOTP secrets are encrypted at rest with Fernet under a key from the environment. Ten single-use backup codes are issued on activation and stored only as HMAC values (`test_backup_code_single_use`). Users may reset their authenticator, which requires the password, a current code and a code from the new secret (FR-SEC-04), but there is no "disable 2FA" endpoint. Account recovery requires the recovery key *and* a TOTP or backup code (FR-AUTH-10).

## 5.3 Lockout and rate limiting

After five consecutive failed password or code attempts the account is locked for 15 minutes (FR-AUTH-06). Wrong TOTP codes count toward the same counter as wrong passwords (`test_wrong_totp_codes_count_toward_lockout`), and a security review extended the lockout to session-protected code checks such as backup-code regeneration and authenticator reset (`tests/test_review_fixes.py::test_locked_account_gets_no_more_code_guesses`). While locked, even the correct password is refused with the generic message (AC-05; `test_lockout_after_five_failures`). Independently, an in-memory sliding-window rate limiter (D-10) limits sign-in to 10 requests per minute per IP and 20 per hour per email, registration to 5 per hour per IP, link opening to 30 per minute per IP, Quick Share uploads to 5 per hour per IP and user lookups to 30 per minute per user, answering with 429 and `Retry-After` (`test_rate_limit_per_ip`).

## 5.4 Sessions and cookies

Sessions are opaque random tokens rather than JWTs, so they can be revoked instantly (D-06). The server stores only the SHA-256 hash of each token. Every request checks that the session is not revoked, is younger than 12 hours and has been active within the last 15 minutes (FR-AUTH-08; `test_idle_and_absolute_expiry`). The token is rotated after sign-in, password change and recovery (`tests/test_account.py::test_password_change_rotates_session`). Users can end any session or all other sessions (FR-AUTH-09, FR-SEC-02), and "This wasn't me" on a recent sign-in revokes all sessions and forces a password change (FR-SEC-05).

| Cookie | Content | Flags |
| --- | --- | --- |
| `amanah_session` | Session token (32 random bytes) | HttpOnly, SameSite=Strict, Secure with HTTPS |
| `amanah_challenge` | Sign-in, registration or recovery challenge, 5 minutes | HttpOnly, SameSite=Strict |
| `amanah_csrf` | CSRF token, readable by script by design | SameSite=Strict |
| `amanah_device` | Random device identifier, 1 year | HttpOnly, SameSite=Strict |

*Table 5.1: Cookies (SDS 6.1).*

Cross-site request forgery is prevented twice: `SameSite=Strict` stops browsers from attaching cookies to cross-site requests, and every state-changing API request must carry an `X-CSRF-Token` header equal to the CSRF cookie, which a cross-site page cannot read (`tests/test_auth.py::test_csrf_required_and_cookie_flags`).

## 5.5 Access control

Every authorisation decision passes through one function, `require(db, user, action, file, link=...)`, in `backend/app/services/access.py` (SDS 7). It returns a grant naming the basis (owner, share, approval or link) or raises `NotFound`. Denial is always a 404, never a 403, so a probe cannot learn whether a resource exists (D-12, INV-11). Identity comes only from the session (INV-04). Table 5.2 lists the rules.

| Action | Allowed when |
| --- | --- |
| `read_meta` | Owner; or a valid share (not expired, downloads left); or an approved, unused, unexpired access request; or a valid link with access token |
| `download` | As `read_meta`; for shares and links the download counter is incremented in the same transaction; Restricted: owner or approved grant only |
| `upload_version` | Owner, or a valid share with role Editor |
| `share`, `create_link` | Owner; or a valid share with re-sharing allowed (people only, never links); never for Restricted files, not even by the owner (D-16) |
| `revoke`, `rename`, `move`, `classify`, `delete`, `rotate` | Owner only |
| `request_access` | Any active user who is not the owner, for a Restricted file |
| `approve` | One of the file's three approvers who has not yet voted |

*Table 5.2: Access rules (SDS 7).*

Three further rules apply. A file in the trash is visible only to its owner, for restore, permanent delete or metadata. The administrator role grants nothing in this service: admin endpoints never return wrapped keys, shares, ciphertext or encrypted metadata (INV-10; `tests/test_access.py::test_admin_gets_404_on_every_content_endpoint`). Canary files created by an administrator raise a high-severity alert whenever anyone else touches them, before the normal decision continues (FR-ADM-04). A security review found that two concurrent downloads could both pass a one-time or download-limit check; counting transactions now begin with SQLite `BEGIN IMMEDIATE` so the check and the update are atomic (INV-03).

Classifications refine what each file allows (FR-FILE-05): Public, Internal (default) and Confidential files can be shared with people and by link, with key rotation offered when a Confidential file's recipient is revoked (FR-SHR-07); Restricted files can be reached only through two-of-three approvals (FR-APR-02). `tests/test_access.py::test_access_matrix` exercises every row of Table 5.2 and its negatives.

---

<!-- Chapters inserted here by the report build, in this order:
     6 Cryptography (cryptography.md)
     7 Threat model (threat-model.md)
     8 Risk assessment (risk-assessment.md)
     9 Software security (software-security.md)
     10 Privacy and GDPR (gdpr.md)
     11 Testing and evaluation (testing.md) -->

---

# 12 Implementation

## 12.1 Technology stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3.12+, FastAPI, SQLAlchemy 2 (synchronous), Alembic, SQLite (WAL, foreign keys, secure delete), Pydantic v2 and pydantic-settings, argon2-cffi, pyotp, cryptography, uvicorn; managed with `uv` |
| Frontend | React 18, Vite, TypeScript (strict), Tailwind CSS, React Router, TanStack Query, lucide-react icons, self-hosted Inter font, `qrcode`, `@zxcvbn-ts` |
| Cryptography | Web Crypto API in the browser; `cryptography`, `argon2-cffi`, `pyotp`, `hmac`, `hashlib` on the server (NFR-SEC-01) |
| Quality | pytest and pytest-cov, ruff (with bandit rules), mypy strict; Vitest, ESLint, `tsc`; Playwright; pip-audit, npm audit |

*Table 12.1: Technology stack.*

The stack was chosen to run on a laptop with two cores and 8 GB of memory without containers or external services (NFR-PERF-01, D-05): one Python process serves the API and the built frontend, SQLite needs no server, and rate limiting and background jobs run in-process (D-10).

## 12.2 Code layout

```
amanah/
├─ backend/
│  ├─ app/
│  │  ├─ main.py          application factory, middleware, static frontend
│  │  ├─ config.py        settings from environment; refuses weak secrets
│  │  ├─ db.py            SQLite engine, pragmas, BEGIN IMMEDIATE
│  │  ├─ deps.py          current user, admin and demo-mode guards
│  │  ├─ errors.py        uniform error bodies, fail-closed handlers
│  │  ├─ models/          SQLAlchemy models per aggregate
│  │  ├─ schemas/         Pydantic request/response models (extra="forbid")
│  │  ├─ routers/         auth, account, users, folders, files, shares,
│  │  │                   links, public, approvals, admin, lab
│  │  ├─ security/        headers.py, csrf.py, limits.py, cookies.py
│  │  ├─ services/        access, audit, passwords, totp, sessions, signin,
│  │  │                   ratelimit, signatures, storage, files, restricted,
│  │  │                   shred, cleanup, demo
│  │  └─ cli.py           serve, init-env, create-admin, verify-audit, demo commands
│  ├─ migrations/         Alembic
│  └─ tests/              pytest suites and shared crypto vectors
├─ frontend/src/
│  ├─ crypto/             kdf, aead, keys, wrap, sign, files, links, shamir,
│  │                      fingerprint, filetype, metadata, classical, encoding
│  ├─ vault/              in-memory key store and route guards
│  ├─ files/              upload, download and verification workflows
│  ├─ api/                fetch client with CSRF header, endpoint modules
│  ├─ hood/               Under the hood logger and drawer
│  ├─ components/, layouts/, pages/
├─ tools/e2e/             Playwright end-to-end tests
└─ docs/                  requirements, design, decisions, reports
```

*Figure 12.1: Repository layout.*

## 12.3 Notable components

**Cryptographic module (`frontend/src/crypto/`).** Pure functions for every operation in SDS 5, each with Vitest tests and each reporting its steps and timings to the Under the hood panel. Private keys are imported as non-extractable `CryptoKey` objects. Comments explain the reason for each cryptographic step, which supports the presentation.

**Vault (`frontend/src/vault/`).** A React context holds the unlocked keys in memory only, never in storage or query caches (FR-KEY-06). Route guards send users without a session to sign-in, users with a locked vault to the unlock screen and users who must change their password to the password page. Keys are dropped on sign-out and idle lock.

**Access service (`backend/app/services/access.py`).** The single decision point for permissions described in Section 5.5.

**Signature verification (`backend/app/services/signatures.py`).** Rebuilds the upload manifest from the bytes actually received and the session user, converts the browser's raw `r‖s` signature to DER and verifies it, so that a malicious client cannot upload a file signed in someone else's name.

**Audit chain (`backend/app/services/audit.py`).** Appends entries inside the caller's transaction under a process-wide lock held until the transaction ends (D-19). Each hash is an HMAC-SHA256 over the previous hash and a canonical JSON encoding. Verification checks contiguity, links and every HMAC, and reports the first broken entry. A deny-list prevents secret-bearing keys from entering `details` (FR-AUD-06).

**Crypto-shredding (`backend/app/services/shred.py`).** Deletes all key material and blobs of a user in one transaction, with secure delete enabled (FR-PRV-02, Chapter 10).

**Demo seed and Python twin (`backend/app/democrypto.py`).** Because file cryptography runs in the browser, the demo seed uses a Python implementation of the same formats to create synthetic users' files and shares. Shared known-answer vectors, checked by both pytest and Vitest, guarantee that the two implementations agree (T-FMT).

**Attack Lab and Crypto Lab.** The Attack Lab (administrators, demo mode only) runs twelve scripted attacks against demo data and shows the defence that stopped each (FR-LAB-01). The public Crypto Lab demonstrates and breaks classical ciphers, compares AES-ECB and AES-GCM on an image and shows the SHA-256 avalanche effect (FR-LAB-02).

**Under the hood panel.** An optional drawer that lists each cryptographic step with timings as it happens (FR-LAB-03), used during the live demonstration to make client-side encryption visible.

## 12.4 User interface

The interface follows a light design system with a blue primary colour, glass-style cards and large, clear typography (NFR-USE-01). Figures 12.2 to 12.11 show the main pages with synthetic demo data.

![Figure 12.2: Landing page with Quick Share](../../deliverables/figures/landing.png)

*Figure 12.2: Landing page with anonymous Quick Share (FR-LNK-06).*

![Figure 12.3: Sign-up recovery key step](../../deliverables/figures/signup-recovery.png)

*Figure 12.3: Sign-up, recovery key step before mandatory TOTP enrolment (FR-AUTH-02/03).*

![Figure 12.4: My Files](../../deliverables/figures/my-files.png)

*Figure 12.4: My Files with classifications and signature status (FR-FILE-05/11).*

![Figure 12.5: Share modal with fingerprint verification](../../deliverables/figures/share-modal.png)

*Figure 12.5: Share modal with recipient fingerprint verification (FR-SHR-03).*

![Figure 12.6: Shared with me](../../deliverables/figures/shared-with-me.png)

*Figure 12.6: Shared with me, with Verified Sender badges (FR-SHR-08).*

![Figure 12.7: Public share page](../../deliverables/figures/share-page.png)

*Figure 12.7: Public share page decrypting in the visitor's browser (FR-LNK-03).*

![Figure 12.8: Security Center](../../deliverables/figures/security-center.png)

*Figure 12.8: Security Center with score, sessions and key fingerprint (FR-SEC-01..06).*

![Figure 12.9: Admin dashboard](../../deliverables/figures/admin-dashboard.png)

*Figure 12.9: Administrator security dashboard, metadata only (FR-ADM-01, INV-10).*

![Figure 12.10: Approvals](../../deliverables/figures/approvals.png)

*Figure 12.10: Approvals for Restricted files with the two-of-three threshold (FR-APR-04).*

![Figure 12.11: Crypto Lab](../../deliverables/figures/crypto-lab.png)

*Figure 12.11: Crypto Lab breaking a Vigenère cipher (FR-LAB-02).*

---

# 13 Limitations and future work

## 13.1 Limitations

1. **Browser trust.** The server delivers the JavaScript that encrypts. A fully malicious server could serve modified code that exfiltrates passwords or keys. The strict same-origin CSP and absence of third-party code prevent injection but not a malicious origin. This is the inherent limit of web-based end-to-end encryption (Chapter 6, section 6.8).
2. **No server-side malware scanning (D-08).** The server sees only ciphertext. File-type checks run in the uploader's browser before encryption and in the recipient's browser after decryption, but a crafted client can bypass the first, and the second only warns.
3. **Sign-up reveals registered emails (D-09).** Without email verification, a duplicate email at registration must be rejected. This is rate-limited and accepted in the risk register.
4. **Audit key compromise.** An attacker holding both the database and `AMANAH_AUDIT_KEY` could rebuild a valid chain. The key is kept outside the database and the dashboard shows the head hash so it can be recorded externally, but there is no external anchoring service.
5. **Audit retention (D-21).** Entries are not pruned automatically, because pruning would break contiguity checks; retention relies on an export-and-anchor procedure.
6. **One-shot encryption with a 50 MB cap (D-07).** Large files would need chunked streaming encryption.
7. **No email delivery.** Notifications appear only inside the application, so users learn of shares, alerts and approval requests when they next sign in.
8. **Trust on first use instead of a PKI (D-14).** Fingerprint pinning detects key substitution after first contact but depends on users comparing fingerprints out of band for the first share.
9. **Single process (D-10).** Rate limits and the audit lock are in memory, so the system cannot be scaled horizontally without a shared store.
10. **Offline guessing floor.** A stolen database allows password guesses at the cost of PBKDF2 with 600 000 iterations, because private keys are encrypted under the password-derived KEK. Strong password rules are the main defence.
11. **Metadata visibility.** The server learns file sizes, timestamps, the sharing graph and approval reasons. Revoked recipients keep any copies they already downloaded.
12. **Dependency advisory.** React Router 6.x carries an advisory that does not affect the application's static routes; the upgrade to v7 is pending.

## 13.2 Future work

- Deliver the frontend as a signed browser extension or desktop application, publish reproducible builds and add Subresource Integrity, to reduce the browser trust problem.
- Replace browser-side PBKDF2 with a WebAssembly Argon2id to make offline guessing memory-hard.
- Chunked, streaming AES-GCM with per-chunk authentication to remove the 50 MB cap.
- Email verification at sign-up to close enumeration, plus email notifications.
- Key transparency or verifiable public-key directories instead of trust on first use.
- Automated audit retention with anchored chains and periodic export of the head hash to an external, write-once store.
- Shared rate-limit and lock stores to allow more than one server process.
- WebAuthn passkeys as an additional second factor.
- Removal of PDF XMP metadata in addition to the Info dictionary.

---

# 14 Conclusion

Amanah shows that a zero-knowledge file sharing service with practical features can be built with standard browser cryptography and a lightweight server. Files and file names are encrypted in the browser with AES-256-GCM under per-file keys, shared by RSA-OAEP key wrapping, and signed with ECDSA so that recipients detect tampering even by the server itself. The server, which cannot read anything it stores, still enforces every permission in one access service, mandatory two-factor authentication, lockout and rate limits, and keeps a tamper-evident audit log. Share links keep their secret in the URL fragment, Restricted files require two of three approvers, and account deletion destroys keys so that data becomes unreadable everywhere, including in backups.

The project's security properties are stated as fifteen invariants and verified by evidence rather than assertion: 107 backend tests with 91% coverage, frontend unit tests including cross-language known-answer vectors, end-to-end browser tests, ten passing acceptance checks and twelve attacks blocked live in the Attack Lab. Internal reviews found and fixed eleven issues, from a missing lockout path to key residue in database free pages, which illustrates the value of reviewing against explicit invariants. The remaining limitations, chiefly the need to trust the code the server delivers, are inherent to web-based end-to-end encryption and are documented together with the measures that would address them in production.

---

# References

[1] National Institute of Standards and Technology, "Guide for Conducting Risk Assessments," NIST SP 800-30 Rev. 1, Sep. 2012.

[2] P. A. Grassi *et al.*, "Digital Identity Guidelines: Authentication and Lifecycle Management," NIST SP 800-63B, National Institute of Standards and Technology, 2017 (updated 2020).

[3] M. Dworkin, "Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM) and GMAC," NIST SP 800-38D, National Institute of Standards and Technology, Nov. 2007.

[4] H. Krawczyk and P. Eronen, "HMAC-based Extract-and-Expand Key Derivation Function (HKDF)," RFC 5869, IETF, May 2010.

[5] K. Moriarty, B. Kaliski, and A. Rusch, "PKCS #5: Password-Based Cryptography Specification Version 2.1," RFC 8018, IETF, Jan. 2017.

[6] K. Moriarty, B. Kaliski, J. Jonsson, and A. Rusch, "PKCS #1: RSA Cryptography Specifications Version 2.2," RFC 8017, IETF, Nov. 2016.

[7] National Institute of Standards and Technology, "Digital Signature Standard (DSS)," FIPS 186-5, Feb. 2023.

[8] D. M'Raihi, S. Machani, M. Pei, and J. Rydell, "TOTP: Time-Based One-Time Password Algorithm," RFC 6238, IETF, May 2011.

[9] A. Biryukov, D. Dinu, D. Khovratovich, and S. Josefsson, "Argon2 Memory-Hard Function for Password Hashing and Proof-of-Work Applications," RFC 9106, IETF, Sep. 2021.

[10] OWASP Foundation, "OWASP Top 10: 2021." [Online]. Available: https://owasp.org/Top10/

[11] OWASP Foundation, "Application Security Verification Standard 4.0," 2019. [Online]. Available: https://owasp.org/www-project-application-security-verification-standard/

[12] European Parliament and Council of the European Union, "Regulation (EU) 2016/679 (General Data Protection Regulation)," *Official Journal of the European Union*, L 119, May 2016.

[13] ISO/IEC 27001:2022, *Information security, cybersecurity and privacy protection: Information security management systems: Requirements*, International Organization for Standardization, 2022.

[14] ISO/IEC 27005:2022, *Information security, cybersecurity and privacy protection: Guidance on managing information security risks*, International Organization for Standardization, 2022.

[15] A. Shamir, "How to share a secret," *Communications of the ACM*, vol. 22, no. 11, pp. 612–613, Nov. 1979.

[16] Microsoft, "The STRIDE Threat Model," Microsoft Threat Modeling Tool documentation. [Online]. Available: https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats

[17] Google, "About client-side encryption," Google Workspace Admin Help. [Online]. Available: https://support.google.com/a/answer/10741897 (accessed [DATE]).

[18] Dropbox, "Dropbox security architecture," Dropbox Trust Center. [Online]. Available: https://www.dropbox.com/business/trust/security/architecture (accessed [DATE]).

[19] Tresorit, "Security," Tresorit. [Online]. Available: https://tresorit.com/security (accessed [DATE]).

[20] Proton AG, "Proton Drive security model," Proton. [Online]. Available: https://proton.me/drive/security (accessed [DATE]).

[21] Mozilla, "Send: simple, private file sharing," source code repository (archived). [Online]. Available: https://github.com/mozilla/send (accessed [DATE]).

[22] Google, "Turn on 2-Step Verification," Google Account Help. [Online]. Available: https://support.google.com/accounts/answer/185839 (accessed [DATE]).

[23] OWASP Foundation, "Password Storage Cheat Sheet," OWASP Cheat Sheet Series. [Online]. Available: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html (accessed [DATE]).

---

# Appendices

The following appendices are included in the compiled report.

- **Appendix A: Security policies (R4).** Nine ISMS policies: information security, access control, authentication and passwords, cryptography and key management, classification and handling, logging and monitoring, incident response, data retention and disposal, and secure development, each mapped to ISO/IEC 27001:2022 Annex A controls (from `policies.md`).
- **Appendix B: Full risk register.** All risks with inherent and residual scores, treatments, controls and owners (from `risk-assessment.md`; also delivered as `Amanah-Risk-Register.xlsx`).
- **Appendix C: API summary.** Table C.1 below.
- **Appendix D: Test list.** The complete list of backend, frontend and end-to-end tests with the requirement identifiers each covers, compiled from the test markers.

## Appendix C: API summary

All paths are under `/api`. Errors use the body `{"error": {"code", "message"}}`; denied resources return 404 (D-12).

| Group | Endpoints | Session | Notes and audit events |
| --- | --- | --- | --- |
| Auth | `POST /auth/prelogin`, `/auth/register`, `/auth/register/verify`, `/auth/login`, `/auth/login/totp`, `/auth/recover/start`, `/auth/recover/complete` | No | Rate-limited; generic failures; `user_registered`, `totp_enabled`, `signin_success`, `signin_failed`, `account_locked`, `new_device`, `account_recovered` |
| Session and account | `GET /auth/me`, `POST /auth/logout`, `/account/sessions`, `/account/password`, `/account/recovery-key`, `/account/backup-codes`, `/account/totp/reset/*`, `/account/signins`, `/account/security-score`, `/account/alerts`, `/account/activity`, `/account/export`, `DELETE /account`, `/account/settings` | Yes | Sensitive changes need password and/or TOTP; `password_changed`, `session_revoked`, `totp_reset`, `data_exported`, `account_deleted` |
| Users | `GET /users/lookup?email=`, `GET /users/{id}/public-keys` | Yes | Active users only; rate-limited |
| Folders and files | `/folders`, `GET/POST /files`, `GET/PATCH /files/{id}`, `PUT /files/{id}/meta`, `PUT /files/{id}/classification`, `POST /files/{id}/versions`, `GET /files/{id}/versions/{vid}/blob`, `POST /files/{id}/integrity-failure`, `POST /files/{id}/rotate`, trash, restore, permanent delete | Yes | Signature verified on upload; `file_uploaded`, `file_downloaded`, `integrity_failure`, `key_rotated`, `classification_changed` |
| Shares | `GET/POST /files/{id}/shares`, `PATCH/DELETE /shares/{id}` | Yes | Wrapped key must be 384 bytes; `share_created`, `share_updated`, `share_revoked` |
| Links | `POST /files/{id}/links`, `GET /links`, `PATCH/DELETE /links/{id}` | Yes | Expiry ≤ 30 days; refused for Restricted; `link_created`, `link_extended`, `link_revoked` |
| Public | `GET /public/links/{id}/info`, `POST /public/links/{id}/open`, `/download`, `/integrity-failure`, `POST /public/quick` | No | Access token in POST body only; identical 404s; `link_opened`, `link_downloaded`, `quick_share_created` |
| Approvals | `POST /files/{id}/access-requests`, `GET /approvals`, `GET /access-requests/{id}`, `/approve`, `/deny`, `/grant` | Yes | 2-of-3 threshold; `access_requested`, `access_approved`, `access_denied` |
| Admin | `/admin/stats`, `/admin/users`, `/admin/audit`, `POST /admin/audit/verify`, `/admin/canaries`, `/admin/alerts` | Admin | Never returns keys or content (INV-10); `admin_*`, `audit_verified`, `canary_created` |
| Lab | `/admin/lab/*` (tamper-blob, forge-signature, tamper-audit, raw-rows, state, restore) | Admin, demo mode | 404 outside demo mode; `lab_action` |

*Table C.1: API summary (SDS 9).*

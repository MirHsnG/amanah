# Amanah: Zero-Knowledge Secure File Sharing System

**Project report**

| | |
| --- | --- |
| Course | CS-484 Information Security |
| Class / section | 2K23-BESE-14, section AB |
| University | National University of Sciences and Technology (NUST), School of Electrical Engineering and Computer Science (SEECS) |
| Submitted to | Dr. Muhammad Ashraf |
| Submitted by | Hasan Anser (422023), Muhammad Abdullah Masood (404593) |
| Date | Fall 2026 |

---

## Abstract

Mainstream cloud storage providers hold the keys to the files they store, so a breach, a malicious insider or a legal demand can expose user data. This report presents Amanah (Arabic for "a trust held in safe keeping"), a file sharing web application in which every file is encrypted and signed in the user's browser and the server stores only encrypted data and locked copies of keys. The browser turns the password into two independent keys: a login key sent to the server and a key that never leaves the browser and protects the user's private keys. Files are encrypted with AES-256-GCM under a key per file, shared by locking that key with the recipient's RSA public key, and signed with ECDSA so that recipients can detect changes made even by the server. The server enforces mandatory two-factor sign-in, account lockout, one central access-control service, share links whose secret stays in the URL fragment, two-of-three approvals for Restricted files, a hash-chained audit log and account erasure by crypto-shredding. The report covers related systems, requirements, design, cryptography, threat model, risk assessment, OWASP Top 10 analysis, privacy and evaluation. In the final runs, 108 backend tests, 85 frontend unit tests and 8 end-to-end tests passed, backend line coverage was 91%, and 12 of 12 simulated attacks were blocked or detected.

---

# 1 Introduction

## 1.1 Problem

Mainstream cloud storage services encrypt data in transit and at rest, but they manage the encryption keys themselves (*server-side encryption*). Whoever controls the provider's infrastructure can therefore read stored files: an attacker who compromises a server or database, a curious administrator, or a lawful order addressed to the provider. Sharing adds further risks: links forwarded beyond their audience, recipients who keep access after they should have lost it, and no reliable way to know whether a received file is the one the sender uploaded. Chapter 2 shows with three real incidents that these risks are practical.

## 1.2 Objectives

1. **Zero-knowledge storage.** The server must never receive a plaintext file, file name, file key, private key, password or link secret (INV-01). A full copy of the server's database and disk should reveal no file contents.
2. **Secure sharing.** Users can share with registered people and through links with expiry, download limits and passwords, revoke access, and check who signed a file.
3. **Strong authentication and access control.** Two-factor authentication is mandatory, password guessing is slowed, and every permission is decided on the server in one place.
4. **Demonstrable defences.** Each important property is checked by an automated test and, where possible, shown in an Attack Lab.
5. **Syllabus coverage.** The system exercises classical and modern cryptography, hashing and signatures, authentication, access control, risk management, software security and data protection.

The guiding principle is: *the browser encrypts, the server stores and enforces, and neither trusts the other blindly.*

## 1.3 Key terms

The following terms are used throughout; the full list is in the Abbreviations section.

- **End-to-end encryption (E2EE):** data is encrypted on the sender's device and decrypted only on the recipient's device.
- **Zero-knowledge:** the provider holds no key that can decrypt user content, so even full control of the servers yields only ciphertext.
- **AES-256-GCM:** a symmetric cipher mode that encrypts a file and detects any change to it.
- **RSA-OAEP:** public-key encryption, used here to lock a file key so that only one recipient can unlock it ("key wrapping").
- **ECDSA:** a digital signature scheme; a valid signature shows that the holder of a particular private key signed the data.
- **PBKDF2 and HKDF:** PBKDF2 slowly stretches a password into a key; HKDF splits one key into several independent keys.
- **Argon2id:** a slow, memory-hard password hashing function used on the server.
- **TOTP:** six-digit codes from an authenticator app that change every 30 seconds (the second factor).
- **Shamir's Secret Sharing:** splits a secret into parts so that any two of three parts rebuild it and one part reveals nothing.
- **HMAC:** a keyed hash; only someone with the key can compute a valid value.
- **CSRF, XSS, IDOR:** web attacks that make a browser send unwanted requests, inject script into a page, or access another user's object by changing its identifier.
- **CSP:** a browser header that restricts which scripts and resources a page may load.

## 1.4 Scope

In scope: a single-process web application (FastAPI backend, React frontend), accounts with mandatory TOTP, encrypted upload, download, versions, folders and trash, sharing with people and by link, anonymous Quick Share, approvals for Restricted files, a Security Center, a verifiable audit log, an administrator dashboard, GDPR export and deletion, an educational Crypto Lab and an Attack Lab.

Out of scope (SRS 1): mobile apps, email delivery, payment, server-side virus scanning (impossible on ciphertext, D-08) and multi-server deployment. Malware on the user's own device is outside the threat model.

## 1.5 Report structure

Chapter 2 presents case studies and compares Amanah with current products. Chapter 3 summarises the requirements, Chapter 4 the design and Chapter 5 authentication and access control. Chapter 6 details the cryptography, Chapters 7 and 8 the threat model and risk assessment, Chapter 9 software security, Chapter 10 privacy and GDPR, and Chapter 11 testing. Chapter 12 describes the implementation, Chapter 13 limitations and future work, and Chapter 14 concludes. Appendix A contains the security policies, Appendix B the full risk register and Appendix C the API summary.

---

# 2 Background and related systems

## 2.1 Case studies

Three public incidents motivate the design. Each teaches one lesson that Amanah applies.

**Dropbox credential breach (2012, confirmed 2016).** In mid-2012 an attacker used a stolen employee password to get into Dropbox's systems; at the time Dropbox disclosed only that a document of user email addresses had been exposed [17], [19]. In August 2016 Dropbox confirmed that credentials from that incident (email addresses with hashed and salted passwords) were genuine and forced a password reset for affected accounts [17]. Have I Been Pwned lists about 68.6 million affected accounts, with passwords stored roughly half as salted SHA-1 and half as bcrypt [18]. *Lesson: credential security matters.* Hash strength and a second factor decide what a leaked password database is worth. Amanah stores only an Argon2id hash of a derived login key and makes TOTP mandatory (INV-07, INV-08).

**ETH Zurich analysis of MEGA (2022).** Backendal, Haller and Paterson studied MEGA, which advertises user-controlled end-to-end encryption, under a malicious-server model [20], [21]. They found five attacks, including recovery of a user's RSA private key (the encrypted private key had no integrity protection) and recovery of file keys because key material was encrypted with AES-ECB. MEGA shipped a client-side patch that blocked the first three attacks [21], [23], and a 2023 follow-up showed that the new checks could themselves be abused to recover keys [22]. *Lesson: end-to-end encryption must be implemented correctly.* Choosing strong primitives is not enough; keys need authenticated encryption and the client must not trust the server. Amanah encrypts every key with AES-GCM, binds each ciphertext to its purpose with associated data, and signs file manifests with ECDSA (Chapter 6).

**Firefox Send (suspended July 2020, ended September 2020).** Mozilla's free end-to-end encrypted sharing service used expiring links with the key in the URL fragment [24]. Mozilla took it offline because abusive users were using it "to ship malware and conduct spear phishing attacks"; researchers had noted the lack of an abuse-reporting mechanism [24], [25]. Mozilla later decided not to relaunch it as part of refocusing its products [24]. *Lesson: encrypted sharing still carries abuse and operational risk.* Because the provider cannot inspect content, it needs accountable accounts, rate and size limits and an audit trail. Amanah requires verified accounts with 2FA, limits link lifetime and downloads, rate-limits anonymous Quick Share and keeps a hash-chained audit log. Firefox Send is treated here as a case study, not a competitor, because it no longer exists.

## 2.2 Comparison with current products

Tables 2.1 and 2.2 compare Amanah with five current services. Every cell was checked against the vendor's own documentation on 27 December 2026; product features change often, so the tables show what those pages said on that date. "Not documented" means the vendor's current pages did not confirm the feature; it does not mean the feature is absent. Several features depend on the subscription plan.

| Product | E2EE by default | Zero-knowledge | File signatures / sender verification | 2FA | Expiring or download-limited links | Audit / activity log |
| --- | --- | --- | --- | --- | --- | --- |
| Google Drive | No; client-side encryption on Enterprise/Education plans [26] | No by default; CSE plans only [26] | Not documented | Optional; Workspace admins can enforce [28], [29] | Access expiry, work/school accounts only [27] | Activity dashboard; Drive audit log (Workspace) [30] |
| Dropbox | No; opt-in E2EE team folders [33] | Only in E2EE team folders (Business Plus+) [33] | Not documented | Optional; team admins can require [35], [36] | Expiry, password on paid plans [34] | File activity; admin activity log (business) [37] |
| MEGA | Yes [40] | Yes (claimed; see Section 2.1) [40] | Not documented for files | Optional (TOTP) [42] | Expiry, password on paid accounts [41] | Session history only [43] |
| Tresorit | Yes [46] | Yes [46] | Not documented (authenticated encryption only) [46] | Optional; admins can enforce via policy [48] | Expiry, open limit, password (plan-dependent) [47] | Folder activity log; link access logs [47], [49] |
| Proton Drive | Yes [52] | Yes [52] | Yes, uploader signs block hashes [52] | Optional; business admins can enforce [54] | Expiry, password [53] | Business plans: file activity, activity monitor [55] |
| **Amanah** | Yes (INV-01) | Yes (AC-01, AC-07) | Yes, ECDSA verified in the browser (INV-06) | Mandatory (INV-08) | Yes: expiry, download limit, one-time, password (FR-LNK-01) | Yes, HMAC hash-chained (INV-09) |

*Table 2.1: Security and sharing features (vendor documentation accessed 27 Dec. 2026).*

Notes: Google Drive client-side encryption (CSE) needs Enterprise Plus, Education Standard/Plus or Frontline Plus licences and an external key service set up by an administrator [26]. Dropbox end-to-end encryption is limited to Business Plus, Advanced and Enterprise teams and applies only to folders marked for encryption [33]. Of the five products, only Tresorit documents a download-count ("open") limit on share links [47]; Dropbox can disable downloads entirely [34].

| Product | Data export (self-service) | Account deletion / erasure | Stated retention after deletion |
| --- | --- | --- | --- |
| Google Drive | Yes, Google Takeout [31] | Self-service; short recovery window [32] | About 2 months; backups up to 6 months [38] |
| Dropbox | Download files; data request via Privacy tab [39], [50] | Self-service [39] | File deletion starts 30 days after deletion [39] |
| MEGA | Files downloadable; account-data export not documented | Self-service, confirmed by email [44] | Account data kept 12 months, then anonymised [45] |
| Tresorit | Files downloadable; account-data export not documented | Self-service, permanent, confirmed by email [51] | Session history deleted within 90 days [56] |
| Proton Drive | Files downloadable; full export not documented | Self-service, permanent [57] | Encrypted backups kept up to 30 days [58] |
| **Amanah** | Yes: profile, activity, file list, shares, links and decrypted files as a ZIP built in the browser (FR-PRV-01) | Self-service with password and TOTP; crypto-shredding (FR-PRV-02) | Keys destroyed immediately; audit entries kept without personal data (D-21) |

*Table 2.2: Privacy features (vendor documentation accessed 27 Dec. 2026).*

Google Drive and Dropbox represent conventional storage: strong transport and at-rest encryption, but the provider can decrypt by default. MEGA, Tresorit and Proton Drive are commercial zero-knowledge services and show that the approach is practical at scale, while the MEGA study shows how hard it is to get right. Amanah does not claim to be more secure than these products. What distinguishes it as a course project is that its properties are written as explicit invariants, checked by automated tests and shown in an Attack Lab: mandatory 2FA, signature verification on every download, a verifiable audit chain, threshold approvals and crypto-shredding.

---

# 3 Requirements summary

The Software Requirements Specification (SRS) defines functional requirements (`FR-*`), non-functional requirements (`NFR-*`), security invariants (`INV-*`), use cases and acceptance checks (`AC-*`). This chapter summarises them.

## 3.1 Actors

| Actor | Description |
| --- | --- |
| Visitor | Not signed in; can use Quick Share and open share links |
| User | Registered, 2FA enabled, signed in, vault unlocked |
| Owner | The user who uploaded a file |
| Recipient | A user a file was shared with, as Viewer or Editor |
| Approver | One of three users holding a Shamir share of a Restricted file's key |
| Admin | Manages accounts and views the audit log; holds no file keys (INV-10) |
| Attacker | Outsider, malicious recipient, curious admin, holder of a stolen database, or someone controlling the server |

*Table 3.1: Actors.*

## 3.2 Key functional requirements

| Area | Key requirements |
| --- | --- |
| Authentication | Password of at least 12 characters with strength check (FR-AUTH-01); mandatory TOTP before activation (FR-AUTH-03); 10 single-use backup codes (FR-AUTH-04); two-step sign-in (FR-AUTH-05); lockout after 5 failures for 15 minutes (FR-AUTH-06); generic errors (FR-AUTH-07); 15-minute idle and 12-hour absolute sessions (FR-AUTH-08); recovery with recovery key (FR-AUTH-10); new-device alerts (FR-AUTH-11) |
| Keys | RSA-OAEP-3072 and ECDSA P-256 key pairs (FR-KEY-01/02); private keys stored only encrypted, twice (FR-KEY-03); fingerprints (FR-KEY-05); keys in memory only (FR-KEY-06) |
| Files | Client-side encryption of content and name, 50 MB per file, 1 GB quota (FR-FILE-01); signed manifest (FR-FILE-02); file-type allowlist with signature check (FR-FILE-03, D-22); metadata stripping (FR-FILE-04); classifications (FR-FILE-05); verify before save (FR-FILE-07); versions and trash (FR-FILE-09/10) |
| Sharing and links | Share as Viewer or Editor with the key wrapped in the owner's browser (FR-SHR-01/02); fingerprint check (FR-SHR-03); expiry and limits (FR-SHR-04, FR-LNK-01); revoke and key rotation (FR-SHR-06/07); secret in URL fragment (FR-LNK-02); identical 404s and rate limits (FR-LNK-05); anonymous Quick Share (FR-LNK-06) |
| Approvals | Restricted files split 2-of-3 with Shamir (FR-APR-01); no direct shares or links (FR-APR-02); one-time 24-hour grant (FR-APR-05) |
| Audit and admin | Security events recorded (FR-AUD-01); HMAC chain and verification (FR-AUD-03/04); no secrets in entries (FR-AUD-06); dashboard, user management, canary files, metadata only (FR-ADM-01..05) |
| Privacy | Export (FR-PRV-01); crypto-shredding deletion (FR-PRV-02); necessary cookies only (FR-PRV-03); data inventory and retention (FR-PRV-04/05) |
| Labs | Attack Lab (FR-LAB-01); Crypto Lab (FR-LAB-02); Under the hood panel (FR-LAB-03) |

*Table 3.2: Key functional requirements by area.*

The main non-functional requirements are security headers and cookie flags (NFR-SEC-02/03), secrets from the environment only (NFR-SEC-04), strict request validation (NFR-SEC-05), audited dependencies (NFR-SEC-06), operation on a 2-core, 8 GB laptop without Docker (NFR-PERF-01), a 10 MB upload in under 5 seconds (NFR-PERF-02) and at least 80% backend coverage (NFR-MAINT-01).

## 3.3 Security invariants

The fifteen invariants in Table 3.3 must hold at all times; breaking one is a defect even if all tests pass.

| ID | Invariant |
| --- | --- |
| INV-01 | The server never receives a plaintext file, plaintext file name, file key, private key, user password, key-encryption key, recovery key or link key. |
| INV-02 | Every stored file is encrypted with AES-256-GCM under a key unique to that file, with a fresh random IV for every version and re-encryption. |
| INV-03 | A user can obtain a file key only if a wrapped copy addressed to them exists and has not expired or been revoked. |
| INV-04 | The user's identity comes only from the server session, never from request bodies or query parameters. |
| INV-05 | Every authorisation check happens on the server; hiding a button is never the protection. |
| INV-06 | A file whose ciphertext or signature has been altered is never presented as valid: download is blocked and the event is logged. |
| INV-07 | Passwords are never stored; only an Argon2id hash of a client-derived auth key is stored. |
| INV-08 | No account can be active without TOTP enabled. |
| INV-09 | Audit entries are append-only and hash-chained; any alteration or deletion is detectable. |
| INV-10 | Admins cannot obtain any file key or plaintext through any API. |
| INV-11 | Fail closed: on missing session, unknown resource, failed check, invalid token or internal error, deny and reveal nothing. |
| INV-12 | Errors and timing do not reveal whether an email is registered at login, pre-login and recovery (sign-up excepted, D-09). |
| INV-13 | No raw SQL outside migrations; all queries go through the ORM with bound parameters. |
| INV-14 | Untrusted text is always rendered as text, never as HTML. |
| INV-15 | Only synthetic data in the repository, fixtures and demo seed. |

*Table 3.3: Security invariants.*

The SRS also defines ten acceptance checks (AC-01 to AC-10); their results are in Chapter 11.

---

# 4 System design

## 4.1 Principles

The design follows six principles (SDS 1): the browser encrypts and the server stores (INV-01); the server still verifies what it can, such as upload signatures and permissions, so a malicious client cannot forge or overreach; the client verifies the server, so a malicious server cannot substitute content unnoticed (INV-06); all permissions are decided in one place; the system fails closed (INV-11); and it stays light enough for a modest laptop (NFR-PERF-01).

## 4.2 Architecture

Figure 4.1 shows the architecture. The browser application contains the cryptographic module, an in-memory vault for unlocked keys and an API client that adds the CSRF header. The backend is a single FastAPI process: middleware applies security headers, CSRF checks and body limits; routers delegate to services; services use the SQLAlchemy ORM (object-relational mapper, which builds parameterised queries). Metadata, wrapped keys and the audit log live in SQLite; ciphertext lives on disk under random names. A background task in the same process runs the retention jobs every ten minutes.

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

For the demonstration the built frontend is served by FastAPI, so one command starts the whole system (NFR-PORT-01).

## 4.3 Data model overview

The main tables are `users` (profile, KDF salt, Argon2id hashes, public keys, encrypted private keys, encrypted TOTP secret, lockout state), `sessions`, `challenges`, `files` and `file_versions` (classification, IVs, encrypted metadata, hashes, signature, blob path), `file_keys` (one RSA-wrapped key per user with role, expiry and download limit), `share_links`, `restricted_shares`, `access_requests`, `approval_votes`, `alerts` and `audit_log`. Blob names are random and never derived from file identifiers or names (SDS 8). The key hierarchy connecting these tables is shown in Figure 6.1.

## 4.4 Main flows

The sequence diagrams below show the six main flows. Message labels name only what actually crosses the network.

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
    B->>B: File-type allowlist and signature check, strip metadata
    B->>B: New file key, AES-GCM encrypt content and name with AAD
    B->>B: Wrap file key for self with RSA-OAEP
    B->>B: Sign manifest of ciphertext hashes with ECDSA
    B->>S: POST files: ciphertext, encrypted name, wrapped key, signature
    S->>S: Stream to disk with size cap, hash, check quota
    S->>S: Rebuild manifest with session user, verify signature
    S-->>B: Stored, audit file_uploaded
```

*Figure 4.4: Encrypted, signed upload (FR-FILE-01..04, INV-02, D-22).*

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
    R->>R: Unwrap, verify signature, decrypt, check type, save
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

Authentication lets the server verify a user without learning anything that decrypts their data. The browser stretches the password with PBKDF2 (600 000 iterations) and splits the result with HKDF into an auth key, which is sent, and a key-encryption key (KEK), which never leaves the browser (D-02, Chapter 6). The server never receives the password or any key that decrypts data. It does receive the derived auth key, which is password-equivalent for sign-in step 1: anyone who captured it could pass that step (D-23). The server stores it only as an Argon2id hash (INV-07), and a TOTP code is still required for step 2. The browser also refuses KDF parameters weaker than specified, so a malicious server cannot downgrade password stretching.

Sign-in has two steps (FR-AUTH-05, Figure 4.3). The first verifies the auth key and issues a short-lived challenge cookie, not a session. The second verifies a TOTP or backup code; only then is a session created. To avoid revealing which emails are registered (INV-12), pre-login returns a stable fake salt for unknown emails, an unknown email triggers a dummy Argon2id verification for equal timing, and all failures, including locked accounts, receive the same message (FR-AUTH-07; `test_generic_errors_and_fake_salt`). After a page reload the session survives but the keys do not; the unlock screen asks for the password and decrypts the private keys locally.

## 5.2 Mandatory two-factor authentication

Two-factor authentication cannot be skipped or disabled (INV-08). A new account stays `pending_2fa` until a valid TOTP code is entered and is deleted after 24 hours if not activated (FR-AUTH-03; `test_register_requires_totp_then_activates`). Even the first administrator created from the command line stays pending until TOTP is verified (D-18). TOTP follows RFC 6238 [8] with a ±1 step window, and a used time step is never accepted again (`test_totp_replay_rejected`). TOTP secrets are encrypted at rest with Fernet under an environment key; the ten single-use backup codes are stored only as HMAC values (`test_backup_code_single_use`). Users may reset their authenticator with the password, a current code and a code from the new secret (FR-SEC-04), but there is no "disable 2FA" endpoint. Recovery needs the recovery key *and* a TOTP or backup code (FR-AUTH-10).

## 5.3 Lockout and rate limiting

After five consecutive failed password or code attempts the account is locked for 15 minutes (FR-AUTH-06). Wrong TOTP codes count toward the same counter (`test_wrong_totp_codes_count_toward_lockout`), and a review extended the lockout to session-protected code checks (`test_locked_account_gets_no_more_code_guesses`). While locked, even the correct password is refused (AC-05). Following NIST guidance on throttling online guessing [2], an in-memory sliding-window rate limiter (D-10) also limits sign-in to 10 requests per minute per IP and 20 per hour per email, registration to 5 per hour per IP, link opening to 30 per minute per IP and Quick Share to 5 uploads per hour per IP (`test_rate_limit_per_ip`). Lockout and rate limits slow guessing; they do not stop it outright, and they have a trade-off: an attacker who knows a victim's email can lock the account temporarily. Mandatory TOTP is the main barrier against a guessed or stolen password.

## 5.4 Sessions and cookies

Sessions are opaque random tokens rather than JWTs, so they can be revoked instantly (D-06). The server stores only the SHA-256 hash of each token and checks on every request that the session is not revoked, younger than 12 hours and active within 15 minutes (FR-AUTH-08; `test_idle_and_absolute_expiry`). The token is rotated after sign-in, password change and recovery. Users can end any session or all others (FR-AUTH-09), and "This wasn't me" revokes all sessions and forces a password change (FR-SEC-05).

| Cookie | Content | Flags |
| --- | --- | --- |
| `amanah_session` | Session token (32 random bytes) | HttpOnly, SameSite=Strict, Secure with HTTPS |
| `amanah_challenge` | Sign-in, registration or recovery step, 5 minutes | HttpOnly, SameSite=Strict |
| `amanah_csrf` | CSRF token, readable by script by design | SameSite=Strict |
| `amanah_device` | Random device identifier, 1 year | HttpOnly, SameSite=Strict |

*Table 5.1: Cookies (SDS 6.1).*

CSRF is blocked by two layers: `SameSite=Strict` stops browsers attaching cookies to cross-site requests, and every state-changing request must carry an `X-CSRF-Token` header equal to the CSRF cookie, which a cross-site page cannot read (`test_csrf_required_and_cookie_flags`).

## 5.5 Access control

Every authorisation decision passes through one function, `require(db, user, action, file, link=...)`, in `backend/app/services/access.py` (SDS 7). It returns a grant naming the basis (owner, share, approval or link) or raises `NotFound`. Denial is always 404, never 403, so a probe cannot learn whether a resource exists (D-12, INV-11). Identity comes only from the session (INV-04).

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

The administrator role grants nothing in this service: admin endpoints never return wrapped keys, ciphertext or encrypted metadata (INV-10; `test_admin_gets_404_on_every_content_endpoint`). Canary (decoy) files raise a high-severity alert whenever anyone else touches them (FR-ADM-04). A review found that two concurrent downloads could both pass a one-time check; counting transactions now begin with SQLite `BEGIN IMMEDIATE` so the check and the update are atomic (INV-03). Classifications refine what each file allows (FR-FILE-05): Public, Internal and Confidential files can be shared and linked, and Restricted files only through two-of-three approvals (FR-APR-02). `test_access_matrix` exercises every row of Table 5.2 and its negatives.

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
| Backend | Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, SQLite (WAL, foreign keys, secure delete), Pydantic v2, argon2-cffi, pyotp, cryptography, uvicorn; managed with `uv` |
| Frontend | React 18, Vite, TypeScript (strict), Tailwind CSS, React Router, TanStack Query, lucide-react, self-hosted Inter font, `qrcode`, `@zxcvbn-ts` |
| Cryptography | Web Crypto API in the browser; `cryptography`, `argon2-cffi`, `pyotp`, `hmac`, `hashlib` on the server (NFR-SEC-01) |
| Quality | pytest and pytest-cov, ruff (with bandit rules), mypy strict; Vitest, ESLint, `tsc`; Playwright; pip-audit, npm audit |

*Table 12.1: Technology stack.*

The stack runs on a laptop with two cores and 8 GB of memory without containers or external services (NFR-PERF-01, D-05): one Python process serves the API and the built frontend, SQLite needs no server, and rate limiting and background jobs run in-process (D-10).

## 12.2 Code layout

```
amanah/
├─ backend/app/
│  ├─ main.py, config.py, db.py, deps.py, errors.py
│  ├─ models/, schemas/      SQLAlchemy models; Pydantic models (extra="forbid")
│  ├─ routers/               auth, account, users, folders, files, shares,
│  │                         links, public, approvals, admin, lab
│  ├─ security/              headers, csrf, limits, cookies
│  ├─ services/              access, audit, passwords, totp, sessions, signin,
│  │                         ratelimit, signatures, storage, restricted, shred, cleanup
│  └─ cli.py                 serve, init-env, create-admin, verify-audit, demo
├─ backend/tests/            pytest suites and shared crypto vectors
├─ frontend/src/
│  ├─ crypto/                kdf, aead, keys, wrap, sign, files, links, shamir,
│  │                         fingerprint, filetype, metadata, classical
│  ├─ vault/, files/, api/, hood/, components/, pages/
├─ tools/e2e/                Playwright end-to-end tests
└─ docs/                     requirements, design, decisions, reports
```

*Figure 12.1: Repository layout.*

## 12.3 Notable components

**Cryptographic module (`frontend/src/crypto/`).** Pure functions for every operation in SDS 5, each with Vitest tests and each reporting its steps and timings to the Under the hood panel. Private keys are imported as non-extractable `CryptoKey` objects.

**Vault (`frontend/src/vault/`).** A React context holds unlocked keys in memory only, never in browser storage or query caches (FR-KEY-06). Keys are dropped on sign-out and idle lock.

**File-type check (`frontend/src/crypto/filetype.ts`).** An allowlist (D-22): only listed extensions whose first bytes match the expected signature are accepted; executables, scripts and macro-enabled Office files are refused even when renamed. The check runs before encryption and again after decryption. It is file-type hygiene that reduces casual abuse, not malware protection.

**Signature verification (`backend/app/services/signatures.py`).** Rebuilds the upload manifest from the received bytes and the session user and verifies the ECDSA signature, so a malicious client cannot upload a file signed in someone else's name.

**Audit chain (`backend/app/services/audit.py`).** Appends entries inside the caller's transaction under a lock held until the transaction ends (D-19). Each hash is an HMAC-SHA256 over the previous hash and a canonical JSON encoding; verification reports the first broken entry.

**Python twin (`backend/app/democrypto.py`).** The demo seed uses a Python implementation of the same formats to create synthetic users' files. Shared known-answer vectors, checked by pytest and Vitest, confirm that the two implementations agree byte for byte.

**Attack Lab and Crypto Lab.** The Attack Lab (administrators, demo mode only) has twelve attack cards: ten run automatically with "Run all" and two (ciphertext tampering, forged sender) prepare the attack and ask the presenter to perform the download (FR-LAB-01). The public Crypto Lab breaks classical ciphers, compares AES-ECB and AES-GCM on an image and shows the SHA-256 avalanche effect (FR-LAB-02).

## 12.4 User interface

The interface uses a light design with a blue primary colour and clear typography (NFR-USE-01). Figures 12.2 to 12.11 show the main pages with synthetic demo data.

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

1. **No malware scanning; type checks are hygiene (D-08, D-22).** The server sees only ciphertext and cannot scan files. The browser's file-type allowlist (listed types with matching signatures only; executables, scripts and macro Office files refused even when renamed) runs before encryption and after decryption. It reduces casual abuse but is not malware protection: a harmful PDF or image passes, and a modified client can skip the upload check.
2. **The auth key is password-equivalent for sign-in step 1 (D-23).** The server never receives the password or the KEK, but the derived auth key alone passes step 1, so anyone who captured it in transit could replay it. Mandatory TOTP, Argon2id storage, lockout and HTTPS in a real deployment limit this; capturing it gives no way to decrypt data.
3. **Malicious server JavaScript.** The server delivers the code that encrypts. A fully malicious server could serve modified JavaScript that leaks passwords or keys. The same-origin CSP and absence of third-party code stop injected code, not a malicious origin. This is the inherent limit of web-based end-to-end encryption (Section 6.8).
4. **Link fragments can leak.** The fragment is not sent in HTTP requests, so the server never logs it, but it can still leak through browser history, synced bookmarks, extensions, a compromised device or malicious JavaScript.
5. **Revoked recipients keep downloaded copies.** Revocation and key rotation stop future access only; files already downloaded and decrypted cannot be recalled (FR-SHR-07).
6. **Lockout can be abused.** Five wrong attempts lock an account for 15 minutes, so an attacker who knows a victim's email can lock them out temporarily.
7. **Sign-up reveals registered emails (D-09).** Without email verification a duplicate email must be rejected; this is rate-limited and accepted.
8. **Audit chain rebuild.** Someone holding both the database and `AMANAH_AUDIT_KEY` could rebuild a valid chain. The key is kept outside the database and the head hash can be recorded externally, but there is no external anchoring service. Audit entries are also not pruned automatically; retention is a manual export procedure (D-21, partial).
9. **One-shot encryption with a 50 MB cap (D-07).** Larger files need chunked streaming encryption.
10. **No email delivery.** Notifications appear only inside the application.
11. **Trust on first use instead of PKI (D-14).** Fingerprint pinning detects a key change after first contact, but the first share depends on users comparing fingerprints out of band.
12. **Single process (D-10).** Rate limits and the audit lock are in memory, so the system cannot scale horizontally without a shared store.
13. **Offline guessing floor and metadata.** A stolen database allows password guesses at the cost of PBKDF2 with 600 000 iterations. The server also sees file sizes, timestamps, the sharing graph and approval reasons.
14. **Partly verified features.** Image metadata removal by re-encoding was checked by hand in the browser, not by an automated test; PDF XMP metadata is not removed; the full browser data export was checked by hand (its ZIP assembly is unit-tested).

## 13.2 Future work

- A password-authenticated key exchange (OPAQUE or SRP) so that no replayable login secret crosses the network (D-23).
- Signed desktop or extension builds, reproducible builds and Subresource Integrity to reduce the browser trust problem.
- Argon2id in the browser (WebAssembly) to make offline guessing memory-hard.
- Chunked, streaming AES-GCM to remove the 50 MB cap.
- Email verification at sign-up and email notifications.
- Key transparency or a verified key directory instead of trust on first use.
- Automated audit retention with anchored chains exported to write-once storage.
- Shared rate-limit and lock stores for more than one server process; WebAuthn passkeys.

---

# 14 Conclusion

Amanah shows that a zero-knowledge file sharing service with practical features can be built with standard browser cryptography and a lightweight server. Files and file names are encrypted in the browser with AES-256-GCM under per-file keys, shared by RSA-OAEP key wrapping, and signed with ECDSA, so recipients detect changes even when the server makes them. The server cannot read what it stores, yet it enforces every permission in one access service, requires two-factor sign-in, slows guessing with lockout and rate limits, and keeps an audit log whose HMAC chain detects edits and deletions. Share links keep their secret in the URL fragment, Restricted files need two of three approvers, and account deletion destroys keys, which supports the right to erasure.

The security properties are stated as fifteen invariants and backed by evidence from real runs: 108 backend tests with 91% line coverage, 85 frontend unit tests including cross-language known-answer vectors, 8 end-to-end browser tests, ten passing acceptance checks and 12 of 12 simulated attacks blocked or detected. Three internal reviews (backend, frontend and cryptography) found 31 issues, all fixed with regression tests. The remaining limitations, chiefly trust in the code the server delivers and the password-equivalent login key, are documented with the measures that would address them in production.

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

[10] OWASP Foundation, "OWASP Top 10: 2021." [Online]. Available: https://owasp.org/Top10/ (accessed Dec. 27, 2026).

[11] OWASP Foundation, "Application Security Verification Standard 4.0," 2019. [Online]. Available: https://owasp.org/www-project-application-security-verification-standard/ (accessed Dec. 27, 2026).

[12] European Parliament and Council of the European Union, "Regulation (EU) 2016/679 (General Data Protection Regulation)," *Official Journal of the European Union*, L 119, May 2016.

[13] ISO/IEC 27001:2022, *Information security, cybersecurity and privacy protection: Information security management systems: Requirements*, International Organization for Standardization, 2022.

[14] ISO/IEC 27005:2022, *Information security, cybersecurity and privacy protection: Guidance on managing information security risks*, International Organization for Standardization, 2022.

[15] A. Shamir, "How to share a secret," *Communications of the ACM*, vol. 22, no. 11, pp. 612–613, Nov. 1979.

[16] Microsoft, "The STRIDE Threat Model," Microsoft Threat Modeling Tool documentation. [Online]. Available: https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats (accessed Dec. 27, 2026).

[17] Dropbox, "Resetting passwords to keep your files safe," *Dropbox Blog*, 25 Aug. 2016 (updated 31 Aug. 2016). [Online]. Available: https://blog.dropbox.com/topics/company/resetting-passwords-to-keep-your-files-safe (accessed Dec. 27, 2026).

[18] T. Hunt, "Dropbox data breach," *Have I Been Pwned*. [Online]. Available: https://haveibeenpwned.com/Breach/Dropbox (accessed Dec. 27, 2026).

[19] TechCrunch, "Dropbox is resetting passwords for accounts that haven't changed them since mid-2012," 25 Aug. 2016. [Online]. Available: https://techcrunch.com/2016/08/25/dropbox-is-resetting-passwords-for-accounts-that-havent-changed-them-since-mid-2012/ (accessed Dec. 27, 2026).

[20] M. Backendal, M. Haller, and K. G. Paterson, "MEGA: Malleable Encryption Goes Awry," in *Proc. IEEE Symp. Security and Privacy (S&P)*, 2023. Preprint: IACR ePrint 2022/959. [Online]. Available: https://eprint.iacr.org/2022/959 (accessed Dec. 27, 2026).

[21] M. Backendal, M. Haller, and K. G. Paterson, "MEGA: Malleable Encryption Goes Awry" (project site, last updated 1 Sep. 2022). [Online]. Available: https://mega-awry.io/ (accessed Dec. 27, 2026).

[22] M. R. Albrecht, M. Haller, L. Mareková, and K. G. Paterson, "Caveat Implementor! Key Recovery Attacks on MEGA," IACR ePrint 2023/329 (Eurocrypt 2023). [Online]. Available: https://eprint.iacr.org/2023/329 (accessed Dec. 27, 2026).

[23] The Hacker News, "Researchers uncover ways to break the encryption of MEGA cloud storage," Jun. 2022. [Online]. Available: https://thehackernews.com/2022/06/researchers-uncover-ways-to-break.html (accessed Dec. 27, 2026).

[24] Mozilla, "Update on Firefox Send and Firefox Notes," *The Mozilla Blog*, 17 Sep. 2020. [Online]. Available: https://blog.mozilla.org/en/mozilla/update-on-firefox-send-and-firefox-notes/ (accessed Dec. 27, 2026).

[25] Sophos Naked Security, "Mozilla turns off Firefox Send following malware abuse reports," Jul. 2020. [Online]. Available: https://www.sophos.com/en-us/blog/mozilla-turns-off-firefox-send-following-malware-abuse-reports (accessed Dec. 27, 2026).

[26] Google, "Client-side encryption FAQ" and "Client-side encryption setup overview," *Google Workspace Admin Help*. [Online]. Available: https://support.google.com/a/answer/14328489 and https://support.google.com/a/answer/14309952 (accessed Dec. 27, 2026).

[27] Google, "Share files from Google Drive" (section "Add an expiration date"), *Google Drive Help*. [Online]. Available: https://support.google.com/drive/answer/2494822 (accessed Dec. 27, 2026).

[28] Google, "Turn on 2-Step Verification," *Google Account Help*. [Online]. Available: https://support.google.com/accounts/answer/185839 (accessed Dec. 27, 2026).

[29] Google, "Deploy 2-Step Verification," *Google Workspace Admin Help*. [Online]. Available: https://knowledge.workspace.google.com/admin/security/deploy-2-step-verification (accessed Dec. 27, 2026).

[30] Google, "Let users see file activity (Activity dashboard)" and "Drive log events," *Google Workspace Admin Help*. [Online]. Available: https://support.google.com/a/answer/7573825 and https://support.google.com/a/answer/4579696 (accessed Dec. 27, 2026).

[31] Google, "How to download your Google data" (Google Takeout), *Google Account Help*. [Online]. Available: https://support.google.com/accounts/answer/3024190 (accessed Dec. 27, 2026).

[32] Google, "Delete your Google Account," *Google Account Help*. [Online]. Available: https://support.google.com/accounts/answer/32046 (accessed Dec. 27, 2026).

[33] Dropbox, "Encrypted team folders: an overview," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/security/encrypted-team-folders (accessed Dec. 27, 2026).

[34] Dropbox, "How to set or change shared link permissions," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/share/set-link-permissions (accessed Dec. 27, 2026).

[35] Dropbox, "How to enable two-step verification," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/account-access/enable-two-step-verification (accessed Dec. 27, 2026).

[36] Dropbox, "How to require two-factor authentication for Dropbox teams," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/teams-admins/team-member/two-step-verification (accessed Dec. 27, 2026).

[37] Dropbox, "File activity" and "View team activity in the admin console," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/files-folders/file-activity and https://help.dropbox.com/teams-admins/admin/view-activity (accessed Dec. 27, 2026).

[38] Google, "How Google retains data we collect," *Google Privacy & Terms*. [Online]. Available: https://policies.google.com/technologies/retention (accessed Dec. 27, 2026).

[39] Dropbox, "The Dropbox Privacy Policy: frequently asked questions," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/accounts-billing/security/privacy-policy-faq (accessed Dec. 27, 2026).

[40] MEGA, "How does MEGA's zero-knowledge encryption work?," *MEGA Help Centre*, updated 24 Mar. 2025. [Online]. Available: https://help.mega.io/security/data-protection/zero-knowledge-encryption (accessed Dec. 27, 2026).

[41] MEGA, "How can I make my links more secure?," *MEGA Help Centre*, updated 14 Jul. 2026. [Online]. Available: https://help.mega.io/security/data-protection/make-links-more-secure (accessed Dec. 27, 2026).

[42] MEGA, "Why should I enable two-factor authentication (2FA)?," *MEGA Help Centre*, updated 16 Mar. 2026. [Online]. Available: https://help.mega.io/accounts/password-management/two-factor-authentication (accessed Dec. 27, 2026).

[43] MEGA, "How can I check MEGA login sessions and log them out remotely?," *MEGA Help Centre*, updated 3 Nov. 2026. [Online]. Available: https://help.mega.io/security/data-protection/login-sessions (accessed Dec. 27, 2026).

[44] MEGA, "How do I delete my MEGA account?," *MEGA Help Centre*, updated 18 Jun. 2026. [Online]. Available: https://help.mega.io/accounts/delete-account/delete-mega-account (accessed Dec. 27, 2026).

[45] MEGA, "Privacy and Data Policy." [Online]. Available: https://mega.io/privacy (accessed Dec. 27, 2026).

[46] Tresorit, "Cloud storage security." [Online]. Available: https://tresorit.com/security (accessed Dec. 27, 2026).

[47] Tresorit, "Manage shared links," *Tresorit Help Center*, updated 6 Oct. 2026. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/360005537333-Manage-shared-links (accessed Dec. 27, 2026).

[48] Tresorit, "Two-step verification," *Tresorit Help Center*. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/216114307-Two-step-verification (accessed Dec. 27, 2026).

[49] Tresorit, "Folder activity logs," *Tresorit Help Center*. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/360011757753-Folder-activity-logs (accessed Dec. 27, 2026).

[50] Dropbox, "Access personal information on your Dropbox account," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/accounts-billing/security/access-personal-information (accessed Dec. 27, 2026).

[51] Tresorit, "Delete account," *Tresorit Help Center*, updated 21 Oct. 2026. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/360008033453-Delete-your-account (accessed Dec. 27, 2026).

[52] Proton, "The Proton Drive security model," *Proton Blog*. [Online]. Available: https://proton.me/blog/protondrive-security (accessed Dec. 27, 2026).

[53] Proton, "How to create a shareable link in Proton Drive," *Proton Support*. [Online]. Available: https://proton.me/support/drive-shareable-link (accessed Dec. 27, 2026).

[54] Proton, "Enforcing two-factor authentication (2FA) for organizations," *Proton Support*. [Online]. Available: https://proton.me/support/two-factor-authentication-organization (accessed Dec. 27, 2026).

[55] Proton, "Proton Drive for Business core features" and "Activity monitor," *Proton*. [Online]. Available: https://proton.me/business/drive/features and https://proton.me/support/business-activity-monitor (accessed Dec. 27, 2026).

[56] Tresorit, "Logging, anonymization and retention," *Tresorit Help Center*. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/10367647725202-Logging-Anonymization-and-Retention (accessed Dec. 27, 2026).

[57] Proton, "How to delete your Proton Account," *Proton Support*. [Online]. Available: https://proton.me/support/delete-account (accessed Dec. 27, 2026).

[58] Proton, "Proton Drive privacy policy." [Online]. Available: https://proton.me/drive/privacy-policy (accessed Dec. 27, 2026).

[59] OWASP Foundation, "Password Storage Cheat Sheet," *OWASP Cheat Sheet Series*. [Online]. Available: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html (accessed Dec. 27, 2026).

---

# Appendices

- **Appendix A: Security policies.** Nine ISMS policies, each mapped to ISO/IEC 27001:2022 Annex A controls [13].
- **Appendix B: Full risk register.** All 25 risks with inherent and residual scores, treatments, controls and status (also delivered as `Amanah-Risk-Register.xlsx`).
- **Appendix C: API summary.** Endpoints, session requirements and audit events (SDS 9).

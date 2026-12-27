# 7 Threat Model

This chapter identifies what Amanah must protect, who might attack it, where trust changes inside the system, and how each threat is countered. Threats are enumerated with Microsoft's STRIDE method [16] (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege). Every mitigation is traced to a requirement (`FR-*`, `NFR-*`), a security invariant (`INV-*`), a design decision (`D-*`), an automated test or an Attack Lab card. The residual threats identified here are carried into the risk assessment in Chapter 8.

## 7.1 System overview and security goal

Amanah is a single-process web application. A React single-page application running in the user's browser performs all file cryptography with the Web Crypto API; a FastAPI server handles accounts, authorisation, storage, rate limiting and the audit log; SQLite (`data/amanah.db`) holds metadata, wrapped keys and the audit log; and a blob directory (`data/blobs/`) holds ciphertext under random names (SDS 2, SDS 8).

Each file is encrypted with AES-256-GCM under its own random key (INV-02). The file key is wrapped with each authorised user's RSA-OAEP-3072 public key (FR-SHR-02), with a key derived from a link secret carried in the URL fragment (FR-LNK-02), or split into Shamir shares for Restricted files (FR-APR-01). Uploads are signed with the uploader's ECDSA P-256 key over a manifest that binds file id, version, signer and ciphertext hashes (FR-FILE-02). Passwords are stretched in the browser (PBKDF2-SHA256, 600,000 iterations) and split by HKDF into an authentication key, which the server hashes again with Argon2id, and a key-encryption key (KEK), which never leaves the browser (INV-07, D-02). The server never receives the password or any key that decrypts data, but the authentication key is password-equivalent for sign-in step 1 (D-23), so TOTP is still required.

**Security goal.** The confidentiality and integrity of every file, file name and key must hold even against the operator of the server: *the browser encrypts, the server stores and enforces, and neither trusts the other blindly*. Concretely, the server never receives plaintext files, names, file keys, private keys, passwords, KEKs, recovery keys or link keys (INV-01); any modification of stored data is detected before a file is shown as valid (INV-06); and the server enforces every permission so that a malicious client cannot overreach (INV-05).

## 7.2 Assets

Importance is rated High (H), Medium (M) or Low (L) for confidentiality (C), integrity (I) and availability (A).

| # | Asset | Where it exists | C | I | A |
| --- | --- | --- | --- | --- | --- |
| A1 | File contents | Browser memory (plaintext); `data/blobs/` (ciphertext only) | H | H | M |
| A2 | File and folder names, MIME types | Browser memory; encrypted `meta_ct` / `name_ct` in the DB | H | M | M |
| A3 | File keys | Browser memory; DB only as wrapped keys, link-wrapped keys or Shamir shares | H | H | H |
| A4 | User private keys and vault key | Browser memory as non-extractable `CryptoKey` (FR-KEY-06); DB encrypted under KEK and recovery KEK (FR-KEY-03) | H | H | H |
| A5 | Passwords, auth keys, KEKs | Browser only; DB holds Argon2id of the auth key (INV-07) | H | H | M |
| A6 | Recovery keys | Shown once to the user; DB holds Argon2id of the recovery auth value (SDS 5.2) | H | H | H |
| A7 | Session and challenge tokens | HttpOnly cookies; DB holds SHA-256 of the token (SDS 6.2) | H | H | M |
| A8 | TOTP secrets and backup codes | DB: Fernet-encrypted secret, HMAC of each backup code (SDS 5.10) | H | H | M |
| A9 | Link secrets and link passwords | URL fragment and visitor's browser; DB holds SHA-256 of the access token (SDS 5.7) | H | M | M |
| A10 | Audit log | `audit_log` table, HMAC hash chain (INV-09) | M | H | M |
| A11 | Personal data (name, e-mail, IP, user agent, device id) | DB tables `users`, `sessions`, `known_devices`, `audit_log` | M | M | L |
| A12 | Server secrets (`AMANAH_SECRET_KEY`, `AMANAH_AUDIT_KEY`, `AMANAH_TOTP_KEY`) | Process environment / `backend/.env` (NFR-SEC-04) | H | H | H |
| A13 | Availability of the service | FastAPI process, SQLite, disk | L | M | H |

*Table 7.1: Assets and their confidentiality, integrity and availability importance*

## 7.3 Attackers

| # | Attacker | Capabilities | Main goals |
| --- | --- | --- | --- |
| AT1 | External attacker | Any HTTP request from the internet; automated guessing; phishing | Account takeover, file access, enumeration, denial of service |
| AT2 | Malicious recipient | Legitimate account with a share, link or approval role | Keep access after revocation, re-share, escalate to other files, forge files |
| AT3 | Malicious or curious administrator | Admin role in the web UI and API | Read user files, alter the audit log, act without trace |
| AT4 | Attacker with a stolen database copy | Offline read access to `amanah.db` and `data/blobs/` | Recover files, passwords, keys, second-factor seeds |
| AT5 | Attacker in full control of the server (strongest) | Reads and rewrites DB and blobs, alters API responses, may know server secrets | Substitute content or public keys, forge senders, rebuild the audit log |
| AT6 | Network attacker | Observes or modifies traffic between browser and server | Steal tokens or secrets in transit, inject content |
| AT7 | Malware on the user's own device | Reads memory and keystrokes on the endpoint | **Out of scope.** No web application can protect plaintext that the user's own compromised device displays. |

*Table 7.2: Attacker profiles*

AT5 is the attacker the zero-knowledge design is built against: the system must not reveal plaintext to it (INV-01) and must not let it pass off modified content as valid (INV-06). The one capability of AT5 that web-delivered end-to-end encryption cannot remove, serving modified JavaScript, is recorded as a residual threat (T29).

## 7.4 Trust boundaries and data flow

Four trust boundaries are relevant:

- **TB1: Browser to Internet.** Only the browser holds plaintext and unwrapped keys. Everything leaving it is ciphertext, wrapped keys, public keys, signatures, hashes, the derived auth key and access tokens. Link secrets stay in the URL fragment, which browsers do not send (FR-LNK-02).
- **TB2: Internet to FastAPI.** All input is untrusted. The server authenticates the session cookie, checks the CSRF header on state-changing calls (NFR-SEC-03), validates bodies with Pydantic `extra="forbid"` (NFR-SEC-05), applies rate limits (SDS 6.6) and routes every permission decision through `services/access.py` (SDS 7).
- **TB3: FastAPI to storage.** SQLite and the blob directory are assumed stealable (AT4). They hold only ciphertext, wrapped keys, hashes and Fernet- or HMAC-protected second-factor material. Server secrets are held in the environment, not in the database (NFR-SEC-04).
- **TB4: Administrator to system.** The admin role is a separate principal that receives metadata only (FR-ADM-05) and gains no rights in the access service (INV-10).

```mermaid
flowchart LR
    subgraph TB1[TB1 User device]
        U[User]
        B[Browser SPA and Web Crypto]
        V[Visitor browser]
    end
    subgraph TB2[TB2 Server process]
        API[FastAPI routers]
        ACC[Access service]
        AUD[Audit service]
    end
    subgraph TB3[TB3 Storage]
        DB[(SQLite metadata wrapped keys audit log)]
        BL[(Blob store ciphertext only)]
    end
    subgraph TB4[TB4 Administration]
        AD[Admin browser]
    end
    ENV[Environment secrets]
    U -->|password and files stay local| B
    B -->|auth key, ciphertext, wrapped keys, signatures| API
    API -->|ciphertext, wrapped key for this user, public keys| B
    V -->|link id and access token in POST body| API
    API -->|link-wrapped key and ciphertext| V
    AD -->|admin requests| API
    API -->|counts and metadata only| AD
    API --> ACC
    ACC -->|grant or 404| API
    API --> AUD
    API -->|ORM bound queries| DB
    API -->|random blob names| BL
    AUD -->|HMAC chained entries| DB
    ENV -->|session audit and TOTP keys| API
```

*Figure 7.1: Data-flow diagram with trust boundaries TB1 to TB4. No plaintext, file key, private key, password, KEK or link secret crosses TB1.*

## 7.5 STRIDE analysis

Residual ratings use the qualitative scale Very low, Low, Medium, High, and correspond to the residual scores in the risk register (Chapter 8). Tests refer to `backend/tests/` unless stated otherwise; Vitest suites live in `frontend/src/crypto/__tests__/`; end-to-end tests live in `tools/e2e/tests/`.

| # | Element | STRIDE | Threat | Mitigation (IDs) | Verification | Residual |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Sign-in | S | Password guessing or credential stuffing | Argon2id on a PBKDF2-derived auth key (INV-07, D-02); lockout after 5 failures for 15 min (FR-AUTH-06) and rate limits per IP and per e-mail (SDS 6.6) slow guessing; mandatory TOTP (INV-08) is the main barrier | `test_lockout_after_five_failures`, `test_rate_limit_per_ip`; Attack Lab "Brute-force login" | Low |
| T2 | Sign-in | S | Stolen password used alone | Second step with TOTP or single-use backup code before any session (FR-AUTH-05); wrong codes count toward the same lockout, also on session-protected code checks; new-device alert (FR-AUTH-11) | `test_login_two_steps`, `test_wrong_totp_codes_count_toward_lockout`, `test_locked_account_gets_no_more_code_guesses`, `test_new_device_alert` | Low |
| T3 | Session | S | Session theft through XSS | React output escaping prevents XSS (INV-14); strict CSP without inline script is defence in depth (NFR-SEC-02); opaque token in an HttpOnly SameSite=Strict cookie that script cannot read (NFR-SEC-03, D-06) | `test_health_has_security_headers`, `test_csrf_required_and_cookie_flags`; Attack Lab "Stored XSS" | Low |
| T4 | Session | S/T | Cross-site request forgery on authenticated endpoints | SameSite=Strict cookies plus double-submit `X-CSRF-Token` header on every non-GET request (SDS 6.1) | `test_csrf_required_and_cookie_flags` | Low |
| T5 | Stored file | I | Database or blob theft reveals files | Client-side AES-256-GCM with per-file keys; server holds no keys (INV-01, INV-02, D-01) | `test_upload_stores_only_ciphertext`; Attack Lab "Insider DB view"; AC-01 | Very low |
| T6 | Stored file | T | Ciphertext or metadata modified on the server | AES-GCM releases no plaintext unless the tag (with purpose-bound AAD) verifies; ECDSA manifest signature checked in the browser; save refused and `integrity_failure` audited (INV-06, FR-FILE-07, D-15) | Vitest "INV-02: swapping version id in AAD fails", "INV-06: sign/verify"; Attack Lab "Ciphertext tampering"; AC-03 | Very low |
| T7 | Public keys | S/T | Server swaps a recipient's public key to intercept a shared file key | Fingerprint shown before first share (FR-SHR-03, FR-KEY-05); trust-on-first-use pinning with a red warning on change (D-14) | Vitest "FR-KEY-05: fingerprint matches" (Python twin) | Medium (users may skip verification) |
| T8 | Upload | R | Uploader denies having sent a file | ECDSA P-256 signature over the manifest, verified by the server on upload and by recipients on download (FR-FILE-02, FR-SHR-08); a valid signature proves the key holder signed, and the key is linked to the person by fingerprint (D-14); `file_uploaded` audit entry | `test_upload_with_bad_signature_rejected`; Attack Lab "Forged sender" | Low |
| T9 | Audit log | T/R | Insider edits, deletes or reorders log entries | HMAC-SHA256 chain with contiguous sequence numbers detects edits, deletions and reordering; verification names the first broken entry (INV-09, FR-AUD-04, D-11); serialised appends (D-19) | `test_verify_detects_edit`, `test_verify_detects_deletion`, `test_verify_detects_reorder_and_tail_rewrite`, `test_attacker_without_key_cannot_rebuild`; Attack Lab "Audit tampering"; AC-04 | Medium if the audit key is also stolen |
| T10 | Share link | I | Link leaked in chat or e-mail | Mandatory expiry (≤ 30 days), download limits, one-time use, optional password, revoke (FR-LNK-01, FR-LNK-04) | `test_one_time_password_and_expiry`, `test_list_extend_revoke_links`; AC-08 | Medium |
| T11 | Share link | I | Link id guessing | 128-bit random ids; access-token proof before any data; identical 404s; per-IP rate limit (FR-LNK-05) | `test_link_failures_identical`, `test_link_guessing_rate_limited`; Attack Lab "Link guessing" | Very low |
| T12 | Share link | I | Server or proxy logs capture the link key | Secret only in the URL fragment, which is not sent in HTTP requests; access tokens only in POST bodies; `Referrer-Policy: no-referrer` (FR-LNK-02, SDS 9.7, NFR-SEC-02); the fragment can still leak through history, extensions or a compromised device | `test_link_open_and_download_as_visitor`; Vitest "FR-LNK-02/06: link and quick-share tokens match" | Very low |
| T13 | Access control | E | User accesses another user's file by id (IDOR) | Single decision point `services/access.py`; denial is 404 (SDS 7, INV-05, D-12); identity from the session only (INV-04) | `test_access_matrix`, `test_unknown_file_and_anonymous_denied`, `test_old_epoch_share_denied` | Low |
| T14 | Admin | E/I | Administrator reads user files | Admin role grants nothing in the access service; admin endpoints never return wrapped keys, ciphertext or encrypted metadata (INV-10, FR-ADM-05) | `test_admin_gets_404_on_every_content_endpoint`, `test_admin_sees_metadata_only`; Attack Lab "Admin overreach"; AC-07 | Very low |
| T15 | Revoked recipient | I | Recipient kept a copy of the file key | Wrapped key deleted on revoke (FR-SHR-06); key rotation re-encrypts all versions and revokes links (FR-SHR-07, D-04, D-20); already-downloaded plaintext is a stated limitation | `test_revoke_and_role_change`, `test_rotation_replaces_keys_atomically` | Medium |
| T16 | Uploads | T | Malicious file shared through the system | File-type allowlist (D-22): only listed extensions with matching signatures; executables, scripts and macro Office files refused even when renamed; checked before encryption and after decryption (FR-FILE-03, FR-FILE-08). This is hygiene, not malware protection: a modified client can skip the upload check and the server cannot scan ciphertext (D-08) | `files-lab.test.ts` allowlist tests; Attack Lab "Malicious upload" | Medium |
| T17 | API | D | Flooding sign-in, uploads, links or Quick Share | Rate limits (SDS 6.6), 50 MB file cap, 1 GB quota, Quick Share caps (FR-FILE-01, FR-LNK-06), upload body limits | `test_size_cap_and_quota`, `test_quick_share`, `test_rate_limit_per_ip` | Medium (single process, D-10) |
| T18 | Database | T/I | SQL injection | Parameterised queries through the ORM prevent SQL injection; no raw SQL outside migrations (INV-13, checked); Pydantic validation (NFR-SEC-05) | `test_register_rejects_duplicate_and_bad_input`; Attack Lab "SQL injection" | Very low |
| T19 | Account recovery | S | Attacker resets a victim's password | Requires the recovery key **and** a TOTP or backup code; generic errors; all other sessions revoked (FR-AUTH-10) | `test_recovery_resets_password_and_ends_sessions` | Low |
| T20 | Restricted file | E | One insider grants access alone | Shamir 2-of-3 key splitting; one-time 24-hour grant; no shares or links (FR-APR-01..06, D-16) | `test_two_of_three_approval_flow`, `test_two_denials_close`; Vitest "FR-APR-02: one share reveals nothing" | Low |
| T21 | Privacy | I | Image or PDF metadata leaks location or author | EXIF and PDF Info stripping before encryption, on by default (FR-FILE-04) | Vitest "FR-FILE-04: PDF Info dictionary contents are removed" | Low |
| T22 | Account lookup | I | Attacker learns who has an account | Generic errors, dummy Argon2 verify and stable fake salts at login, pre-login and recovery (INV-12); sign-up exception rate-limited (D-09) | `test_generic_errors_and_fake_salt` | Low–Medium |
| T23 | Network | I/T | Eavesdropping or modification in transit | HTTPS with HSTS and `Secure` cookies when `AMANAH_HTTPS=true` (NFR-SEC-02/03); payloads already encrypted and signed end to end | `test_hsts_when_https` | Low |
| T24 | TOTP store | I/S | TOTP secrets stolen from a database copy | Secrets encrypted with Fernet under `AMANAH_TOTP_KEY` held outside the DB; backup codes stored as HMAC-SHA256; time-step replay guard (SDS 5.10, NFR-SEC-04) | `test_totp_replay_rejected`, `test_backup_code_single_use`, `test_refuses_bad_totp_key_and_equal_keys` | Low |
| T25 | Metadata | I | Operator or DB thief learns ciphertext sizes, timestamps and sharing relationships | Names, types and plaintext sizes are inside encrypted metadata (SDS 5.4); random blob names (SDS 8); residual metadata needed for operation remains visible | Attack Lab "Insider DB view" | Medium (accepted) |
| T26 | Public endpoints | S/T | CSRF against `/api/public/*`, which is exempt from the CSRF header | Public endpoints use no ambient authority: every call must present the access token derived from the fragment secret, which a cross-site page cannot know (SDS 5.7, 9.7) | `test_link_failures_identical` | Very low |
| T27 | Links and shares | E | Concurrent requests bypass one-time links or download limits | SQLite `BEGIN IMMEDIATE`; counter incremented in the same transaction as the decision (SDS 7); consistent audit-lock ordering (D-19) | `test_one_time_password_and_expiry`, `test_no_lock_inversion_between_sqlite_and_audit`; Attack Lab "One-time link replay" | Low |
| T28 | Account deletion | I | Deleted wrapped keys recovered from free pages of the DB file | `PRAGMA secure_delete=ON` (FR-PRV-02) | `test_shredded_keys_leave_no_residue_in_db_file`, `test_crypto_shred`; AC-09 | Very low |
| T29 | Frontend delivery | T/I | Server or third party serves modified JavaScript that exfiltrates keys | Self-hosted assets, CSP `script-src 'self'`, no external CDNs (NFR-SEC-02, INV-14); an operator-level compromise remains a limit of web end-to-end encryption | `test_health_has_security_headers` | Medium (accepted) |
| T30 | Session | S | Replay of a captured request after sign-out | Server-side session revocation; opaque tokens stored as SHA-256; idle (15 min) and absolute (12 h) expiry (FR-AUTH-08/09, D-06) | `test_logout_revokes_session_and_replay_fails`, `test_idle_and_absolute_expiry`; Attack Lab "Session replay" | Very low |
| T31 | Canary files | R/I | Insider or outsider probes decoy files without detection | Any access by someone other than the creating admin raises a high-severity alert and an audit entry, including denied probes (FR-ADM-04) | `test_canary_alerts_on_access`, `test_canary_probe_by_outsider_is_recorded` | Low |

| T32 | Sign-in | S | Derived auth key captured in transit and replayed for sign-in step 1 | Auth key is password-equivalent only for step 1 (D-23); TOTP required for step 2 (INV-08); stored as Argon2id; lockout and rate limits; HTTPS in deployment; the key cannot decrypt data (independent HKDF branch) | `test_register_requires_totp_then_activates`, `test_login_two_steps` | Low |
| T33 | Lockout | D | Attacker deliberately enters wrong passwords to lock a victim out | Lockout lasts only 15 minutes; generic messages; per-IP rate limits; accepted trade-off of FR-AUTH-06 | `test_lockout_after_five_failures` | Low–Medium (accepted) |

*Table 7.3: STRIDE threat analysis (T1 to T33)*

Threats T23 to T33 were added to the initial list during design and implementation. T2, T27, T28 and T31 correspond to weaknesses found in an internal security review (lockout not applied to session-protected code checks, check-then-update races on one-time links and download limits, deleted key material in free pages, unrecorded canary probes by outsiders) and fixed before release; the review also corrected audit-lock ordering (D-19) and allowed integrity reports after the last permitted download (`test_integrity_report_after_last_download`).

## 7.6 Attack trees

Each tree decomposes an attacker goal into alternative (OR) branches. Every leaf ends at the control that blocks it, or at a residual risk where the control depends on user behaviour.

```mermaid
flowchart TD
    G[Goal: read Alice's confidential file]
    G --> A1[Steal ciphertext from DB or blobs]
    G --> A2[Obtain the file key]
    G --> A3[Take over Alice's account]
    G --> A4[Abuse a legitimate access path]
    A1 --> M1[Blocked: AES-256-GCM, no key on server INV-01 INV-02]
    A2 --> B1[Admin requests key or blob]
    A2 --> B2[Server swaps Bob's public key]
    A2 --> B3[Read link key from logs]
    A2 --> B4[Recover deleted wrapped keys]
    B1 --> M2[Blocked: admin gets 404 INV-10]
    B2 --> M3[Fingerprint check and TOFU pin D-14, residual if unverified]
    B3 --> M4[Not logged: key in URL fragment FR-LNK-02, residual via history or extensions]
    B4 --> M5[Blocked: secure_delete FR-PRV-02]
    A3 --> C1[Guess or stuff password]
    A3 --> C2[Phish password only]
    A3 --> C3[Steal session via XSS]
    A3 --> C4[Reset password via recovery]
    C1 --> M6[Slowed: Argon2id, lockout, rate limit FR-AUTH-06, TOTP still needed]
    C2 --> M7[Blocked: mandatory TOTP INV-08]
    C3 --> M8[Blocked: React escaping INV-14, HttpOnly cookie, CSP as backup]
    C4 --> M9[Blocked: recovery key plus TOTP FR-AUTH-10]
    A4 --> D1[Request file by id IDOR]
    A4 --> D2[Reuse leaked or one-time link]
    A4 --> D3[Revoked recipient keeps key]
    D1 --> M10[Blocked: access service 404 INV-05]
    D2 --> M11[Blocked: expiry, limits, one-time, BEGIN IMMEDIATE FR-LNK-01]
    D3 --> M12[Key rotation FR-SHR-07, residual for downloaded copies]
```

*Figure 7.2: Attack tree for the goal "Read Alice's confidential file"*

```mermaid
flowchart TD
    G[Goal: make Bob accept a forged file]
    G --> A1[Modify stored ciphertext]
    G --> A2[Replace signature with attacker key]
    G --> A3[Swap Alice's public signing key]
    G --> A4[Upload as Alice]
    G --> A5[Swap ciphertext between files or versions]
    G --> A6[Ship a harmful file type]
    A1 --> M1[Detected: GCM tag and hash check, save refused INV-06]
    A2 --> M2[Detected: signature fails, Unverified sender FR-SHR-08]
    A3 --> M3[TOFU pin warns on key change D-14, residual if ignored]
    A4 --> B1[Steal Alice's session]
    A4 --> B2[Forge Alice's signature]
    B1 --> M4[Blocked: HttpOnly, CSRF token, TOTP NFR-SEC-03]
    B2 --> M5[Blocked: server verifies ECDSA against session user FR-FILE-02]
    A5 --> M6[Blocked: AAD binds file and version ids SDS 5.4]
    A6 --> M7[Type allowlist after decryption D-22, hygiene only, residual D-08]
```

*Figure 7.3: Attack tree for the goal "Make Bob accept a forged file"*

## 7.7 Summary of residual threats

Most threats are reduced to Low or Very low because the server holds nothing that decrypts a file and because browsers verify what the server returns. The following residual threats remain and are carried into the risk register (Chapter 8):

1. **Public key substitution (T7, R-13).** Trust-on-first-use pinning detects a key change after the first contact, but the first share is only as safe as the user's fingerprint comparison (D-14).
2. **Leaked share links (T10, R-05).** A link is a bearer credential until it expires, is exhausted or is revoked.
3. **Revoked recipients (T15, R-14).** Rotation protects future versions; data already downloaded cannot be recalled.
4. **Malicious content (T16, R-11).** The server cannot scan ciphertext (D-08). The browser's file-type allowlist (D-22) and the Verified Sender badge reduce casual abuse but are not malware protection.
5. **Audit key compromise (T9, R-07).** An attacker holding both the database and `AMANAH_AUDIT_KEY` could rebuild the chain (D-11); the key is kept outside the database and the head hash can be exported.
6. **Denial of service (T17, R-12).** The rate limiter is in-memory and single-process (D-10); files are limited to 50 MB one-shot encryption (D-07).
7. **Metadata leakage (T25, R-25).** Ciphertext sizes, timestamps and sharing relationships remain visible to the operator.
8. **Malicious JavaScript delivery (T29, R-21).** A fully compromised server could serve modified frontend code; this is the known limit of browser-based end-to-end encryption.
9. **Account enumeration at sign-up (T22, R-15)** is accepted (D-09).
10. **Auth key replay (T32).** The derived auth key is password-equivalent for sign-in step 1 (D-23); TOTP remains the barrier. OPAQUE or SRP is future work.
11. **Lockout abuse (T33).** The lockout that slows guessing can be used to lock a victim out for 15 minutes.

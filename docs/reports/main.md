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

Conventional cloud storage providers hold the keys to stored files, so a breach, an insider or a legal demand can expose user data. Amanah is a file sharing web application in which files are encrypted and signed in the browser; the server stores only ciphertext and wrapped keys. Files are encrypted with AES-256-GCM under per-file keys, shared by wrapping the key with the recipient's RSA-OAEP-3072 key, and signed with ECDSA P-256 so that recipients detect modification, including by the server. The server enforces mandatory TOTP, lockout, one access-control service, fragment-keyed links, two-of-three approvals for Restricted files, an HMAC-chained audit log and erasure by crypto-shredding. In the final runs 108 backend, 85 frontend unit and 8 end-to-end tests passed, backend line coverage was 91%, and 12 of 12 simulated attacks were blocked or detected.

---

# 1 Introduction

## 1.1 Problem and objectives

Mainstream cloud storage encrypts data in transit and at rest but manages the keys itself, so whoever controls the provider's infrastructure can read stored files. Sharing adds forwarded links, recipients who keep access, and no way to confirm that a received file is the one uploaded. Amanah's objectives are:

1. **Zero-knowledge storage:** the server never receives plaintext files, names, file keys, private keys, passwords or link secrets (INV-01).
2. **Secure sharing:** with users and through expiring, download-limited links; revocation; sender verification.
3. **Strong authentication and access control:** mandatory 2FA, throttled guessing, all permissions decided on the server in one place.
4. **Demonstrable defences:** each property checked by an automated test and, where possible, an Attack Lab card.

Design principle: *the browser encrypts, the server stores and enforces, and neither trusts the other blindly.*

## 1.2 Scope

**In scope:** a single-process web application (FastAPI, React) with TOTP accounts, encrypted upload, versions and trash, sharing by user and link, anonymous Quick Share, Restricted-file approvals, Security Center, verifiable audit log, admin dashboard, GDPR export and deletion, Crypto Lab and Attack Lab. **Out of scope** (SRS 1): mobile apps, email delivery, server-side malware scanning (impossible on ciphertext, D-08), multi-server deployment and malware on the user's device. Appendix A holds the security policies, Appendix B the full risk register, Appendix C the API summary.

---

# 2 Background and related systems

## 2.1 Case studies

- **Dropbox (2012, confirmed 2016):** credentials stolen in 2012 through an employee account (email addresses with hashed, salted passwords) were confirmed genuine in 2016 and passwords were reset [1]. *Lesson: credential security matters;* Amanah stores only an Argon2id hash of a derived key and makes TOTP mandatory.
- **ETH Zurich analysis of MEGA (2022):** a malicious server could recover users' RSA private keys and file keys because key material lacked integrity protection and used AES-ECB [2]. *Lesson: end-to-end encryption must be implemented correctly;* Amanah encrypts every key with AES-GCM, binds ciphertexts with AAD and signs manifests.
- **Firefox Send (2020):** Mozilla's encrypted sharing service was suspended after abuse for malware and spear phishing [4] and later discontinued [3]. *Lesson: encrypted sharing still carries abuse risk;* Amanah requires 2FA accounts, limits links and rate-limits Quick Share.

## 2.2 Comparison with current products

| Product | E2EE by default | Zero-knowledge | File signatures |
| --- | --- | --- | --- |
| Google Drive | No; client-side encryption on Enterprise/Education plans only [5] | No by default [5] | Not documented |
| Dropbox | No; opt-in encrypted team folders (Business Plus+) [6] | Only in those folders [6] | Not documented |
| MEGA | Yes [7] | Yes (claimed; see [2]) [7] | Not documented |
| Tresorit | Yes [8] | Yes [8] | Not documented (authenticated encryption only) [8] |
| Proton Drive | Yes [9] | Yes [9] | Yes, uploader signs block hashes [9] |
| **Amanah** | Yes (INV-01) | Yes (AC-01, AC-07) | Yes, ECDSA verified in the browser (INV-06) |

*Table 2.1: Comparison with current products (vendor documentation accessed 27 Dec. 2026; "not documented" means not confirmed, not absent).*

Amanah does not claim to be more secure than these products; its distinguishing feature as a course project is that mandatory 2FA, per-download signature verification, a verifiable audit chain, threshold approvals and crypto-shredding are stated as invariants and checked by tests.

---

# 3 Requirements summary

The SRS defines functional (`FR-*`) and non-functional (`NFR-*`) requirements, invariants (`INV-*`) and acceptance checks (`AC-*`, Section 11.2). Key numbers: passwords ≥ 12 characters with zxcvbn ≥ 3 (FR-AUTH-01); lockout after 5 failures for 15 min (FR-AUTH-06); sessions 15 min idle / 12 h absolute (FR-AUTH-08); 50 MB per file, 1 GB quota (FR-FILE-01); links expire within 30 days (FR-LNK-01); 10 MB upload under 5 s (NFR-PERF-02); backend coverage ≥ 80% (NFR-MAINT-01); 2-core, 8 GB laptop without Docker (NFR-PERF-01). Actors are visitor, user, owner, recipient, approver, admin (no keys) and attacker (Table 7.1).

| ID | Invariant |
| --- | --- |
| INV-01 | Server never receives plaintext, names, file/private keys, passwords, KEKs, recovery or link keys |
| INV-02 | AES-256-GCM, unique key per file, fresh IV per encryption |
| INV-03 | File key only via a valid wrapped copy addressed to the user |
| INV-04 | Identity only from the server session |
| INV-05 | Every authorisation check on the server |
| INV-06 | Altered ciphertext or signature never shown as valid; logged |
| INV-07 | Only an Argon2id hash of a client-derived auth key stored |
| INV-08 | No active account without TOTP |
| INV-09 | Audit log append-only, hash-chained, tampering detectable |
| INV-10 | Admins cannot obtain file keys or plaintext |
| INV-11 | Fail closed: deny and reveal nothing |
| INV-12 | No email enumeration at login, pre-login, recovery (sign-up excepted, D-09) |
| INV-13 | No raw SQL outside migrations |
| INV-14 | Untrusted text rendered as text only |
| INV-15 | Synthetic data only |

*Table 3.1: Security invariants.*

---

# 4 System design

## 4.1 Architecture

![Figure 4.1: System architecture](../../deliverables/figures/diagrams/204ccecc37ab-lg.png)

*Figure 4.1: System architecture. Only ciphertext, wrapped keys, public keys, signatures and the derived auth key cross from browser to server.*

One FastAPI process applies headers, CSRF checks and body limits in middleware; routers delegate to services, which use the SQLAlchemy ORM. SQLite holds metadata, wrapped keys and the audit log; ciphertext is stored on disk under random names (SDS 8). An in-process job runs retention every 10 minutes, and the same process serves the built frontend (NFR-PORT-01).

## 4.2 Key hierarchy

![Figure 4.2: Key hierarchy](../../deliverables/figures/diagrams/6e50c22cef0f-lg.png)

*Figure 4.2: Key hierarchy. The server stores only Argon2id hashes, the SHA-256 access hash, public keys and ciphertexts.*

The password branch yields an auth key (sent) and a KEK (never leaves the browser) by independent HKDF expansions, so the auth key reveals nothing about the KEK (D-02). The recovery key encrypts a second copy of the private keys. Share links keep their secret in the URL fragment; Restricted file keys are split into Shamir shares wrapped for three approvers.

## 4.3 Upload and share flow

```mermaid
sequenceDiagram
    participant O as Owner browser
    participant S as Server
    participant R as Recipient browser
    Note over O,S: Upload
    O->>O: Type allowlist check, strip metadata
    O->>O: New file key, AES-GCM encrypt content and name with AAD
    O->>O: Wrap file key for self (RSA-OAEP), sign manifest (ECDSA)
    O->>S: POST files: ciphertext, encrypted name, wrapped key, signature
    S->>S: Size cap, quota, rebuild manifest with session user, verify signature
    Note over O,R: Share
    O->>S: Look up recipient by email
    S-->>O: Recipient public keys
    O->>O: Compare and pin fingerprint, re-wrap file key for recipient
    O->>S: POST shares: wrapped key, role, expiry, limit
    R->>S: Download
    S->>S: access.require download, count download
    S-->>R: Ciphertext, wrapped key, signature
    R->>R: Unwrap, verify signature, decrypt, re-check type, save
```

*Figure 4.3: Encrypted, signed upload and sharing with a registered user (FR-FILE-01..04, FR-SHR-01..04).*

---

# 5 Authentication and access control

**Sign-in** (FR-AUTH-05):

1. `prelogin` returns the salt and iteration count; unknown emails get a stable fake salt (INV-12). The browser refuses parameters weaker than 600 000 iterations or a non-16-byte salt.
2. `login` sends the derived auth key; the server applies rate limits and lockout, verifies Argon2id (a dummy verify for unknown emails) and issues a 5-minute challenge cookie, not a session.
3. `login/totp` verifies a TOTP code (RFC 6238 [10], ±1 step, replay guard) or a single-use backup code; only then is a session created and the encrypted private keys returned for local decryption.

The server never receives the password or any key that decrypts data. It receives a derived login key, which is password-equivalent for sign-in step 1 (D-23) and is stored only as an Argon2id hash; TOTP is still required. New accounts stay `pending_2fa` until TOTP is verified (INV-08) and there is no "disable 2FA". Lockout (5 failures, 15 minutes) and rate limits (sign-in 10/min per IP, 20/h per email) slow guessing [11]; trade-off: an attacker can temporarily lock a victim out; mandatory TOTP is the main barrier. Sessions are opaque 32-byte tokens stored as SHA-256, revocable at once (D-06), in `HttpOnly`, `SameSite=Strict` cookies; state-changing requests also need an `X-CSRF-Token` header matching the CSRF cookie.

**Access control.** Every decision goes through `require()` in `services/access.py` (SDS 7), which returns a grant (owner, share, approval or link) or 404, never 403 (D-12). Identity comes only from the session (INV-04), and the admin role grants nothing (INV-10).

| Action | Allowed when |
| --- | --- |
| `read_meta`, `download` | Owner; valid share; approved unused grant; or link with access token. Counters updated in the same `BEGIN IMMEDIATE` transaction |
| `upload_version` | Owner or Editor share |
| `share`, `create_link` | Owner or share with re-sharing (people only); never for Restricted files (D-16) |
| `revoke`, `rename`, `move`, `classify`, `delete`, `rotate` | Owner only |
| `request_access` / `approve` | Non-owner of a Restricted file / one of its three approvers, once |

*Table 5.1: Access rules (SDS 7), verified row by row by `test_access_matrix`.*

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

| Layer | Technology |
| --- | --- |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, SQLite (WAL, secure delete), Pydantic v2, argon2-cffi, pyotp, cryptography |
| Frontend | React 18, Vite, TypeScript strict, Tailwind CSS, TanStack Query, self-hosted Inter |
| Cryptography | Web Crypto API (browser); `cryptography`, `argon2-cffi`, `hmac`, `hashlib` (server) |
| Quality | pytest, ruff (bandit rules), mypy strict; Vitest, ESLint; Playwright; pip-audit, npm audit |

*Table 12.1: Technology stack.*

Notable components: `frontend/src/crypto/` (pure, tested functions for every SDS 5 format); `vault/` (unlocked keys in memory only, FR-KEY-06); `crypto/filetype.ts` (allowlist with magic-byte checks, D-22); `services/signatures.py` (server-side manifest verification); `services/audit.py` (HMAC chain, D-19); and a Python twin of the formats whose known-answer vectors match the browser byte for byte. Figure 12.1 shows the main pages with synthetic data.

![Figure 12.1: Main pages](../../deliverables/figures/screens-grid.png)

*Figure 12.1: My Files (FR-FILE-05/11), share dialog with fingerprint verification (FR-SHR-03), Security Center (FR-SEC-01..06) and Attack Lab after "Run all" (FR-LAB-01, AC-10).*

---

# 13 Limitations and future work

- **No malware scanning (D-08, D-22):** the file-type allowlist reduces casual abuse; it is not malware protection and a modified client can skip it.
- **Password-equivalent auth key (D-23):** a captured key passes sign-in step 1; TOTP is still required. Future: OPAQUE/SRP.
- **Malicious server JavaScript:** the server delivers the encrypting code; this is the inherent limit of web end-to-end encryption.
- **Link fragments:** never sent to the server, but can leak through browser history, extensions, a compromised device or malicious JavaScript.
- **Revoked recipients keep downloaded copies** (FR-SHR-07).
- **Lockout abuse:** a victim can be locked out for 15 minutes.
- **Sign-up reveals registered emails** (D-09).
- **Audit chain rebuild** by someone holding both the database and the audit key; retention is a manual procedure (D-21).
- **50 MB one-shot encryption** (D-07); **no email delivery**; **trust on first use** instead of PKI (D-14); **single process** (D-10).
- **Partly verified:** image metadata removal checked by hand; PDF XMP metadata not removed.

Future work: OPAQUE/SRP login, chunked streaming encryption, verified key directory, email alerts, HTTPS deployment, signed builds with Subresource Integrity.

---

# 14 Conclusion

Amanah shows that a zero-knowledge file sharing service can be built with standard browser cryptography and a lightweight server. Files are encrypted in the browser under per-file AES-256-GCM keys, shared by RSA-OAEP wrapping and signed with ECDSA, so recipients detect modification even by the server, which nevertheless enforces every permission, mandatory 2FA and a tamper-evident audit log. The evidence comes from real runs: 108 backend tests (91% coverage), 85 frontend unit tests, 8 end-to-end tests, ten passing acceptance checks and 12 of 12 simulated attacks blocked or detected. The main residual limits, trust in server-delivered code and the password-equivalent login key, are documented with their remedies.

---

The source code, tests, documentation and all deliverables are available at https://github.com/MirHsnG/amanah.

# References

[1] Dropbox, "Resetting passwords to keep your files safe," *Dropbox Blog*, 25 Aug. 2016. [Online]. Available: https://blog.dropbox.com/topics/company/resetting-passwords-to-keep-your-files-safe (accessed Dec. 27, 2026).

[2] M. Backendal, M. Haller, and K. G. Paterson, "MEGA: Malleable Encryption Goes Awry," in *Proc. IEEE Symp. Security and Privacy (S&P)*, 2023. Preprint: IACR ePrint 2022/959. [Online]. Available: https://eprint.iacr.org/2022/959 (accessed Dec. 27, 2026).

[3] Mozilla, "Update on Firefox Send and Firefox Notes," *The Mozilla Blog*, 17 Sep. 2020. [Online]. Available: https://blog.mozilla.org/en/mozilla/update-on-firefox-send-and-firefox-notes/ (accessed Dec. 27, 2026).

[4] Sophos Naked Security, "Mozilla turns off Firefox Send following malware abuse reports," Jul. 2020. [Online]. Available: https://www.sophos.com/en-us/blog/mozilla-turns-off-firefox-send-following-malware-abuse-reports (accessed Dec. 27, 2026).

[5] Google, "Client-side encryption FAQ," *Google Workspace Admin Help*. [Online]. Available: https://support.google.com/a/answer/14328489 (accessed Dec. 27, 2026).

[6] Dropbox, "Encrypted team folders: an overview," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/security/encrypted-team-folders (accessed Dec. 27, 2026).

[7] MEGA, "How does MEGA's zero-knowledge encryption work?," *MEGA Help Centre*. [Online]. Available: https://help.mega.io/security/data-protection/zero-knowledge-encryption (accessed Dec. 27, 2026).

[8] Tresorit, "Cloud storage security." [Online]. Available: https://tresorit.com/security (accessed Dec. 27, 2026).

[9] Proton, "The Proton Drive security model," *Proton Blog*. [Online]. Available: https://proton.me/blog/protondrive-security (accessed Dec. 27, 2026).

[10] D. M'Raihi, S. Machani, M. Pei, and J. Rydell, "TOTP: Time-Based One-Time Password Algorithm," RFC 6238, IETF, May 2011.

[11] P. A. Grassi *et al.*, "Digital Identity Guidelines: Authentication and Lifecycle Management," NIST SP 800-63B, National Institute of Standards and Technology, 2017 (updated 2020).

[12] M. Dworkin, "Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM) and GMAC," NIST SP 800-38D, National Institute of Standards and Technology, Nov. 2007.

[13] H. Krawczyk and P. Eronen, "HMAC-based Extract-and-Expand Key Derivation Function (HKDF)," RFC 5869, IETF, May 2010.

[14] K. Moriarty, B. Kaliski, and A. Rusch, "PKCS #5: Password-Based Cryptography Specification Version 2.1," RFC 8018, IETF, Jan. 2017.

[15] K. Moriarty, B. Kaliski, J. Jonsson, and A. Rusch, "PKCS #1: RSA Cryptography Specifications Version 2.2," RFC 8017, IETF, Nov. 2016.

[16] National Institute of Standards and Technology, "Digital Signature Standard (DSS)," FIPS 186-5, Feb. 2023.

[17] A. Biryukov, D. Dinu, D. Khovratovich, and S. Josefsson, "Argon2 Memory-Hard Function for Password Hashing and Proof-of-Work Applications," RFC 9106, IETF, Sep. 2021.

[18] A. Shamir, "How to share a secret," *Communications of the ACM*, vol. 22, no. 11, pp. 612–613, Nov. 1979.

[19] Microsoft, "The STRIDE Threat Model," Microsoft Threat Modeling Tool documentation. [Online]. Available: https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats (accessed Dec. 27, 2026).

[20] National Institute of Standards and Technology, "Guide for Conducting Risk Assessments," NIST SP 800-30 Rev. 1, Sep. 2012.

[21] ISO/IEC 27005:2022, *Information security, cybersecurity and privacy protection: Guidance on managing information security risks*, International Organization for Standardization, 2022.

[22] OWASP Foundation, "OWASP Top 10: 2021." [Online]. Available: https://owasp.org/Top10/ (accessed Dec. 27, 2026).

[23] OWASP Foundation, "Application Security Verification Standard 4.0," 2019. [Online]. Available: https://owasp.org/www-project-application-security-verification-standard/ (accessed Dec. 27, 2026).

[24] European Parliament and Council of the European Union, "Regulation (EU) 2016/679 (General Data Protection Regulation)," *Official Journal of the European Union*, L 119, May 2016.

[25] ISO/IEC 27001:2022, *Information security, cybersecurity and privacy protection: Information security management systems: Requirements*, International Organization for Standardization, 2022.

---


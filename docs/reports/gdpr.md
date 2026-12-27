# 10 Privacy and GDPR

This chapter assesses Amanah against the General Data Protection Regulation (GDPR), Regulation (EU) 2016/679 [12]. It inventories the personal data the system processes, maps the Article 5 principles and the data subject rights to concrete features, explains privacy by design and the security of processing, analyses breach obligations, describes crypto-shredding, summarises a data protection impact assessment, and provides the cookie notice and privacy policy texts. Amanah is a course project operated with synthetic data only (INV-15); the analysis is written as if an organisation operated it as a controller in the EU.

## 10.1 Personal data inventory

Table 10.1 lists every category of personal data, why it is processed, the lawful basis under Article 6(1) and the retention period (FR-PRV-04, FR-PRV-05). The lawful bases used are *contract* (Art. 6(1)(b): processing necessary to provide the service the user signed up for) and *legitimate interests* (Art. 6(1)(f): security of the service and its users, which Recital 49 recognises as a legitimate interest).

| Data | Where stored | Purpose | Lawful basis | Retention |
| --- | --- | --- | --- | --- |
| Email address | `users.email` | Account identifier, sign-in, finding a recipient to share with | Contract | Until account deletion; pending accounts 24 h |
| Display name | `users.name` | Shown to people the user shares with | Contract | Until account deletion |
| Password-derived data | `users.auth_hash` (Argon2id of a derived key), `kdf_salt` | Authentication; the password itself is never received (INV-07); the derived key is password-equivalent for sign-in step 1 and is stored only as a hash (D-23) | Contract | Until deletion or password change |
| Public keys and encrypted private keys | `users.public_*`, `users.*_by_kek`, `*_by_recovery` | End-to-end encryption; private keys unreadable by the operator (INV-01) | Contract | Until account deletion (crypto-shredded) |
| TOTP secret, backup codes | `users.totp_secret_enc` (Fernet), `backup_codes.code_hmac` | Mandatory second factor (INV-08) | Contract; legitimate interest (security) | Until deletion or reset |
| IP address | `sessions.ip`, `audit_log.ip`; Quick Share creator IP stored only as a hash | Session list, rate limiting, abuse and incident investigation | Legitimate interest (security) | Sessions: until expiry (12 h max) and cleanup; audit: see D-21 below |
| User agent summary | `sessions.user_agent`, `audit_log.user_agent` | Lets users recognise their sessions and sign-ins (FR-SEC-02/05) | Legitimate interest (security) | As IP address |
| Device identifier | `amanah_device` cookie; `known_devices.device_hash` | New-device sign-in alerts (FR-AUTH-11) | Legitimate interest (security) | Cookie 1 year; row until account deletion |
| Audit events | `audit_log` | Accountability, tamper-evident security record (INV-09) | Legitimate interest (security, accountability) | Specified 1 year (FR-PRV-05); see D-21 |
| File contents and names | `data/blobs/` and `file_versions.meta_ct` (AES-256-GCM ciphertext) | Storage and sharing, the core service | Contract | Until deleted; trash 30 days; then crypto-shredded |
| File metadata | `files`, `file_versions` (size, timestamps, classification, hashes) | Listing, quotas, integrity verification | Contract | As the file |
| Sharing relationships | `file_keys`, `share_links`, `restricted_shares` | Delivering access to recipients | Contract | Until revoked, expired or deleted; expired links purged after 7 days |
| Approval request reasons | `access_requests.reason` (≤ 500 characters, plaintext) | Lets approvers decide on Restricted access (FR-APR-03) | Contract | As the file |
| Security alerts, settings | `alerts`, `users.settings` | Security Center, user preferences | Contract | Until account deletion |

*Table 10.1: Personal data inventory with lawful basis and retention.*

Encrypted file contents are treated as personal data because their owners and recipients can decrypt them, even though the operator cannot. The operator never processes the plaintext; for the operator, the ciphertext is effectively pseudonymised data in the sense of Art. 4(5), since the additional information needed to read it (the keys) is held separately by the users.

**Deviation: audit retention (D-21).** FR-PRV-05 specifies one-year retention for audit entries, but entries are not pruned automatically: chain verification needs contiguous sequence numbers, so deleting old entries would look exactly like tampering (INV-09). Retention is an operational procedure instead (export the log with its head hash, then start a new chain anchored to it; policy P8). Audit entries contain no names, emails, file names or secrets (FR-AUD-06); the personal data in them are user identifiers and IP addresses.

## 10.2 Principles (Article 5)

| Principle | How Amanah implements it |
| --- | --- |
| Lawfulness, fairness and transparency (5(1)(a)) | Privacy policy on `/privacy` (section 10.9) and a data inventory page under Privacy & Data that lists every stored field, its purpose and retention (FR-PRV-04). Cookie notice states that only necessary cookies are used (FR-PRV-03). |
| Purpose limitation (5(1)(b)) | Data is used only for the service and its security. No analytics, advertising or profiling. Admins see metadata only and cannot obtain content (INV-10, FR-ADM-05). |
| Data minimisation (5(1)(c)) | Registration asks only for name, email and password. No tracking scripts or third-party requests (CSP `connect-src 'self'`). Quick Share stores only a hash of the creator's IP. EXIF/GPS and PDF document information are stripped before encryption by default (FR-FILE-04). |
| Accuracy (5(1)(d)) | Users can edit their profile in Settings (Art. 16). |
| Storage limitation (5(1)(e)) | Cleanup job every 10 minutes: pending accounts after 24 h, trash after 30 days, expired links after 7 days, expired sessions and challenges (FR-PRV-05, `backend/app/services/cleanup.py`). Audit retention by export and anchored chain (D-21). Share links expire by default (maximum 30 days, FR-LNK-01). |
| Integrity and confidentiality (5(1)(f)) | Client-side AES-256-GCM (INV-01/02), signatures (INV-06), mandatory 2FA (INV-08), strict security headers (NFR-SEC-02), access control in one service (INV-05). |
| Accountability (5(2)) | Hash-chained audit log (INV-09), security policies (Appendix A), risk register (Chapter 8), this assessment, and the requirement-to-test traceability table (Chapter 11). |

*Table 10.2: Article 5 principles mapped to features.*

## 10.3 Data subject rights

| Right | Article | Feature | Notes |
| --- | --- | --- | --- |
| Access | 15 | Privacy & Data → *Export my data* (FR-PRV-01); Activity page with CSV export (FR-AUD-05); Security Center session and sign-in lists | The export includes profile, activity, file list, shares and links as JSON plus the decrypted files, assembled into a ZIP in the browser |
| Rectification | 16 | Settings → profile (name) | Email changes would require re-verification and are out of scope |
| Erasure | 17 | Privacy & Data → *Delete my account*, confirmed with password and TOTP; implemented by crypto-shredding (FR-PRV-02) | Section 10.7; verified by `tests/test_privacy.py::test_crypto_shred` |
| Restriction | 18 | Operational: an admin can lock an account (FR-ADM-02), which suspends all processing other than storage | Requests are handled by the operator under the policy in Appendix A |
| Portability | 20 | *Export my data* produces machine-readable JSON and the original files | Files are decrypted locally, so the export contains usable plaintext for the user only |
| Objection | 21 | Consent settings (FR-PRV-03); objection to security logging is assessed case by case | Security logging rests on legitimate interests; the operator can show compelling grounds (Recital 49) but must weigh each objection |

*Table 10.3: Data subject rights and their implementation.*

Because the operator cannot decrypt files, a right-of-access request answered by the operator alone would yield only metadata and ciphertext. The self-service export solves this: the user's own browser decrypts the files with keys only the user holds. The export is audited as `data_exported` (`tests/test_privacy.py::test_export`).

## 10.4 Privacy by design and by default (Article 25)

Article 25 requires appropriate technical measures at design time and the most privacy-protective settings by default. Amanah's defaults are:

- **Zero-knowledge architecture.** Encryption happens in the browser; the server receives no plaintext, file name, file key, private key, password or link secret (INV-01, D-01). This is the strongest form of data protection by design: the operator is technically unable to misuse content.
- **Metadata stripping on by default.** JPEG and PNG images are re-encoded through a canvas to drop EXIF and GPS data, and the PDF Info dictionary (author, title, producer) is blanked before encryption (FR-FILE-04). Users may switch this off per upload. This feature is partial: PDF Info removal is covered by an automated test, image re-encoding was checked by hand in the browser, and XMP metadata embedded in PDFs is retained.
- **Links expire by default.** Every share link requires an expiry of at most 30 days; Quick Share links expire within 7 days and allow at most 10 downloads (FR-LNK-01/06).
- **Re-sharing off by default.** Recipients cannot pass a file on unless the owner explicitly allows it per share (FR-SHR-05).
- **Least privilege for administrators.** Admins hold no keys and see only metadata (INV-10).
- **Only strictly necessary cookies.** Session, challenge, CSRF and device cookies only; no analytics or advertising cookies (FR-PRV-03).
- **Restricted classification.** The most sensitive files require two of three approvers before anyone else gains access (FR-APR-01).

## 10.5 Security of processing (Article 32)

Article 32(1) names four example measures. Table 10.4 maps each to Amanah.

| Art. 32 measure | Implementation |
| --- | --- |
| (a) Pseudonymisation and encryption | AES-256-GCM client-side encryption of content and names; RSA-OAEP key wrapping; private keys encrypted under password- and recovery-derived keys; TOTP secrets encrypted with Fernet; IPs of anonymous uploaders hashed; audit log references users by identifier only |
| (b) Confidentiality, integrity, availability and resilience | Mandatory 2FA, lockout and rate limits (FR-AUTH-05/06); signatures verified in the browser (INV-06); tamper-evident audit log (INV-09); size limits and quotas against resource exhaustion; ciphertext can be backed up anywhere without risk to confidentiality |
| (c) Ability to restore availability | The entire state lives in `data/` (database and blobs) and can be copied and restored on another machine (NFR-PORT-01); backup procedure in the policies (Appendix A) |
| (d) Regular testing and evaluation | Automated test suites mapped to requirements (108 backend, 85 frontend, 8 end-to-end), simulated attacks with 12 of 12 blocked or detected (FR-LAB-01), static analysis and dependency audits, three internal reviews (Chapters 9 and 11) |

*Table 10.4: Article 32 measures.*

## 10.6 Personal data breaches (Articles 33 and 34)

**Effect of a database breach.** Suppose an attacker obtains a full copy of `data/amanah.db` and `data/blobs/`. The attacker gains:

- **Ciphertext only for files and file names**, encrypted under keys the server never had (INV-01). Wrapped file keys are encrypted to users' RSA keys, whose private halves are themselves encrypted under keys derived from passwords or recovery keys that the server never stores.
- **Argon2id hashes** of client-derived auth keys, not of passwords (INV-07). Offline guessing must pay at least PBKDF2 with 600 000 iterations per guess (Chapter 6, section 6.8).
- **Plaintext account data:** names, email addresses, IP addresses, user agents, timestamps, approval reasons and the sharing graph. This data is not end-to-end encrypted and is exposed.

**Notification to the supervisory authority (Art. 33).** A breach must be notified within 72 hours of awareness unless it is "unlikely to result in a risk to the rights and freedoms of natural persons". File contents would not trigger this obligation because they are unintelligible to the attacker. However, the exposure of names, emails and IP addresses could enable phishing and must be assessed; in most realistic cases the operator should notify. The breach procedure in the incident response policy (Appendix A, policy 7) sets out the steps: detect (canary alerts, chain verification failures, integrity alerts, lockout spikes), contain, assess, notify within 72 hours, eradicate, recover, and record lessons learned.

**Communication to data subjects (Art. 34).** Communication to individuals is required for high-risk breaches, but Art. 34(3)(a) exempts cases where the controller has applied measures "that render the personal data unintelligible to any person who is not authorised to access it, such as encryption". This exemption covers file contents and names. It does not cover account data, so a breach of the database would still call for informing users about the exposure of their email addresses and the associated phishing risk.

## 10.7 Crypto-shredding

Erasure under Article 17 is difficult for any system with backups: deleting a database row does not remove copies in backup archives, replicas or free disk pages. Amanah uses **crypto-shredding**: rather than finding and erasing every copy of the encrypted data, it destroys the keys without which that data is unreadable (FR-PRV-02, SDS 8).

Crypto-shredding is a *mechanism that supports* the right to erasure; it is not proof of GDPR compliance. It only covers data that was encrypted. For that reason the same deletion also removes the account row, file metadata, shares, links, sessions, backup codes, devices and alerts. Audit entries are kept without personal data (the `account_deleted` entry holds only the user identifier) under the stated retention procedure (D-21). Real compliance would also need a backup rotation schedule, a procedure to re-apply deletions after a restore, and documented legal retention duties; these are organisational measures outside the software.

```mermaid
flowchart TD
    A["User confirms deletion with password and TOTP"] --> B["Server verifies auth key and code (FR-PRV-02)"]
    B --> C["One database transaction"]
    C --> D["Delete wrapped file keys addressed to the user"]
    C --> E["Delete user's encrypted private keys (KEK and recovery copies)"]
    C --> F["For files the user owns: delete every wrapped key, versions, links, approver shares"]
    C --> G["Delete sessions, backup codes, challenges, devices, alerts"]
    C --> H["Delete user row; audit account_deleted with id only"]
    H --> I["Commit; secure_delete zeroes freed pages"]
    I --> J["Delete ciphertext blobs from disk"]
    J --> K{"Copy of ciphertext survives in a backup?"}
    K -->|"Yes"| L["Unreadable: no wrapped key remains on the live system and the operator never held the keys"]
    K -->|"No"| M["Data gone"]
```

*Figure 10.1: Crypto-shredding on account deletion.*

The implementation in `backend/app/services/shred.py` performs all deletions in a single transaction, then removes the blobs. The audit entry `account_deleted` records only the user identifier, never the email or name. `PRAGMA secure_delete=ON` (`backend/app/db.py`) overwrites freed database pages so that deleted wrapped keys do not linger in the file; a security review found this gap and `tests/test_review_fixes.py::test_shredded_keys_leave_no_residue_in_db_file` now scans the raw database file for the deleted values. `tests/test_privacy.py::test_crypto_shred` verifies that no row except the audit entry references the user and that the blobs are gone (AC-09).

**Why it reaches encrypted copies in backups.** A backup taken before the deletion contains the user's ciphertext and the wrapped copies of its keys. Those wrapped keys are encrypted to RSA private keys that are themselves encrypted under keys derived from the user's password or recovery key, neither of which the operator has ever possessed (INV-01). The operator, or anyone who steals the backup, therefore cannot decrypt the backed-up files: the backup holds only data that is unintelligible to every party other than the key holders. In contrast to a conventional system, the operator does not need to locate and rewrite old backup archives to make the file contents inaccessible to itself. Two residual points remain and are handled by policy: plaintext account data (name, email, IP addresses) persists in backups until they rotate out under the backup retention schedule, and after restoring a backup the operator must re-apply deletions recorded in the audit log since the backup was taken.

## 10.8 Data protection impact assessment summary (Article 35)

Article 35 requires a DPIA where processing is likely to result in a high risk. File storage that may contain special-category data, combined with sharing, warrants one. Table 10.5 summarises it.

| Processing | Risks to individuals | Measures | Residual risk |
| --- | --- | --- | --- |
| Storing user files | Disclosure of sensitive content through breach, insider access or legal compulsion of the operator | Client-side encryption, operator holds no keys (INV-01, INV-10), signatures (INV-06) | Low |
| Sharing with people and by link | Disclosure to unintended recipients; leaked links; recipients retaining copies | Fingerprint verification (FR-SHR-03), expiry, download limits, passwords, revoke, key rotation (FR-SHR-04/07, FR-LNK-01/04) | Medium (copies already downloaded cannot be recalled) |
| Account and authentication data | Account takeover; credential stuffing; email enumeration | Mandatory TOTP, lockout, rate limits, generic errors (INV-08, INV-12, FR-AUTH-06); sign-up enumeration accepted (D-09) | Low to medium |
| Security logging (IP, user agent, events) | Excessive monitoring; long retention | Minimal fields, no names or secrets in details (FR-AUD-06), users see their own log (FR-AUD-05), retention by export (D-21) | Low |
| Image and document uploads | Hidden location or author metadata revealing identity | EXIF/GPS and PDF Info stripped by default (FR-FILE-04) | Low (PDF XMP retained) |
| Restricted file approvals | Approval reasons revealing sensitive context; single insider abuse | Reasons limited to 500 characters and shown only to the parties; 2-of-3 Shamir approvals (FR-APR-01/03) | Low |
| Account deletion | Incomplete erasure, especially in backups | Crypto-shredding, secure delete, audit without personal data (FR-PRV-02) | Low |

*Table 10.5: DPIA summary.*

With the listed measures the team judges that the processing does not present a high residual risk, so prior consultation with the supervisory authority under Article 36 would not be required. This is a course-level assessment, not a legal opinion.

## 10.9 Cookie notice and privacy policy

The following texts are provided for the cookie banner and the `/privacy` page of the application.

### 10.9.1 Cookie notice

> **Cookies on Amanah.** Amanah uses only cookies that are strictly necessary for the service to work: a session cookie that keeps you signed in, a short-lived cookie for the sign-in steps, a security token that protects your requests from cross-site attacks, and a device cookie that lets us warn you about sign-ins from new devices. We do not use analytics, advertising or tracking cookies, and we do not load content from other websites. Because these cookies are essential, they do not require consent; you can read more in our privacy policy.

### 10.9.2 Privacy policy

> **Privacy policy**
>
> **Who we are.** Amanah is a secure file sharing service operated by Hasan Anser and Muhammad Abdullah Masood as part of the CS-484 Information Security course at the National University of Sciences and Technology (NUST), School of Electrical Engineering and Computer Science (SEECS). Contact: the course team via Dr. Muhammad Ashraf. This instance uses synthetic test data only.
>
> **What we cannot see.** Your files and file names are encrypted in your browser before they are uploaded. We never receive your password, your encryption keys, your recovery key or the secret part of a share link. To sign you in we receive a login key derived from your password, which we store only as a one-way hash and which cannot decrypt your files. We cannot read your files, and neither can our administrators.
>
> **What we store and why.**
> - *Account details* (name and email address) to run your account and let others share files with you. Lawful basis: contract.
> - *Security data* derived from your password and authenticator app, never the password itself, to sign you in safely. Lawful basis: contract.
> - *Encrypted files and file information* (size, dates, classification) to store and share your files. Lawful basis: contract.
> - *Security records* (IP address, browser type, device identifier and a log of security events) to protect your account, detect abuse and investigate incidents. Lawful basis: legitimate interests in keeping the service secure.
>
> **How long we keep it.** Unfinished registrations: 24 hours. Files in Trash: 30 days. Expired share links: 7 days after expiry. Sessions: at most 12 hours. Account data and files: until you delete them or your account. Security log: one year; the log is archived and restarted rather than deleted entry by entry, so that it remains tamper-evident.
>
> **Who we share it with.** Nobody. We use no third-party analytics, advertising or content delivery networks. People you share a file with see your name and the file you shared.
>
> **Your rights.** You can download all your data, including your decrypted files, from *Privacy & Data → Export my data*. You can correct your name in *Settings*. You can delete your account in *Privacy & Data → Delete my account*: we delete your account details and destroy every stored key that could unlock your files, so any encrypted copies, including those in backups, can no longer be decrypted. Security log entries are kept without your name or email. You may also ask us to restrict or object to processing, and you have the right to lodge a complaint with a data protection supervisory authority.
>
> **Security.** Encryption in your browser, mandatory two-factor authentication, account lockout after repeated failures, a tamper-evident security log and regular security testing protect your data.
>
> **Cookies.** We use only strictly necessary cookies, described in the cookie notice.
>
> **Changes.** We will announce changes to this policy in the application. Last updated: Fall 2026.

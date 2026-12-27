# Appendix: Information Security Policies (ISMS)

The following nine policies are written as if Amanah were operated by an organisation that provides the service to its staff and partners. They form the policy layer of an information security management system (ISMS) aligned with ISO/IEC 27001:2022 [13]. Each policy states its purpose, scope and rules, shows how the rules are enforced by the system itself (with requirement, invariant and decision IDs), and lists the Annex A controls it supports. Terms used throughout: **System owner** (the team operating Amanah: Hasan Anser and Muhammad Abdullah Masood), **administrator** (a user with the admin role), **user** (an account holder) and **visitor** (a person without an account opening a share link).

| # | Policy | Main Annex A controls |
| --- | --- | --- |
| P1 | Information security policy | A.5.1, A.5.2, A.5.36 |
| P2 | Access control policy | A.5.15, A.5.18, A.8.2, A.8.3 |
| P3 | Authentication and password policy | A.5.16, A.5.17, A.8.5 |
| P4 | Cryptography and key management policy | A.8.24 |
| P5 | Information classification and handling | A.5.12, A.5.13, A.5.14 |
| P6 | Logging and monitoring policy | A.8.15, A.8.16, A.8.17 |
| P7 | Incident response procedure | A.5.24–A.5.28, A.6.8 |
| P8 | Data retention and disposal policy | A.8.10, A.5.33, A.5.34 |
| P9 | Secure development policy | A.8.25–A.8.29, A.8.8 |

*Table A.1: Policy set and supported ISO/IEC 27001:2022 Annex A controls*

---

## P1. Information security policy

**Purpose.** To state the organisation's commitment to protecting the confidentiality, integrity and availability of information entrusted to Amanah, and to set the principles every other policy follows.

**Scope.** All information processed by Amanah, all components (browser application, server, database, blob storage, CLI) and all people who operate, administer or use it.

**Policy rules.**
1. Files and file names entrusted to the service shall remain confidential even from the operator: the server shall never receive plaintext files, names, file keys, private keys, passwords, key-encryption keys, recovery keys or link keys.
2. The integrity of every file shall be verifiable by its recipient independently of the server.
3. Every permission decision shall be made by the server, through one decision point, and shall fail closed.
4. Administrators shall manage accounts and monitor security without access to file keys or content.
5. Security-relevant actions shall be recorded in a tamper-evident audit log.
6. Only synthetic data shall be used in development, testing and demonstration.
7. All policies shall be reviewed at least annually, after every significant incident and after every new design decision; exceptions require a documented decision record approved by the System owner.

**Enforcement in Amanah.** Rule 1: INV-01, INV-02, D-01. Rule 2: INV-06, FR-FILE-02/07. Rule 3: INV-05, INV-11, `backend/app/services/access.py` (SDS 7). Rule 4: INV-10. Rule 5: INV-09, `backend/app/services/audit.py`. Rule 6: INV-15 (all demo accounts use `@amanah.test`). Rule 7: decision records D-01 to D-23 in SDS 15 and `docs/decisions/`.

**ISO/IEC 27001:2022 Annex A.** A.5.1 Policies for information security; A.5.2 Information security roles and responsibilities; A.5.36 Compliance with policies, rules and standards for information security.

---

## P2. Access control policy

**Purpose.** To ensure that users obtain access only to the files they own or have been explicitly granted, following least privilege and need-to-know.

**Scope.** All file operations (read metadata, download, upload version, share, link, revoke, rename, move, classify, delete, rotate, request access, approve) and all administrative functions.

**Policy rules.**
1. Access shall be granted only on an explicit basis: ownership, a valid share, a valid share link with proof of its secret, or an approved access request. No other basis exists.
2. The acting user's identity shall be taken from the authenticated session only, never from request data.
3. Shares shall default to the least privilege needed (Viewer); the Editor role and re-sharing shall be enabled only deliberately by the owner. Shares and links may carry expiry dates and download limits.
4. Owners shall review and revoke access that is no longer needed. On revocation from Confidential or Restricted files the owner should rotate the file key.
5. Restricted files shall be accessible to non-owners only after two of three designated approvers agree; the resulting grant shall be single-use and expire after 24 hours. Restricted files shall have no direct shares or links.
6. The administrator role shall confer no rights over file content (segregation of duties). Administrators cannot demote or delete themselves; the first administrator is created only through the CLI.
7. A denied request shall be indistinguishable from a request for a non-existent resource.

**Enforcement in Amanah.** Rules 1 and 7: `services/access.py` returns a grant naming its basis or raises 404 (SDS 7, INV-03, INV-05, D-12), verified by `test_access_matrix` and `test_unknown_file_and_anonymous_denied`. Rule 2: INV-04 (`backend/app/deps.py`). Rule 3: FR-SHR-01/04/05, `test_reshare_only_when_allowed`, `test_share_download_limit_and_expiry`. Rule 4: FR-SHR-06/07, `test_revoke_and_role_change`, `test_rotation_replaces_keys_atomically`. Rule 5: FR-APR-01..06, D-16, `test_two_of_three_approval_flow`. Rule 6: INV-10, FR-ADM-06, D-18, `test_admin_gets_404_on_every_content_endpoint`.

**ISO/IEC 27001:2022 Annex A.** A.5.3 Segregation of duties; A.5.15 Access control; A.5.18 Access rights; A.8.2 Privileged access rights; A.8.3 Information access restriction.

---

## P3. Authentication and password policy

**Purpose.** To ensure that only the legitimate holder of an account can use it, and that authentication secrets are protected in use and at rest.

**Scope.** Registration, sign-in, session handling, password change, account recovery and second-factor management for all users and administrators.

**Policy rules.**
1. Passwords shall be at least 12 characters and reach a zxcvbn strength score of at least 3. Passwords shall never be transmitted to or stored by the server. The derived login key that is transmitted is password-equivalent for sign-in step 1 (D-23); it shall be stored only as an Argon2id hash and sent only over HTTPS in any real deployment.
2. Two-factor authentication with TOTP is mandatory for every account, including administrators. No account shall become active, and no session shall be created, without a verified TOTP or single-use backup code. Two-factor authentication cannot be disabled.
3. After five consecutive failed password or code attempts, the account shall be locked for 15 minutes. Requests shall also be rate-limited per IP address and per e-mail address. These measures slow guessing; because lockout can be abused to lock a user out temporarily, the lock is short and mandatory TOTP remains the main barrier.
4. Sign-in failures shall return a generic message that does not reveal whether the e-mail is registered.
5. Sessions shall expire after 15 minutes of inactivity and 12 hours absolute, shall be revocable individually or all at once, and shall be renewed after sign-in, password change and recovery.
6. Changing the password or resetting the authenticator shall require the current password and a valid code. Recovery shall require the recovery key and a valid code, and shall end all other sessions.
7. Users shall store their recovery key and backup codes offline and shall report any unrecognised sign-in using "This wasn't me".

**Enforcement in Amanah.** Rule 1: FR-AUTH-01, INV-07, D-02 (PBKDF2 in the browser, Argon2id on the server; `frontend/src/crypto/kdf.ts`, `backend/app/services/passwords.py`). Rule 2: INV-08, FR-AUTH-03/05, D-18, `test_register_requires_totp_then_activates`, Playwright sign-up test. Rule 3: FR-AUTH-06, SDS 6.6, `test_lockout_after_five_failures`, `test_locked_account_gets_no_more_code_guesses`. Rule 4: FR-AUTH-07, INV-12, `test_generic_errors_and_fake_salt`. Rule 5: FR-AUTH-08/09, D-06, `test_idle_and_absolute_expiry`, `test_password_change_rotates_session`. Rule 6: FR-SEC-03/04, FR-AUTH-10, `test_recovery_resets_password_and_ends_sessions`. Rule 7: FR-AUTH-11, FR-SEC-05, `test_not_me_forces_password_change_and_score`.

**ISO/IEC 27001:2022 Annex A.** A.5.16 Identity management; A.5.17 Authentication information; A.8.5 Secure authentication.

---

## P4. Cryptography and key management policy

**Purpose.** To define the approved cryptographic algorithms and the life cycle of every key, so that encryption actually delivers the confidentiality and integrity it promises.

**Scope.** All cryptographic operations in the browser and on the server, and all keys and secrets: file keys, user key pairs, vault keys, KEKs, recovery keys, link secrets, Shamir shares, session tokens and server secrets.

**Policy rules.**
1. Only the following algorithms and parameters are approved (SDS 5): AES-256-GCM with a fresh 96-bit random IV and purpose-bound associated data; RSA-OAEP-3072 with SHA-256 for key wrapping; ECDSA P-256 with SHA-256 for signatures; PBKDF2-HMAC-SHA256 with 600,000 iterations; HKDF-SHA256 with the fixed `amanah/v1/` labels; Argon2id; HMAC-SHA256; Fernet for TOTP secrets at rest; Shamir's Secret Sharing over GF(2^8), threshold 2 of 3. Variants require a decision record.
2. Browser cryptography shall use the Web Crypto API; server cryptography shall use `cryptography`, `argon2-cffi`, `pyotp` and the Python standard library. Home-made primitives are prohibited, with the tested Shamir implementation as the sole exception.
3. **Generation:** all keys shall be generated from a cryptographically secure random source in the component that uses them; file keys and user keys are generated in the browser.
4. **Storage:** private keys and the vault key shall be stored only encrypted under the KEK and under the recovery KEK. Unlocked keys shall be held in memory only, as non-extractable objects where possible, and never in browser storage, caches or logs.
5. **Distribution:** file keys shall be distributed only wrapped for a recipient's public key, under a link key, or as wrapped Shamir shares. Recipients' public keys shall be checked against a fingerprint before the first share and pinned thereafter.
6. **Rotation:** file keys shall be rotated (all versions re-encrypted under a new key, links revoked) when a recipient is removed from a Confidential or Restricted file, and when a shared file is made Restricted. A password change re-encrypts private keys only. Recovery keys and backup codes can be regenerated at any time, invalidating the old ones.
7. **Destruction:** keys shall be destroyed by deleting every wrapped copy (crypto-shredding) with secure deletion of database pages.
8. Server secrets shall be at least 32 random bytes, distinct from each other, supplied through the environment only, and never committed to the repository.

**Enforcement in Amanah.** Rules 1–2: NFR-SEC-01, D-02, D-03, `frontend/src/crypto/*`, shared known-answer vectors with the Python twin (T-FMT, `test_formats.py`, Vitest `vectors.test.ts`). Rule 3: INV-02, D-13. Rule 4: FR-KEY-03/06, Vitest "INV-01: unlocked private keys are non-extractable". Rule 5: FR-SHR-02/03, FR-LNK-02, FR-APR-01, D-14. Rule 6: FR-SHR-07, FR-KEY-04/07, D-04, D-20, `test_rotation_replaces_keys_atomically`. Rule 7: FR-PRV-02, `test_shredded_keys_leave_no_residue_in_db_file`. Rule 8: NFR-SEC-04, `test_refuses_short_secret`, `test_refuses_bad_totp_key_and_equal_keys`.

**ISO/IEC 27001:2022 Annex A.** A.8.24 Use of cryptography.

---

## P5. Information classification and handling

**Purpose.** To ensure that each file receives protection proportionate to its sensitivity, and that its classification is visible to everyone who handles it.

**Scope.** Every file stored in Amanah and every user who uploads, shares or receives files.

**Policy rules.**
1. Every file shall carry one of four labels, chosen by its owner; Internal is the default. The label is displayed in file lists, the details drawer and the share dialog.
2. Owners shall classify files according to the table below, and reclassify when sensitivity changes.

| Level | Meaning | Permitted handling in Amanah |
| --- | --- | --- |
| Public | Approved for release to anyone | Shares and share links allowed; links still require an expiry |
| Internal | For staff and partners; default | Shares and links allowed, with expiry and optional limits and password |
| Confidential | Harm if disclosed to unauthorised parties | Shares and links allowed; links should use a password and short expiry; key rotation offered on every revocation |
| Restricted | Serious harm if disclosed; dual control required | No direct shares and no links, even by the owner; access only through a 2-of-3 approval, single-use and valid for 24 hours; making a shared file Restricted forces key rotation |

*Table A.2: Classification levels and permitted handling*

3. All levels are encrypted identically end to end; classification governs *who may obtain the key and how*, not whether encryption applies.
4. Users shall not transfer Confidential or Restricted content outside Amanah by other channels, and shall send link URLs and link passwords through separate channels.
5. Image and PDF metadata shall be stripped before upload unless the owner deliberately disables it.
6. Only file types on the allowlist (documents, images, audio/video and ZIP archives whose first bytes match their extension) may be uploaded; executables, scripts and macro-enabled Office files are refused even when renamed. This is file-type hygiene, not malware protection; recipients shall keep endpoint protection active.

**Enforcement in Amanah.** Rules 1–2: FR-FILE-05, `classification_changed` audit event. Restricted handling: FR-APR-01..06, D-16, `test_restricted_needs_three_approvers_and_blocks_links`, `test_restricting_shared_file_requires_rotation`. Confidential rotation: FR-SHR-07. Rule 3: INV-02. Rule 4: FR-LNK-02 (secret in URL fragment, password separate). Rule 5: FR-FILE-04. Rule 6: FR-FILE-03/08, D-22, `files-lab.test.ts`.

**ISO/IEC 27001:2022 Annex A.** A.5.12 Classification of information; A.5.13 Labelling of information; A.5.14 Information transfer.

---

## P6. Logging and monitoring policy

**Purpose.** To ensure that security-relevant events are recorded completely, cannot be altered unnoticed, contain no secrets, and are actively monitored.

**Scope.** The system audit log, user activity views, administrator dashboard, alerts and the CLI verification tool.

**Policy rules.**
1. The events listed in SDS 9 and FR-AUD-01 shall be recorded, including sign-ins and failures, lockouts, second-factor changes, uploads, downloads, integrity failures, shares, links, approvals, classification changes, deletions, administrator actions and canary triggers.
2. Each entry shall record UTC time, actor, IP address, user-agent summary, event, target and a small details object. Entries shall never contain passwords, keys, tokens, codes, plaintext names or long free text.
3. Entries shall be append-only and chained with HMAC-SHA256 under a key held outside the database. Sequence numbers shall be contiguous.
4. Administrators shall verify the chain at least weekly and before every audit export, and record the head hash.
5. Administrators shall review the dashboard daily: failed sign-ins (24 h), locked accounts, integrity failures and canary alerts. Users shall review their own activity and new sign-in alerts.
6. Server time shall be synchronised with a reliable time source so that entries can be correlated.
7. Log retention follows P8.

**Enforcement in Amanah.** Rules 1–3: FR-AUD-01..06, INV-09, D-11, D-19; `services/audit.py` refuses unknown events and redacts secret field names; `test_details_never_hold_secrets`, `test_full_flow_audit_has_no_secrets`, `test_chain_appends_and_verifies`. Rule 4: FR-AUD-04, `amanah verify-audit`, `test_verify_detects_edit`, Attack Lab "Audit tampering". Rule 5: FR-ADM-01, FR-ADM-04, FR-AUTH-11, FR-AUD-05 (user activity and CSV export), `test_admin_dashboard_and_audit`, `test_canary_alerts_on_access`.

**ISO/IEC 27001:2022 Annex A.** A.8.15 Logging; A.8.16 Monitoring activities; A.8.17 Clock synchronization.

---

## P7. Incident response procedure

**Purpose.** To detect, contain and recover from information security incidents quickly and consistently, preserve evidence, and meet legal notification duties.

**Scope.** Any event that may affect the confidentiality, integrity or availability of Amanah or the personal data it processes.

**Triggers.** The following shall be treated as security events and assessed immediately:
- a **canary alert** (any access to a decoy file, FR-ADM-04);
- an **integrity failure** reported by a browser (`integrity_failure`, INV-06, D-15);
- a **broken audit chain** reported by verification (FR-AUD-04);
- a **spike in failed sign-ins or lockouts** on the dashboard (FR-ADM-01, FR-AUTH-06);
- `bad_signature` or `csrf_rejected` events in unusual volume;
- a user's "This wasn't me" report (FR-SEC-05) or a fingerprint-change warning (D-14);
- suspected exposure of server secrets or of the database.

**Procedure.**
1. **Detect and assess.** The on-duty administrator confirms the event from the dashboard and audit log, classifies severity (low, medium, high) and opens an incident record. High severity: canary access, chain break, suspected secret or database exposure.
2. **Contain.** Lock affected accounts and force sign-out (FR-ADM-02); revoke affected share links and shares (FR-LNK-04, FR-SHR-06); enforce rate limits; if server secrets may be exposed, stop the service.
3. **Preserve evidence.** Before any change, copy the database, the audit log export with its head hash and relevant blobs to write-protected storage; record times and actions.
4. **Eradicate.** Remove the cause (patch, rotate `AMANAH_SECRET_KEY`, `AMANAH_AUDIT_KEY` or `AMANAH_TOTP_KEY`, start an anchored new audit chain per P8, rotate affected file keys, require affected users to reset their authenticator and password).
5. **Recover.** Restore service from verified backups if needed, verify the audit chain, monitor closely for recurrence.
6. **Lessons learned.** Within two weeks, hold a review, update the risk register, policies and decision records, and add a regression test or Attack Lab card where applicable.

**Notification (GDPR).** Where a personal data breach is likely to result in a risk to individuals, the System owner shall notify the competent supervisory authority **without undue delay and, where feasible, within 72 hours** of becoming aware of it (GDPR Art. 33), and shall inform affected users without undue delay when the risk is high (Art. 34). Because file contents are end-to-end encrypted and the keys are not held by the server, a breach limited to ciphertext is generally unlikely to result in a risk to individuals for the file contents; account data (names, e-mail addresses, IP addresses) must still be assessed. Every breach, notified or not, shall be documented (Art. 33(5)).

**Enforcement in Amanah.** Triggers are produced automatically by the system (FR-ADM-01, FR-ADM-04, FR-AUD-04, INV-06); containment uses existing administrator functions (FR-ADM-02) and owner functions (FR-LNK-04, FR-SHR-06/07); evidence integrity relies on INV-09. Verified by `test_canary_probe_by_outsider_is_recorded`, `test_integrity_report_after_last_download`, `test_verify_detects_deletion`, `test_user_management`.

**ISO/IEC 27001:2022 Annex A.** A.5.24 Information security incident management planning and preparation; A.5.25 Assessment and decision on information security events; A.5.26 Response to information security incidents; A.5.27 Learning from information security incidents; A.5.28 Collection of evidence; A.6.8 Information security event reporting.

---

## P8. Data retention and disposal policy

**Purpose.** To keep personal data and files no longer than necessary and to dispose of them so that they cannot be recovered.

**Scope.** User accounts, files and versions, wrapped keys, share links, sessions, approval grants, and the audit log.

**Policy rules.**
1. Retention periods: pending (unverified) accounts 24 hours; trash 30 days; expired links purged 7 days after expiry; expired sessions, login challenges and approval grants removed when expired; audit entries 1 year (see rule 4).
2. Disposal of files and accounts shall be by **crypto-shredding**: deleting every wrapped copy of the relevant keys and the encrypted private keys renders all ciphertext permanently undecryptable, after which the ciphertext blobs are deleted. Database pages shall be overwritten on deletion.
3. A user may delete their account at any time after confirming with password and a TOTP code. The deletion is audited without personal data (the audit entry keeps only the user id).
4. **Audit log retention (D-21).** Audit entries shall not be deleted individually, because the contiguity check would report any gap as tampering. Once a year the administrator shall (a) verify the chain, (b) export the full log together with its head hash to protected archival storage, and (c) start a new chain whose first entry records the previous head hash, so that the archived and current chains remain verifiable as one sequence. Archived exports older than one year shall then be destroyed unless needed for an open incident or legal claim.
5. Backups of `data/` contain only ciphertext, wrapped keys and protected metadata, and shall follow the same retention periods.

**Enforcement in Amanah.** Rule 1: FR-PRV-05, `backend/app/services/cleanup.py` runs every 10 minutes (SDS 2), `test_cleanup_purges_quick_and_trash`. Rule 2: FR-FILE-10, FR-PRV-02, `backend/app/services/shred.py`, `PRAGMA secure_delete=ON`, `test_trash_restore_permanent`, `test_crypto_shred`, `test_shredded_keys_leave_no_residue_in_db_file`, AC-09. Rule 3: FR-PRV-02, UC-13. Rule 4: D-21, INV-09, `amanah verify-audit`; this procedure is a documented deviation from the automated one-year deletion in FR-PRV-05 (accepted risk, Table 8.7).

**ISO/IEC 27001:2022 Annex A.** A.8.10 Information deletion; A.5.33 Protection of records; A.5.34 Privacy and protection of PII; A.8.13 Information backup.

---

## P9. Secure development policy

**Purpose.** To build security into Amanah throughout its life cycle and to prevent vulnerabilities from reaching production.

**Scope.** All source code, configuration, dependencies, tests and build artefacts of the backend and frontend.

**Policy rules.**
1. Security requirements (SRS invariants INV-01 to INV-15) shall be defined before implementation and traced to tests. Design changes shall be recorded as decision records.
2. Secure coding rules: ORM with bound parameters only, no raw SQL outside migrations; strict Pydantic validation rejecting unknown fields; untrusted text rendered as text only; strict CSP with no inline scripts and no external CDNs; all permission logic in the access service; fail closed.
3. Every change shall pass the full automated test suite, linting with security rules and strict type checking before it is merged. Backend line coverage shall remain at least 80 %.
4. Cryptographic code shall have known-answer tests shared between the browser implementation and its Python twin.
5. Dependencies shall be pinned in lock files and audited with `pip-audit` and `npm audit`; findings shall be fixed or documented as exceptions.
6. Security-relevant changes shall undergo an independent security review; findings shall be fixed with a regression test.
7. Development and test environments shall use synthetic data only; secrets shall never be committed; the application shall refuse to start with missing or weak secrets.

**Enforcement in Amanah.** Rule 1: SRS traceability, `@pytest.mark.covers(...)` markers and ID-prefixed Vitest names; decision records D-01 to D-23. Rule 2: INV-13, NFR-SEC-05, INV-14, NFR-SEC-02, ESLint rule `react/no-danger`, SDS 7, INV-11. Rule 3: NFR-MAINT-01/02; 108 backend tests with 91% line coverage, 85 frontend unit tests, ruff with bandit (`S`) rules and mypy strict clean, ESLint and TypeScript clean, Playwright end-to-end tests passing. Rule 4: T-FMT (`test_formats.py`, Vitest `vectors.test.ts`). Rule 5: NFR-SEC-06, `pip-audit` clean. Rule 6: three internal reviews (backend, frontend, cryptography) with 31 findings, all fixed and verified by regression tests such as `backend/tests/test_review_fixes.py`. Rule 7: INV-15, NFR-SEC-04, `test_refuses_missing_secret`.

**ISO/IEC 27001:2022 Annex A.** A.8.25 Secure development life cycle; A.8.26 Application security requirements; A.8.27 Secure system architecture and engineering principles; A.8.28 Secure coding; A.8.29 Security testing in development and acceptance; A.8.8 Management of technical vulnerabilities; A.8.33 Test information.

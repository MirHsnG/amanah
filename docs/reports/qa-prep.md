# Amanah: Q&A preparation sheet

CS-484 Information Security · Hasan Anser (422023), Muhammad Abdullah Masood (404593) · GitHub: https://github.com/MirHsnG/amanah

Short, honest answers. The reference after each answer is where to point if asked for detail (SDS = design document, D-nn = decision record, tests in `backend/tests` and `frontend/src`).

## Passwords and sign-in

**1. If the server never sees the password, how does login work?**
The browser stretches the password with PBKDF2 (600,000 rounds, per-user random salt) and HKDF splits the result into two independent keys. The *auth key* is sent to the server, which stores only an Argon2id hash of it; the *key-encryption key* never leaves the browser and unlocks the private keys. A TOTP code is always required as the second step. (SDS 5.1, 6.4)

**2. If you send a derived auth key instead of the password, can someone who captures it log in?**
They could pass step 1 only: the auth key is password-equivalent for sign-in step 1 (D-23). Step 2 still needs a TOTP code, the stored Argon2id hash is useless to a database thief, and a deployment would use HTTPS. OPAQUE or SRP would remove this weakness and are listed as future work.

**3. What salt is used, and why PBKDF2 followed by HKDF?**
Each user gets 16 random bytes at sign-up, stored on the server and returned before login (unknown emails get a stable fake salt so responses look the same). PBKDF2 is the slow step that makes guessing expensive; HKDF is a fast, standard way to derive several independent keys from that one secret, so knowing the auth key says nothing about the key-encryption key. (SDS 5.1, RFC 8018, RFC 5869)

**4. What happens if a user forgets their password? And their recovery key too?**
With the recovery key (shown once at sign-up) plus a TOTP code, the user sets a new password; only the private keys are re-encrypted, no file changes, and other sessions end. Without both the password and the recovery key the files are unrecoverable by design, because nobody else holds a key; the sign-up screen says so. (FR-AUTH-10, risk R-10 accepted)

**5. Doesn't lockout let an attacker lock users out?**
Yes, temporarily: five failures lock the account for 15 minutes. That is a deliberate trade-off; rate limits per IP and per email reduce it, and mandatory TOTP is the main barrier against guessing, so lockout mainly slows attacks. (FR-AUTH-06, threat-model T1)

## Encryption and keys

**6. Why AES-GCM? What does the tag do? What if an IV repeats?**
AES-GCM encrypts and authenticates in one step: Web Crypto releases no plaintext unless the 128-bit tag verifies, so a tampered file is never shown or saved. We bind each ciphertext to its file and version id as associated data. A repeated IV with the same key would break confidentiality and integrity, so every encryption uses a fresh random 12-byte IV and every file has its own key. (SDS 5.4, tests `basics.test.ts`)

**7. Why RSA-OAEP and ECDSA instead of one algorithm? Why not ECDH?**
RSA-OAEP wraps a file key for a recipient in one call and is native in Web Crypto; ECDSA P-256 gives short signatures. ECDH would also work for key agreement but adds an extra derivation step per recipient; we chose the simpler, well-understood construction for a course project. (D-03)

**8. How is the ECDSA private key protected, and how does a recipient know the public key is genuine?**
The signing key is generated in the browser and stored on the server only encrypted under the key-encryption key (and separately under the recovery key); unlocked, it is a non-extractable key in memory. Recipients check the sender's key fingerprint once (like Signal safety numbers) and the browser pins it; a changed key raises a red warning and blocks the action. That is trust on first use, not a PKI (D-14).

**9. How does Shamir's Secret Sharing work, in one minute?**
The 32-byte file key becomes the constant term of a random line over GF(2^8), done byte by byte; each approver gets one point on that line. One point reveals nothing, because every key value is equally consistent with it; any two points define the line and give back the key. Approvers re-wrap their share for the requester only after checking the requester's fingerprint. (SDS 5.8, `test_restricted.py`)

**10. Why is the link key in the `#` safe? Can it leak anyway?**
Browsers do not send the URL fragment in HTTP requests, so the server never receives or logs it; our end-to-end test checks it never appears in any request. It can still leak through browser history, extensions, a compromised device or malicious JavaScript, so links also have expiry, download limits, one-time use, passwords and revocation. (FR-LNK-02, `sharing.spec.ts`)

## Server, admins and trust

**11. Can the admin read files? Prove it.**
No: admins hold no file keys, and every content endpoint goes through the access service, where the admin role grants nothing. The test `test_admin_gets_404_on_every_content_endpoint` and the Attack Lab "Admin overreach" card show 404 on every file route; the admin's user list shows files as "Encrypted". (INV-10)

**12. What if the server is fully malicious?**
It still cannot decrypt stored files or forge a sender's signature. But it serves the JavaScript, so it could ship modified code that leaks keys; this is the limit of web-based end-to-end encryption. Real products reduce it with signed app bundles, subresource integrity and audits. (report chapter 13)

**13. How is the audit log tamper-evident? What if the attacker has the HMAC key?**
Each entry stores an HMAC over the previous hash plus its own content; "Verify chain" recomputes everything and names the first altered or missing entry. Someone holding both the database and the audit key could rebuild the chain, so the key lives outside the database and the head hash can be exported. (INV-09, D-11, `test_audit.py`)

**14. How does revocation work if the recipient already downloaded the file?**
Revoking deletes their wrapped key at once, so the server refuses further downloads. For sensitive files the owner can rotate the key: the browser re-encrypts every version under a new key and re-wraps it only for the people kept. A copy someone already downloaded cannot be recalled; that is a limit of any sharing system. (FR-SHR-06/07)

**15. Why can't the server scan for viruses?**
It only ever sees ciphertext, so there is nothing to scan (D-08). The browser applies a file-type allowlist before encryption and after decryption, refusing executables, scripts and macro Office files even when renamed. That reduces casual abuse; it is not malware protection, and a modified client can skip it (D-22).

**16. Why an allowlist of file types instead of a blocklist?**
A blocklist fails open: any dangerous type nobody listed gets through. The allowlist accepts only listed types whose first bytes match the expected signature, which is fail-closed (INV-11). Unusual files have to be zipped first. (D-22, `files-lab.test.ts`)

## Web security

**17. How do you prevent CSRF, XSS, SQL injection and IDOR?**
CSRF: SameSite=Strict cookies plus a double-submit token on every state-changing request. XSS: React escapes all output and we never inject HTML; a strict CSP is defence in depth. SQL injection: parameterised queries through the ORM, no raw SQL outside migrations. IDOR: one access service decides every permission and denies with 404. (SDS 6.1, 7; Attack Lab cards)

**18. How are sessions protected?**
Opaque random tokens in HttpOnly, SameSite=Strict cookies, stored on the server only as SHA-256 hashes; 15-minute idle and 12-hour absolute expiry; logout and "sign out everywhere" revoke them server-side; a new-device sign-in raises an alert. (SDS 6.2)

## Risk, testing, GDPR

**19. What is STRIDE? Which threat has your highest residual risk and why?**
STRIDE groups threats into spoofing, tampering, repudiation, information disclosure, denial of service and elevation of privilege. Our highest residual risks are public-key substitution if users skip fingerprint checks, leaked share links, and a malicious server shipping modified JavaScript, because each depends on factors outside the code. (report chapters 7, 8)

**20. How did you calculate risk scores?**
Likelihood and impact on 1–5 scales, score = L × I, banded Low/Medium/High/Critical (ISO 27005, NIST SP 800-30). Inherent risk assumes a normal upload site; residual is after our controls. Example: database breach exposing files goes from 4 × 5 = 20 to 4 × 1 = 4 because only ciphertext leaks. (report chapter 8, risk register)

**21. Does high test coverage mean the system is secure?**
No. Coverage (91% backend lines) shows how much code the tests ran. The security evidence is the access-control matrix tests, the 12 attack simulations (all blocked or detected) and the end-to-end tests in a real browser. (metrics file)

**22. How does crypto-shredding satisfy GDPR erasure, including backups? Is it the same as compliant deletion?**
Deleting an account destroys the encrypted private keys and every wrapped key, so all copies of that user's ciphertext, including any in backups, become unreadable; account rows, metadata, sessions and alerts are deleted too, and audit entries are kept without personal data. It is a mechanism supporting the right to erasure (Art. 17), not proof of compliance: a real operator would also need backup rotation and documented retention duties. (FR-PRV-02)

**23. Which GDPR rights does Amanah support?**
Access and portability (Art. 15, 20) through "Export my data", a ZIP built in the browser with decrypted files; rectification (Art. 16) in settings; erasure (Art. 17) through crypto-shredding; privacy by design (Art. 25) through zero-knowledge storage, metadata stripping on by default and expiring links. (report chapter 10)

**24. How did you test it?**
108 backend tests (unit, API integration, security), 85 frontend unit tests including known-answer vectors shared between the browser and server crypto, 8 end-to-end tests driving Microsoft Edge, and the Attack Lab. Three internal reviews found issues, which were fixed with regression tests. (metrics file)

**25. What would you change for production?**
HTTPS deployment, OPAQUE/SRP login, a verified key directory instead of trust on first use, chunked encryption for large files, email alerts, multiple server processes with a shared rate limiter, external audit-key storage, and an independent security review.

**26. Why SQLite and one process?**
The project must run on a 2-core, 8 GB laptop with no Docker (NFR-PERF-01); idle memory is about 93 MB. The design keeps one decision point for permissions and a strictly ordered audit chain; scaling out would need a shared database, rate limiter and audit writer. (D-05, D-10)

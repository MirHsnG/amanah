# Amanah: Reports, Presentation and Demo Spec

The course grade is mostly the **presentation**, plus written reports. This document specifies every deliverable besides the code: what each one is, what it must contain, the starting content where it matters, and the output format. Produce them in build phase P9 (SDS 14), but keep notes for them while coding (screenshots, numbers, test counts).

All sources live in `docs/reports/` as Markdown. Final outputs go in `deliverables/` (committed):

| ID | Deliverable | Output file |
| --- | --- | --- |
| R1 | Main project report (includes R2–R8 as chapters or appendices) | `deliverables/Amanah-Project-Report.docx` and `.pdf` |
| R2 | Threat model | chapter of R1 + `docs/reports/threat-model.md` |
| R3 | Risk assessment and risk register | chapter of R1 + `deliverables/Amanah-Risk-Register.xlsx` |
| R4 | Security policies (ISMS) | appendix of R1 |
| R5 | GDPR and privacy report | chapter of R1 |
| R6 | Software security (OWASP Top 10) report | chapter of R1 |
| R7 | Cryptography design report | chapter of R1 |
| R8 | Test and evaluation report | chapter of R1 |
| P1 | Presentation deck | `deliverables/Amanah-Presentation.pptx` |
| P2 | Live demo script and checklist | `deliverables/Amanah-Demo-Script.pdf` |
| P3 | Q&A preparation sheet | `deliverables/Amanah-QA-Prep.pdf` |
| P4 | Backup demo video (screen recording via Playwright) | `deliverables/Amanah-Demo.webm` (git-ignored if > 50 MB; keep locally) |

**Tooling** (light, no Office automation): `python-docx` for DOCX, `python-pptx` for the deck, `openpyxl` for the XLSX, `docx2pdf` or LibreOffice (if installed) for PDF; Mermaid diagrams rendered to PNG with `@mermaid-js/mermaid-cli` (`npx mmdc`). Put the generator scripts in `tools/reports/` so outputs can be rebuilt after changes. Screenshots: Playwright scripts in `tools/screens/` capture each main page at 1440×900 using demo data.

**Style for all documents:** formal academic English, third person ("the system", "the team"), no first-person chatter. Every security claim points to a requirement ID or test. Diagrams have numbered captions. Use the app's colours (primary `#2F6BFF`, ink `#0B0B0F`) in figures and slides. Team, course and instructor names come from `docs/project-info.md` (the student fills it; if it is missing, leave clear `[TEAM NAMES]` placeholders and list them in STATUS).

---

## R1. Main project report

Target 25–40 pages including figures. Chapters:

1. **Title page**: project name, logo, course, team, instructor, date.
2. **Abstract** (150–200 words).
3. **Introduction**: problem (cloud providers can read stored files; breaches expose plaintext), objectives (zero-knowledge storage, secure sharing, demonstrable defences), scope and out-of-scope (SRS 1).
4. **Background and related systems**: short comparison table of Google Drive, Dropbox, Tresorit, Proton Drive, Firefox Send (discontinued) and Amanah on: end-to-end encryption, zero-knowledge, sharing links with key in fragment, 2FA, signatures, audit log, GDPR erasure. Cite official docs.
5. **Requirements summary**: actors, key FRs, the 15 invariants (SRS 3), with IDs.
6. **System design**: architecture diagram (SDS 2), key hierarchy diagram (R7), main sequence diagrams: registration, sign-in, upload, share, link download, restricted approval.
7. **Cryptography** (R7).
8. **Authentication and access control**: sign-in flow, mandatory 2FA, lockout, sessions, access rules table (SDS 7).
9. **Implementation**: stack, code layout, notable components, screenshots of each main page with one-line captions.
10. **Threat model** (R2).
11. **Risk assessment** (R3).
12. **Software security** (R6).
13. **Privacy and GDPR** (R5).
14. **Testing and evaluation** (R8).
15. **Limitations and future work**: server cannot scan files (D-08), sign-up reveals emails (D-09), audit key compromise, one-shot 50 MB limit (D-07), no email delivery, trust-on-first-use instead of PKI (D-14), single process.
16. **Conclusion.**
17. **References** (IEEE style): NIST SP 800-30 Rev.1, NIST SP 800-63B, NIST SP 800-38D (GCM), RFC 5869 (HKDF), RFC 8018 (PBKDF2), RFC 8017 (RSA-OAEP), FIPS 186-5 (ECDSA), RFC 6238 (TOTP), RFC 9106 (Argon2), OWASP Top 10 2021, OWASP ASVS 4.0, GDPR (EU 2016/679), ISO/IEC 27001:2022, ISO/IEC 27005:2022, Shamir 1979 "How to share a secret", Microsoft STRIDE.
18. **Appendices**: R4 policies, full risk register table, API summary, test list.

---

## R2. Threat model

**What it is:** a structured answer to "who could attack this system, how, and what stops them". It identifies what is worth protecting (assets), where trust changes (trust boundaries), lists threats systematically with the STRIDE method, and maps each threat to a defence and its remaining risk. It covers course weeks 1–2.

**STRIDE** = Spoofing (pretending to be someone), Tampering (changing data), Repudiation (denying an action), Information disclosure (leaking data), Denial of service (making it unavailable), Elevation of privilege (gaining rights one should not have).

Contents:

1. **System overview** and the security goal: confidentiality and integrity of files even against the server operator.
2. **Assets** (with CIA importance): file contents, file names, file keys, user private keys, passwords, recovery keys, session tokens, TOTP secrets, link secrets, audit log, user personal data (name, email, IP), availability of the service.
3. **Attackers**: external attacker (internet), malicious recipient, malicious/curious admin, attacker with a stolen DB copy, attacker who fully controls the server (strongest), attacker on the network, malware on the user's own device (out of scope, stated).
4. **Trust boundaries and data-flow diagram** (Mermaid → PNG): Browser | Internet | FastAPI | SQLite + blob storage | Admin. Mark what crosses each boundary (ciphertext, wrapped keys, auth key; never plaintext).
5. **STRIDE table**, per element. Start from these and complete:

| # | Element | STRIDE | Threat | Mitigation (IDs) | Residual |
| --- | --- | --- | --- | --- | --- |
| T1 | Sign-in | S | Password guessing / credential stuffing | Argon2id, lockout after 5, rate limits, mandatory TOTP (FR-AUTH-05/06, INV-08) | Low |
| T2 | Sign-in | S | Stolen password alone | TOTP required; new-device alert (FR-AUTH-11) | Low |
| T3 | Session | S | Session theft via XSS | HttpOnly cookies, strict CSP, React escaping (NFR-SEC-02/03, INV-14) | Low |
| T4 | Session | S/T | CSRF | SameSite=Strict + double-submit token (SDS 6.1) | Low |
| T5 | Stored file | I | DB/blob theft reveals files | Client-side AES-GCM; server holds no keys (INV-01/02) | Very low |
| T6 | Stored file | T | Ciphertext modified on server | GCM tag + ECDSA signature checked in browser (INV-06) | Very low |
| T7 | Public keys | S/T | Server swaps a recipient's public key (MITM on sharing) | Fingerprint verification + TOFU pinning (FR-SHR-03, D-14) | Medium (users may skip verifying) |
| T8 | Upload | R | Uploader denies sending a file | ECDSA signature over manifest (FR-FILE-02) | Low |
| T9 | Audit log | T/R | Insider edits or deletes log entries | HMAC hash chain, verify (INV-09) | Medium if audit key also stolen |
| T10 | Share link | I | Link leaked in chat/email | Expiry, download limits, one-time, password, revoke (FR-LNK-01/04) | Medium |
| T11 | Share link | I | Link id guessing | 128-bit ids, access token proof, rate limits, identical 404s (FR-LNK-05) | Very low |
| T12 | Share link | I | Server logs capture the key | Key only in URL fragment; tokens only in POST bodies (FR-LNK-02) | Very low |
| T13 | Access control | E | User accesses another's file by id (IDOR) | Single access service, 404 on deny (SDS 7, INV-05) | Low |
| T14 | Admin | E/I | Admin reads user files | No admin key path (INV-10) | Very low |
| T15 | Revoked recipient | I | Kept a copy of the file key | Key rotation on revoke (FR-SHR-07); stated limitation for already-downloaded data | Medium |
| T16 | Uploads | T | Malicious executable shared | Browser type checks pre-encryption and post-decryption (FR-FILE-03/08, D-08) | Medium |
| T17 | API | D | Flooding sign-in, uploads, links | Rate limits, size caps, quotas (SDS 6.6) | Medium (single process) |
| T18 | Database | T/I | SQL injection | ORM only (INV-13), Pydantic validation | Very low |
| T19 | Account recovery | S | Attacker resets password | Needs recovery key **and** TOTP (FR-AUTH-10) | Low |
| T20 | Restricted file | E | One insider approves alone | Shamir 2-of-3 (FR-APR-01) | Low |
| T21 | Privacy | I | Image metadata leaks location | EXIF stripping (FR-FILE-04) | Low |
| T22 | Email enumeration | I | Learn who has an account | Generic errors, fake salts; sign-up exception (INV-12, D-09) | Low–Medium |

6. **Attack trees** (Mermaid) for two goals: "Read Alice's confidential file" and "Make Bob accept a forged file". Show each branch ending at a mitigation.
7. **Summary**: top residual threats feed into R3.

---

## R3. Risk assessment and risk register

**What it is:** risk management (course weeks 10–13) in three steps: **analysis** (identify assets, threats and vulnerabilities), **assessment** (rate each risk by likelihood × impact), and **mitigation** (choose a treatment and rate the residual risk). The **risk register** is the table that records all of this; it is a standard ISO 27005 / NIST SP 800-30 artefact.

Method (state it in the report):
- Likelihood 1–5 (Rare, Unlikely, Possible, Likely, Almost certain); Impact 1–5 (Negligible, Minor, Moderate, Major, Severe).
- Risk score = L × I. Bands: 1–4 Low (green), 5–9 Medium (yellow), 10–16 High (orange), 20–25 Critical (red).
- Treatments: Mitigate, Accept, Transfer, Avoid.
- Inherent risk = before Amanah's controls (as if it were a normal upload site); residual = after.

Sections:
1. Scope and context (what system, which assets, who owns risks: "System owner" for the team).
2. **Asset inventory** with owner and C/I/A ratings (High/Medium/Low).
3. **Risk register** (also exported to XLSX with conditional colouring). Columns: ID, Asset, Threat, Vulnerability, Existing controls, L, I, Inherent score, Treatment, Controls added (IDs), Residual L, Residual I, Residual score, Owner, Status. Start from these and complete:

| ID | Risk | Inherent L×I | Treatment | Key controls | Residual L×I |
| --- | --- | --- | --- | --- | --- |
| R-01 | Database breach exposes files | 4×5=20 | Mitigate | Zero-knowledge encryption (INV-01/02) | 4×1=4 |
| R-02 | Database breach exposes passwords | 4×5=20 | Mitigate | PBKDF2 + Argon2id on derived key (INV-07) | 2×2=4 |
| R-03 | Account takeover by credential stuffing | 4×4=16 | Mitigate | Mandatory TOTP, lockout, rate limit | 1×4=4 |
| R-04 | Server-side tampering with files | 3×4=12 | Mitigate | GCM + signatures verified in browser | 1×4=4 |
| R-05 | Shared link leaked | 4×4=16 | Mitigate | Expiry, limits, password, revoke | 3×2=6 |
| R-06 | Insider (admin) reads files | 3×5=15 | Mitigate | No admin key path (INV-10) | 1×5=5 |
| R-07 | Insider alters audit log | 3×4=12 | Mitigate | HMAC chain + verify | 2×3=6 |
| R-08 | IDOR / broken access control | 4×4=16 | Mitigate | Central access service, tests T-ACC | 1×4=4 |
| R-09 | XSS steals session | 3×4=12 | Mitigate | HttpOnly, CSP, escaping | 1×4=4 |
| R-10 | User loses password and recovery key | 3×4=12 | Accept (+ warn) | Recovery key screen, clear warnings | 2×4=8 |
| R-11 | Malware shared through the system | 3×4=12 | Mitigate partly / Accept | Browser type checks; cannot scan ciphertext (D-08) | 2×4=8 |
| R-12 | Denial of service | 3×3=9 | Mitigate partly | Rate limits, caps, quotas | 2×3=6 |
| R-13 | Public key substitution (MITM) | 2×5=10 | Mitigate | Fingerprints + TOFU pinning | 2×3=6 |
| R-14 | Revoked user keeps file copy | 3×3=9 | Mitigate / Accept | Key rotation; inherent limit of sharing | 3×2=6 |
| R-15 | Email enumeration at sign-up | 4×2=8 | Accept | Rate limit (D-09) | 3×2=6 |
| R-16 | Secrets leaked from repo | 3×5=15 | Avoid | Env-only secrets, `.gitignore`, startup checks | 1×5=5 |
| R-17 | Vulnerable dependency | 3×4=12 | Mitigate | Pinned deps, pip-audit, npm audit | 2×3=6 |
| R-18 | Personal data kept too long (GDPR) | 3×3=9 | Mitigate | Retention jobs (FR-PRV-05), crypto-shredding | 1×3=3 |
| R-19 | Disk failure loses data | 2×4=8 | Transfer / Mitigate | Backups of `data/` (documented procedure); ciphertext safe to back up anywhere | 2×2=4 |
| R-20 | Single approver abuse for sensitive files | 2×4=8 | Mitigate | Shamir 2-of-3 | 1×4=4 |

4. **Heat maps** (5×5 grid PNG) before and after controls.
5. **Risk mitigation plan**: for every High/Critical inherent risk, the controls, where implemented (module/IDs), and how verified (test or Attack Lab card).
6. **Accepted risks** with justification (R-10, R-11 part, R-15).
7. **Monitoring**: dashboard counters, alerts, chain verification, periodic review.

---

## R4. Security policies (ISMS, week 10)

Short (½–1 page each), written as if Amanah were operated by an organisation. Each policy: purpose, scope, rules, enforcement in the system (IDs), and the ISO/IEC 27001:2022 Annex A controls it supports.

1. Information security policy (top-level statement).
2. Access control policy (least privilege, roles, approvals for Restricted; A.5.15, A.5.18, A.8.3).
3. Authentication and password policy (12+ chars, strength check, mandatory 2FA, lockout; A.5.17, A.8.5).
4. Cryptography and key management policy (algorithms from SDS 5, key lifecycles, rotation; A.8.24).
5. Information classification and handling (Public / Internal / Confidential / Restricted and what each allows; A.5.12, A.5.13).
6. Logging and monitoring policy (audit events, retention, chain verification; A.8.15, A.8.16).
7. Incident response procedure (triggers: canary alert, integrity failure, chain break, lockout spikes; steps: detect, contain, eradicate, recover, lessons; GDPR 72-hour notification; A.5.24–A.5.28).
8. Data retention and disposal (FR-PRV-05, crypto-shredding; A.8.10).
9. Secure development policy (reviews, tests, dependency audits; A.8.25–A.8.29).

---

## R5. GDPR and privacy report (week 15)

1. **Personal data inventory**: each field (email, name, IP, user agent, device id, audit events, files), purpose, lawful basis (Art. 6: contract for account data, legitimate interest for security logs), retention.
2. **Principles (Art. 5)** mapped to features: lawfulness/transparency (privacy page), purpose limitation, data minimisation (only name + email; no tracking), accuracy (profile edit), storage limitation (retention jobs), integrity and confidentiality (encryption), accountability (audit log, this report).
3. **Data subject rights**: access and portability (Art. 15, 20 → Export my data), rectification (Art. 16 → settings), erasure (Art. 17 → crypto-shredding delete), restriction/objection (Art. 18, 21 → consent settings).
4. **Privacy by design and by default (Art. 25)**: zero-knowledge, EXIF stripping on by default, links expire by default, re-sharing off by default, only necessary cookies.
5. **Security of processing (Art. 32)**: encryption, pseudonymisation, resilience, testing (Attack Lab).
6. **Breaches (Art. 33/34)**: why a DB breach of Amanah exposes only ciphertext; breach procedure (link to R4.7).
7. **Crypto-shredding** explained with a diagram, including why it reaches backups.
8. **DPIA summary** (Art. 35) as a short table: processing, risks to individuals, measures, residual risk.
9. Cookie notice text and the privacy policy text used on `/privacy`.

---

## R6. Software security report (week 14)

1. Secure development approach: requirements with invariants, threat model first, central access control, tests per requirement, linters and type checks.
2. **OWASP Top 10 (2021) table**: for A01–A10, how Amanah addresses it, where in code, and evidence (test name or Attack Lab card). For example A01 Broken Access Control → `services/access.py`, T-ACC, "Admin overreach" card; A02 Cryptographic Failures → SDS 5; A03 Injection → ORM + Pydantic, "SQL injection" card; A05 Security Misconfiguration → headers, secret checks; A07 Identification and Authentication Failures → mandatory TOTP, lockout; A08 Software and Data Integrity Failures → signatures, pinned deps; A09 Logging and Monitoring Failures → audit chain, alerts; A10 SSRF → no server-side fetching of user URLs.
3. Security headers table with actual values (from a real response).
4. Static analysis and dependency results: `ruff` (with `S` / bandit rules enabled), `mypy`, `pip-audit`, `npm audit`; paste the summary outputs and explain any accepted findings.
5. Input validation strategy (Pydantic `extra="forbid"`, length limits, b64u checks).

---

## R7. Cryptography design report (weeks 3–6)

1. Key hierarchy diagram: password → PBKDF2 → master → HKDF → auth key / KEK → private keys + vault key → file keys → content; recovery key branch; link secret branch.
2. For each primitive (AES-256-GCM, RSA-OAEP-3072, ECDSA P-256, SHA-256, PBKDF2, HKDF, Argon2id, HMAC, TOTP, Shamir): what it does, why chosen, parameters, where used, course week.
3. Why GCM and not ECB/CBC (with the ECB penguin image from the Crypto Lab).
4. Classical ciphers (week 3): how the Crypto Lab breaks Caesar and Vigenère, and why modern ciphers resist it.
5. Hashing and signatures: integrity vs authenticity vs non-repudiation, shown with the upload manifest.
6. Key lifecycle: generation, storage, use, rotation, destruction (crypto-shredding).
7. Limitations: browser trust (the server delivers the JavaScript, so a fully malicious server could ship bad code; mitigations in real products: subresource integrity, app bundles, audits).

---

## R8. Test and evaluation report

1. Test strategy and tools.
2. Results: number of backend tests and frontend tests, pass rate, coverage percentage (from `pytest --cov` and Vitest coverage).
3. Requirement coverage table: each FR/INV → test names (generated from `covers` markers by a small script `tools/reports/traceability.py`).
4. Acceptance checks AC-01..AC-10 (SRS 7) with result and screenshot each.
5. Attack Lab results table (SDS 10) with screenshot per card.
6. Performance: upload/encrypt timings for 1, 10, 50 MB on the dev laptop; backend memory use (NFR-PERF-01/02).

---

## P1. Presentation deck

Target 10–12 minutes + live demo + Q&A. ~14 slides, 16:9, built with `python-pptx`, styled like the app (white/soft blue gradient backgrounds, Inter or Calibri fallback, blue accent, large bold titles, one idea per slide, few words, big visuals). Speaker notes on every slide (what to say, 3–5 bullet points).

1. Title: Amanah logo, tagline "Your files, held in trust", team, course.
2. The problem: "Your cloud provider can read your files" + one breach headline statistic (cite source).
3. Our answer: zero-knowledge in one picture (browser locks, server only sees noise).
4. What makes Amanah different (vs a typical secure upload site): client-side encryption, signatures, mandatory 2FA, tamper-evident log, 2-of-3 approvals, crypto-shredding, Attack Lab.
5. Architecture diagram.
6. Key hierarchy (simplified R7 diagram).
7. Upload and share flow (sequence, animated build if feasible).
8. Authentication: two-step sign-in, mandatory TOTP, lockout.
9. Access control: roles, classifications, links, Shamir approvals.
10. Threat model highlights: STRIDE summary table (top 6).
11. Risk heat map before vs after.
12. GDPR: rights → features; crypto-shredding.
13. **Live demo** (title slide; switch to browser).
14. Results: tests, coverage, Attack Lab all blocked; limitations; thank you / questions.

Mapping slide (optional, appendix): course weeks 1–15 → features.

---

## P2. Live demo script and checklist

**Pre-demo checklist (10 minutes before):**
- `uv run amanah reset-demo` (demo mode only): wipes `data/`, re-seeds demo users and files. (Add this CLI command in P7.)
- Start the single demo process (`uv run amanah serve`), open Chrome profile A (alice) and an incognito window (bob); admin in a second tab of profile A.
- TOTP codes: `uv run amanah demo-totp alice` prints the current code for demo users (demo mode only; add in P7). Also keep the authenticator app ready on a phone as a fallback.
- Under the hood toggle **on**; browser zoom 110%; notifications off; laptop on power; Wi-Fi not required (everything local).
- Backup: the P4 video on the desktop and screenshots in the deck appendix.

**Script (about 6 minutes), each step with what to click and what to say:**
1. Landing page → Quick Share a small image → copy link → open in incognito → decrypts. Point at the `#k=` part: "the key never reaches the server".
2. Sign up a new user live (fast path) → recovery key screen → TOTP QR → enter code → backup codes. Say: "2FA is mandatory".
3. As alice: upload a PDF with Under the hood showing encrypt → sign → upload.
4. Share with bob as Viewer → show fingerprint check → bob downloads → Verified Sender badge.
5. Open the SQLite DB viewer (DB Browser for SQLite or the Attack Lab raw rows card) → only ciphertext.
6. Attack Lab: tamper blob → bob's download blocked; tamper audit → Verify chain red; brute-force → lockout; admin overreach → 404.
7. Privacy: export my data; explain crypto-shredding (do not delete a demo user you still need).
8. Back to slides.

---

## P3. Q&A preparation sheet

20–30 likely examiner questions with short, correct answers referencing the design. Must include at least:
- If the server never sees the password, how does login work? (HKDF split, Argon2id on auth key.)
- What happens if a user forgets their password? Their recovery key too?
- Why RSA-OAEP and ECDSA instead of one algorithm? Why not ECDH?
- Why AES-GCM? What does the tag do? What if an IV repeats?
- Can the admin read files? Prove it.
- What if the server is fully malicious? (Honest answer: it could serve modified JavaScript; this is the limit of web-based E2EE; mitigations.)
- How does revocation work if the recipient already downloaded the file?
- How is the audit log tamper-evident? What if the attacker has the HMAC key?
- How does Shamir's Secret Sharing work, in one minute?
- How does crypto-shredding satisfy GDPR erasure, including backups?
- Why can't the server scan for viruses?
- What is STRIDE? Which threat is your highest residual risk and why?
- How did you calculate risk scores?
- How do you prevent CSRF, XSS, SQL injection, IDOR?
- Why is the link key in the fragment safe? What about browser history?
- What would you change for production?

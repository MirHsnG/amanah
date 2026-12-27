# Amanah: Submission Deliverables Spec

The course submission requires five things: **a brochure, a project report, a presentation, the GitHub repo link and a demo video**. The presentation carries most of the grade. This document specifies each one: what it must contain, the technical standards it must meet, the starting content where it matters, and how to produce it.

**When:** build phase P9 (SDS 14), after the app is complete and tests pass. While coding earlier phases, keep notes for these (screenshots, metrics, test names) in `docs/reports/`.

Sources live in `docs/reports/` (Markdown) and `tools/` (generators). Final outputs go in `deliverables/` (committed, except videos over 50 MB).

| ID | Deliverable | Output file(s) |
| --- | --- | --- |
| B1 | Brochure (A4 tri-fold) | `deliverables/Amanah-Brochure-print.pdf`, `Amanah-Brochure-screen.pdf`, `Amanah-Brochure-preview.png` |
| R1 | Project report (R2–R8 are its chapters/appendices) | `deliverables/Amanah-Project-Report.docx` and `.pdf` |
| R2 | Threat model | chapter of R1 + `docs/reports/threat-model.md` |
| R3 | Risk assessment and risk register | chapter of R1 + `deliverables/Amanah-Risk-Register.xlsx` |
| R4 | Security policies (ISMS) | appendix of R1 |
| R5 | GDPR and privacy | chapter of R1 |
| R6 | Software security (OWASP Top 10) | chapter of R1 |
| R7 | Cryptography design | chapter of R1 |
| R8 | Test and evaluation | chapter of R1 |
| P1 | Presentation deck | `deliverables/Amanah-Presentation.pptx` + `.pdf` |
| P2 | Live demo script and checklist | `deliverables/Amanah-Demo-Script.pdf` |
| P3 | Q&A preparation sheet | `deliverables/Amanah-QA-Prep.pdf` |
| G1 | GitHub repository, submission-ready | the repo itself (README, docs, tag `v1.0.0`) |
| V1 | Demo video | `deliverables/Amanah-Demo.mp4` (local if > 50 MB), `Amanah-Demo.srt` |

---

## G. Global rules for every deliverable

These come from an external review of the plan and are binding.

- **G-1 Claim only what exists.** Before writing slides, brochure or report, build `docs/reports/claims.md`: every security or feature claim that will appear anywhere, with its evidence (test name, AC check, Attack Lab card, code path, screenshot) and a status: *implemented and tested*, *partial*, *not implemented*. Only *implemented and tested* claims may be presented as working. Partial ones are described as partial; missing ones go under future work.
- **G-2 Never invent numbers.** Test counts, pass rates, coverage, timings, file sizes and attack results come from real runs, recorded in `docs/reports/metrics.md` with the command used and the date. No estimates presented as results.
- **G-3 Precise security language.** "Detects" is not "prevents"; "reduces" is not "eliminates". Never write "unhackable", "fully secure" or "100% safe". Use this wording:

| Do not say | Say instead |
| --- | --- |
| The server never gets the password, so login is perfectly safe | The server never receives the password or any key that decrypts data. It receives a derived login key, which is password-equivalent for sign-in step 1 (D-23) and is stored only as an Argon2id hash; TOTP is still required |
| Signatures prove who sent the file | A valid signature proves the holder of that private key signed it; linking the key to a person relies on fingerprint verification (trust on first use, D-14) |
| The key in the `#` can't leak | The fragment is not sent in HTTP requests, so the server never logs it; it can still leak through browser history, extensions, a compromised device or malicious JavaScript |
| Type checking blocks malware | The file-type allowlist reduces casual abuse; it is not malware protection and a modified client can skip it (D-08, D-22) |
| The ORM prevents SQL injection | Parameterised queries (through the ORM) prevent SQL injection; the code contains no raw SQL outside migrations (checked) |
| CSP prevents XSS | React's output escaping prevents XSS; CSP is defence in depth |
| Lockout stops brute force | Lockout (5 failures, 15 minutes) and rate limits slow guessing; trade-off: an attacker can temporarily lock a victim out; mandatory TOTP is the main barrier |
| The hash chain prevents log tampering | The HMAC chain detects edits and deletions; someone holding both the database and the audit key could rebuild it, mitigated by keeping the key outside the DB and exporting the head hash |
| GCM blocks tampered downloads | Web Crypto's AES-GCM releases no plaintext unless the authentication tag verifies, so a tampered file is never shown or saved |
| Crypto-shredding makes us GDPR compliant | Crypto-shredding supports the right to erasure; account data and metadata are deleted too and logs follow a stated retention period |
| High coverage shows the system is secure | Coverage shows how much code the tests ran; security evidence comes from the attack simulations and access-control tests |

- **G-4 Cite sources.** Incidents, competitor features, statistics, standards and GDPR articles carry IEEE-style references with access dates. Verify competitor features against their current official documentation at the time of writing.
- **G-5 Explain for a BSCS audience.** Each technical term gets a plain-English line the first time it appears (e.g. "AES-GCM: encrypts the file and detects any change to it"). Prefer diagrams and workflows to paragraphs.
- **G-6 One brand.** Name Amanah, tagline "Your files, held in trust", primary `#2F6BFF`, ink `#0B0B0F`, soft blue gradients, Inter font (Calibri fallback in Office files). Same logo everywhere.
- **G-7 Synthetic data only** in screenshots and video (demo accounts `@amanah.test`). Never show `.env`, `data/demo-credentials.txt` or real personal data.
- **G-8 Authorship metadata.** Set document author metadata (DOCX/PPTX/PDF core properties) to the team names from `docs/project-info.md`; no tool names or other authors in metadata, file properties or text.
- **G-9 Placeholders.** Team names, roll numbers, university, instructor, video URL and repo visibility come from `docs/project-info.md`. If a value is `[TODO]`, ask the student before producing the final version; drafts may use visible `[TODO]` markers.

**Tooling** (all light): Playwright (Chromium) for screenshots, HTML-to-PDF (brochure) and video recording; `python-docx`, `python-pptx`, `openpyxl`; `docx2pdf` (uses installed Word) or LibreOffice for PDF if available, otherwise export DOCX and ask the student to save as PDF; `@mermaid-js/mermaid-cli` (`npx mmdc`) for diagrams; `qrcode` (Python) for QR codes and `zxing-cpp` to verify they decode; FFmpeg for video (if missing: `winget install Gyan.FFmpeg`). Generator scripts in `tools/reports/`, `tools/brochure/`, `tools/screens/`, `tools/video/` so every output can be rebuilt.

**Writing style:** formal academic English, third person ("the system", "the team"). Every security claim points to a requirement ID, test or AC check. Numbered figure and table captions.

---

## R1. Main project report

Target 25–40 pages including figures. Chapters:

1. **Title page**: project name, logo, course, team, instructor, date.
2. **Abstract** (150–200 words).
3. **Introduction**: problem (cloud providers can read stored files; breaches expose plaintext), objectives (zero-knowledge storage, secure sharing, demonstrable defences), scope and out-of-scope (SRS 1).
4. **Background and related systems**: (a) three case studies with the lesson each teaches: the Dropbox 2012 breach (about 68 million email addresses and password *hashes*, publicly reported in 2016: credential security matters); the 2022 ETH Zurich analysis of MEGA (end-to-end encryption must be implemented correctly); Firefox Send, taken offline in 2020 after abuse for malware and phishing and later discontinued as part of Mozilla's product changes (encrypted sharing still carries abuse and operational risk). (b) Two comparison tables of *current* products (Google Drive, Dropbox, MEGA, Tresorit, Proton Drive, Amanah): one for security and sharing features (end-to-end encryption, zero-knowledge, signatures, 2FA availability vs mandatory, expiring/limited links, audit log), one for privacy features (data export, account erasure). Firefox Send is a case study, not a competitor. Every cell is verified against the product's current official documentation with an access date; unverifiable cells say "not documented".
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
15. **Limitations and future work**: server cannot scan files and type checks are not malware protection (D-08, D-22); the derived auth key is a password-equivalent for sign-in step 1 (D-23; future: OPAQUE/SRP); a fully malicious server could serve modified JavaScript (limit of web-based end-to-end encryption); link fragments can leak through history, extensions or compromised devices; revoked recipients keep copies they downloaded; lockout can be abused to lock a victim out temporarily; sign-up reveals emails (D-09); audit chain can be rebuilt by someone holding both DB and audit key; one-shot 50 MB limit (D-07); no email delivery; trust-on-first-use instead of PKI (D-14); single process.
16. **Conclusion.**
17. **References** (IEEE style): NIST SP 800-30 Rev.1, NIST SP 800-63B, NIST SP 800-38D (GCM), RFC 5869 (HKDF), RFC 8018 (PBKDF2), RFC 8017 (RSA-OAEP), FIPS 186-5 (ECDSA), RFC 6238 (TOTP), RFC 9106 (Argon2), OWASP Top 10 2021, OWASP ASVS 4.0, GDPR (EU 2016/679), ISO/IEC 27001:2022, ISO/IEC 27005:2022, Shamir 1979 "How to share a secret", Microsoft STRIDE.
18. **Appendices**: R4 policies, full risk register table, API summary, test list.


**Report technical standards** (use the university template instead if `docs/project-info.md` says there is one): A4; margins 2.54 cm; body 12 pt Times New Roman or 11 pt Calibri, 1.5 line spacing, justified; numbered headings (1, 1.1, 1.1.1); front matter (title page, abstract, table of contents, list of figures, list of tables, abbreviations) with roman page numbers, body with arabic page numbers; numbered figure and table captions referenced in the text; IEEE references with access dates; about 8,000–12,000 words plus figures; appendices lettered A, B, C. Generate with `python-docx` using real Word heading styles so the TOC field works; set core properties (title, authors from project-info). Export PDF.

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
7. **Crypto-shredding** explained with a diagram, including why it makes encrypted copies in backups unreadable. State clearly that it is a *mechanism supporting* the right to erasure, not proof of GDPR compliance: account rows, metadata, sessions and alerts are deleted too, audit entries are kept without personal data under a stated retention period, and real compliance would also need backup rotation and documented legal retention duties.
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
2. Results, separated by kind: unit tests, integration (API) tests, security/attack simulations (Attack Lab and T-ACC), end-to-end tests; pass rates; coverage percentage (from `pytest --cov` and Vitest coverage) with the explicit note that coverage measures how much code ran, not how secure it is. All numbers come from `docs/reports/metrics.md` (G-2).
3. Requirement coverage table: each FR/INV → test names (generated from `covers` markers by a small script `tools/reports/traceability.py`).
4. Acceptance checks AC-01..AC-10 (SRS 7) with result and screenshot each.
5. Attack Lab results table (SDS 10) with columns Attack, Expected outcome, Actual outcome (Pass/Fail from a real run), Evidence (screenshot/test name). Include failures honestly if any remain.
6. Performance: upload/encrypt timings for 1, 10, 50 MB on the dev laptop; backend memory use (NFR-PERF-01/02).

---

## P1. Presentation deck (final structure)

**Length: 10 minutes** (hard limit) plus Q&A. Nine sections; keep this structure. About 12–13 main slides, so roughly 45 seconds per slide. Anything that does not fit goes to appendix slides after the conclusion (extra screenshots, full tables, extra attacks) for Q&A. Rehearse to finish at 9:30 to leave a buffer.

**Technical standards:** 16:9 at 1920×1080; titles ≥ 36 pt, body ≥ 24 pt (tables ≥ 18 pt); at most 6 bullets of about 8 words per slide; colour contrast WCAG AA (≥ 4.5:1); slide numbers; every diagram readable from the back of a classroom; speaker notes on every slide with the target seconds and 3–5 talking points; embedded fonts or Calibri fallback; export a PDF copy; file under 50 MB. Diagrams drawn as Mermaid/SVG rendered to high-resolution PNG, not screenshots of text.

| # | Section | Time | Slides and content |
| --- | --- | --- | --- |
| 1 | Introduction | 1 min | **Title** (logo, tagline, team, course). **Why it matters**: three case studies with one lesson each (R1 ch. 4a, worded exactly as there). **Who attacks, from where, and what we protect**: attacker × asset grid (outsiders over the internet, malicious insider/admin, DB thief, network attacker, malicious recipient, compromised server × file contents, names, keys, passwords, sessions, audit log, personal data). **Problem statement + comparison**: one compact table of current products (the security/sharing table from R1 ch. 4b); the privacy table goes to the appendix. Merge the case studies and the attacker × asset grid onto one slide if timing is tight |
| 2 | Architecture and overview | 1 min | **Architecture diagram**: browser (UI, Web Crypto, keys in memory) → FastAPI (login, permissions, rate limits, audit) → SQLite (accounts, wrapped keys, metadata) + disk (ciphertext, random names); label each arrow with what crosses it. **User journey**: free (landing, Quick Share, link download, Crypto Lab) vs signed-in (files, sharing, approvals, activity, Security Center, privacy) vs admin (dashboard, users, audit, Attack Lab) |
| 3 | Core security logic | 2.25 min | **Key hierarchy** diagram (password → KEK → private keys → file keys → file; recovery and link branches). **Algorithm roles** table: AES-256-GCM encrypts files and detects tampering; RSA-OAEP wraps file keys for recipients; ECDSA signs and verifies; PBKDF2 derives key material from a password; HKDF splits key material into independent keys; Argon2id hardens what the server stores; Shamir splits a key so a threshold must cooperate. **Signing in without revealing the password**: random per-user salt; PBKDF2 (slow, against guessing) then HKDF (two independent outputs); the server gets only the auth key, stored as Argon2id; private keys are AES-GCM-encrypted under the KEK; honest note: the auth key is password-equivalent for step 1, TOTP still required (D-23). **Sharing = locking a copy of the file key with the recipient's public key**; how the signing key is protected (encrypted under the KEK) and how recipients trust the sender's public key (fingerprint check + pinning). **File types (one small box)**: allowed documents, images, audio/video, zip; refused executables, scripts, macro Office files; real type checked from the first bytes before encryption and after decryption; hygiene, not malware protection |
| 4 | Sharing workflows | 1 min | One file, `Transcript.pdf`, through each option: share with a user (role, expiry, appears in "Shared with me", revoke + key rotation), share link (expiry, limits, one-time, password, sent through any app), Quick Share (no account, 10 MB, 7 days), Restricted (request, 2 of 3 approvals, one-time grant). One slide: a summary table (who receives it, how, account needed, limits) with a small flow icon per option; spoken, not read |
| 5 | Live security demo + key screens | 1.25 min | **Live scenario** (P2): upload `Transcript.pdf` with Under the hood on → show the stored blob/DB row is ciphertext → share with Bob (key wrapped with his public key) → tamper with the stored ciphertext (Attack Lab) → Bob's download fails the authentication check, nothing released, event logged. **Key screens** (one grid slide, 6 shots, shown for about 15 seconds): landing + Quick Share; sign-up with mandatory 2FA; My Files with Under the hood; Share dialog with fingerprint; Security Center; Attack Lab. All other screens go to the appendix. If the live demo fails, switch to the fallback video clip of the same scenario |
| 6 | Risk assessment + GDPR | 1 min | **STRIDE**: top 4 threats with their defences (R2). **Risk method + heat maps** before/after, with one worked example spoken through: likelihood and impact before, the control introduced, residual likelihood and impact, remaining risk and why it remains. **GDPR** table: Art. 15 access and Art. 20 portability → export; Art. 17 erasure → account deletion with crypto-shredding (a mechanism supporting erasure, G-3); Art. 25 by design/default → zero-knowledge, metadata stripping, expiring links |
| 7 | Attacks, tests and results | 1.75 min | **How we tested**: unit, integration, security simulations, end-to-end; coverage with its caveat. **Evidence table**: Attack · Expected outcome · Actual outcome (Pass/Fail from the real run, G-2) for tampering, forged signature, brute force, session replay, one-time link reuse, access after revocation, SQL injection, stored XSS, disguised executable, insider DB view, audit edit, link guessing, admin overreach. On the slide show the 8 most important rows (tampering, forged signature, brute force, one-time link reuse, access after revocation, SQL injection, stored XSS, admin overreach); the full table is in the appendix. **Logic behind 2 of them** in one line each |
| 8 | Limitations and future work | 0.5 min | The honest list from R1 ch. 15 (top 4 on the slide, rest in notes); future work: OPAQUE/SRP login, chunked large files, verified key directory, email alerts, HTTPS deployment, mobile app |
| 9 | Conclusion | 0.25 min | "Even we can't read your files, and we attacked our own system to show where that holds and where it doesn't." Repo URL + QR, thank you, questions |

---

## P2. Live demo script and checklist

**Pre-demo checklist (10 minutes before):**
- `uv run amanah reset-demo` (demo mode only): wipes `data/`, re-seeds demo users and files (add in P7).
- Start the demo process (`uv run amanah serve`); open Chrome profile A (alice) and an incognito window (bob); admin in a second tab of profile A; DB Browser for SQLite open on `data/amanah.db` (or use the Attack Lab raw-rows card).
- TOTP codes: `uv run amanah demo-totp alice` (demo mode only; add in P7); phone authenticator as a fallback.
- Under the hood **on**; browser zoom 110%; notifications off; laptop on power; everything runs locally, no internet needed.
- Fallback: the V1 video on the desktop, and the key-screens slide.

**The live scenario (section 5 of the deck, about 60 seconds; practise until it fits):**
1. As alice, upload `Transcript.pdf` (synthetic). Point at the Under the hood steps: key generated, encrypted, signed, uploaded.
2. Show the stored row and blob: random bytes, no file name. "This is everything the server has."
3. Share with bob as Viewer; point at the fingerprint check and the wrapped key step.
4. In the Attack Lab, run "Ciphertext tampering" on that file.
5. As bob, download: the integrity warning appears, nothing is saved, the event shows in the audit log.

**Extended demo if time or asked (Q&A):** Quick Share from the landing page into incognito; sign-up with recovery key and mandatory 2FA; brute-force lockout; audit tamper and Verify chain; admin overreach 404; export my data.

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

Also include these (from the external review):
- If you send a derived auth key instead of the password, can someone who captures it log in? (Step 1 yes, step 2 no: TOTP; the stored Argon2id hash is useless to a DB thief; HTTPS in deployment; OPAQUE/SRP as future work, D-23.)
- What salt is used, and why PBKDF2 followed by HKDF?
- How is the ECDSA private key protected, and how does a recipient know the public key is genuine?
- Can the link key in the `#` leak anyway?
- Is crypto-shredding the same as GDPR-compliant deletion?
- Doesn't lockout let an attacker lock users out? (Yes, temporarily; trade-off and mitigations.)
- Does high test coverage mean the system is secure?
- Why an allowlist of file types, and why is it not malware protection?

Each answer: 2–4 sentences, honest about limits, pointing to the design section or test that backs it.

---

## B1. Brochure

**Format:** A4 landscape tri-fold (297 × 210 mm), two sides, three panels per side (99 × 210 mm each).

**Technical standards:**
- Build as HTML/CSS in `tools/brochure/brochure.html` with print CSS (`@page { size: 303mm 216mm }` for the print version with 3 mm bleed on every edge; 297 × 210 mm for the screen version). Render with Playwright Chromium `page.pdf()` (backgrounds on, fonts embedded).
- Keep text and logos inside a 5 mm safe margin from every trim edge and from the folds.
- Images at 300 DPI at printed size (screenshots captured at 2× device scale). Vector logos and diagrams as SVG.
- Fonts: Inter, embedded. Body ≥ 9 pt, headings 16–28 pt, cover title ≥ 32 pt.
- Colours: brand colours (G-6). Note in STATUS that the PDF is RGB; a print shop may convert to CMYK, so avoid neon blues that shift badly.
- QR codes ≥ 20 × 20 mm with a quiet zone, to the GitHub repo and the demo video (URLs from `docs/project-info.md`); verify each decodes with `zxing-cpp`.
- Produce a PNG preview of both sides and inspect it: nothing cut at folds, no text overflow.

**Panel layout:**

| Side | Panel | Content |
| --- | --- | --- |
| Outside | Right (front cover) | University and department logos, Amanah logo, project title "Amanah: Zero-Knowledge Secure File Sharing", tagline, course name |
| Outside | Middle (back cover) | Team and instructor names, roll numbers, QR codes (repo, video), short contact line |
| Outside | Left (inside flap) | "Why Amanah?": three one-line case-study lessons and the problem statement |
| Inside | Left | **The solution**: "Encrypted in your browser. Stored as noise. Opened only by who you choose." + simple how-it-works diagram (file → locked in browser → stored → unlocked by recipient) |
| Inside | Middle | **Key features**, six icons with one line each: end-to-end encryption, digital signatures and verified senders, mandatory two-factor login, expiring and revocable links, tamper-evident audit log, privacy controls (export, erasure); plus 2 screenshots |
| Inside | Right | **Security results**: attacks tested vs blocked (real numbers, G-2), algorithms in plain English, tech stack logos (React, FastAPI, Web Crypto API, SQLite), one-line limitations note |

Wording follows G-3; no claims beyond `claims.md`.

---

## V1. Demo video

**Technical standards:**
- Length 3–5 minutes (or the course limit in `docs/project-info.md`).
- 1920 × 1080, 30 fps, MP4 (H.264, yuv420p, CRF ~20), AAC audio 128 kbps 48 kHz, target under 200 MB.
- Captions: burned-in subtitles and a separate `Amanah-Demo.srt`.
- Audio: narration recorded by the student from the script (phone or headset mic is fine), loudness-normalised with FFmpeg `loudnorm` to about −16 LUFS. If no narration is supplied, produce a captions-only version. No copyrighted music.
- Synthetic demo data only (G-7).

**Production:**
1. Write `docs/reports/video-script.md`: timestamped scenes with on-screen action, caption text and narration text.
2. Record scenes with Playwright scripts in `tools/video/` (`recordVideo` at 1920×1080, `slowMo` for readability, injected CSS that highlights the cursor and clicks), running against `reset-demo` data so takes are repeatable.
3. Title and section cards: HTML slides in the brand style, captured as short clips.
4. Stitch, add captions and audio with FFmpeg; export MP4 + SRT.
5. Watch the result end to end at normal speed; fix any frame showing secrets, errors or `[TODO]`.

**Scenes (about 4 minutes):** title card (5 s) → the problem in 2 lines (15 s) → architecture diagram (20 s) → sign-up with recovery key and mandatory 2FA (30 s) → upload with Under the hood (25 s) → share with Bob, fingerprint, Bob downloads with Verified Sender (30 s) → share link opened in incognito (20 s) → Quick Share (15 s) → stored data is ciphertext (15 s) → tampering attack fails (20 s) → audit log edit detected by Verify chain (15 s) → brute-force lockout and admin overreach (20 s) → export my data (10 s) → outro with repo URL and team (10 s).

**Upload:** the student uploads to YouTube (Unlisted) or Google Drive (anyone with the link), then adds the URL to `docs/project-info.md`; it is then added to the README, brochure QR and final slide.

---

## G1. GitHub repository (submission-ready)

- **Visibility:** the instructor must be able to open the link. The student either makes the repo public at submission time or invites the instructor as a collaborator (their choice, recorded in `docs/project-info.md`). Visibility is changed only by the student.
- **README.md** (rendered on the repo front page): logo + title + one-line description; screenshot or short GIF of the main flow; features; how the security works (short, with the key-hierarchy diagram); tech stack; quick start on Windows (prerequisites, `uv sync`, `amanah init-env`, migrate, `npm install`, build, `amanah serve`); demo mode and how to seed demo data (no credentials in the README); project structure; links to docs and deliverables; running tests and linters; limitations; team and course; video link.
- **Also in the repo:** `docs/` (SRS, SDS, WORKFLOW, REPORTS, project-info), `deliverables/` PDFs, `backend/.env.example`, `SECURITY.md` (how to report a vulnerability, scope, known limitations), optional `LICENSE` only if the student chooses one (otherwise the README says "Academic project, all rights reserved").
- **CI (optional, recommended):** GitHub Actions workflow running backend tests and lint, frontend tests, typecheck and build on every push; README badge for it.
- **Hygiene before submission:** history contains no secrets (search `git log -p` for key patterns and `.env` contents), no files over 50 MB, no `data/`, no local-only files (those in `.git/info/exclude`), metadata per G-8; meaningful commit messages.
- **Release:** tag `v1.0.0` on the submitted commit and push the tag. If the student wants a GitHub Release page with the PDFs attached, they create it from the tag on github.com.
- **Repo description and topics** (set by the student on github.com): description "Zero-knowledge secure file sharing: end-to-end encryption, signatures, mandatory 2FA"; topics `information-security`, `end-to-end-encryption`, `web-crypto`, `fastapi`, `react`.

---

## Final submission checklist

- [ ] `docs/project-info.md` has no `[TODO]` left.
- [ ] `claims.md` complete; every claim in deck, brochure, report and video is *implemented and tested* or labelled honestly (G-1).
- [ ] `metrics.md` numbers match those in the deck, brochure and report (G-2).
- [ ] B1 print and screen PDFs, preview checked, QR codes decode.
- [ ] R1 DOCX + PDF: TOC, lists of figures/tables, numbered captions, references with access dates, page numbers.
- [ ] R3 risk register XLSX.
- [ ] P1 deck PPTX + PDF, rehearsed to finish within 10 minutes (target 9:30) using the speaker-note timings.
- [ ] P2 demo script printed; `reset-demo` and `demo-totp` work; fallback video on the desktop.
- [ ] P3 Q&A sheet.
- [ ] V1 MP4 + SRT; uploaded by the student; URL in README, brochure and slides.
- [ ] G1 README, SECURITY.md, CI green, hygiene checks done, tag `v1.0.0` pushed, visibility arranged by the student.
- [ ] Authorship metadata shows only the team (G-8).

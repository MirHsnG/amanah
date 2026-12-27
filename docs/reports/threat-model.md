# 7 Threat Model

Threats are enumerated with STRIDE [19] (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege). **Security goal:** confidentiality and integrity of every file, name and key, even against the server operator.

## 7.1 Assets and attackers

Key assets (all High confidentiality): file contents and names, file keys, private keys, passwords and auth keys, recovery keys, session tokens, TOTP secrets, link secrets, server secrets; plus the audit log (High integrity), personal data (Medium) and service availability. The full asset inventory with owners and C/I/A ratings is in the Assets sheet of `Amanah-Risk-Register.xlsx`.

| # | Attacker | Capability |
| --- | --- | --- |
| AT1 | External attacker | Any HTTP request, automated guessing, phishing |
| AT2 | Malicious recipient | Legitimate share, link or approver role |
| AT3 | Curious administrator | Admin role in UI and API |
| AT4 | Database thief | Offline copy of `amanah.db` and blobs |
| AT5 | Server controller (strongest) | Rewrites data and API responses |
| AT6 | Network attacker | Observes or modifies traffic |
| AT7 | Malware on user device | Out of scope |

*Table 7.1: Attacker profiles.*

## 7.2 Trust boundaries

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

*Figure 7.1: Data-flow diagram with trust boundaries. No plaintext, file key, private key, password, KEK or link secret crosses TB1.*

## 7.3 STRIDE analysis

| # | STRIDE | Threat | Mitigation | Residual |
| --- | --- | --- | --- | --- |
| T1 | S | Password guessing, stuffing | Argon2id, lockout and rate limits slow guessing; mandatory TOTP (INV-08) | Low |
| T2 | S | Stolen password or replayed auth key | TOTP step before any session (FR-AUTH-05); new-device alert | Low |
| T3 | S | Session theft (XSS) or replay | React escaping prevents XSS, CSP as defence in depth; HttpOnly cookie; server-side revocation (D-06) | Low |
| T4 | S/T | CSRF | SameSite=Strict plus `X-CSRF-Token` header | Low |
| T5 | I | Database or blob theft | Client-side AES-256-GCM, no keys on server (INV-01/02) | Very low |
| T6 | T | Ciphertext modified on server | GCM tag and ECDSA manifest verified in browser (INV-06) | Very low |
| T7 | S/T | Server swaps a recipient's public key | Fingerprint check, TOFU pinning (FR-SHR-03, D-14) | Medium |
| T8 | R | Uploader denies a file | ECDSA signature verified on upload and download | Low |
| T9 | T/R | Insider edits audit log | HMAC chain detects edits and deletions (INV-09) | Medium if audit key stolen |
| T10 | I | Link leaked, guessed or logged | Expiry, limits, password, revoke; 128-bit ids; secret in fragment | Medium |
| T11 | E | IDOR or race on one-time links | Single access service, 404 on deny; `BEGIN IMMEDIATE` | Low |
| T12 | E/I | Administrator reads files | No admin key path (INV-10) | Very low |
| T13 | I | Revoked recipient kept the key | Key rotation (FR-SHR-07); downloaded copies remain | Medium |
| T14 | T | Malicious file shared | Type allowlist (D-22); hygiene only | Medium |
| T15 | D | Flooding or lockout abuse | Rate limits, 50 MB cap, quotas; 15-min lock | Medium |
| T16 | T/I | SQL injection | Parameterised queries through the ORM (INV-13) | Very low |
| T17 | E | One insider opens a Restricted file | Shamir 2-of-3, single-use grant (FR-APR-01) | Low |
| T18 | T/I | Server serves modified JavaScript | CSP `script-src 'self'`, no CDNs; operator compromise remains | Medium (accepted) |

*Table 7.2: STRIDE analysis of the main threats.*

Residual threats carried into Chapter 8 are key substitution (R-13), leaked links (R-05), retained copies (R-14), malicious content (R-11), audit key compromise (R-07), denial of service (R-12), metadata leakage (R-25) and malicious JavaScript (R-21).

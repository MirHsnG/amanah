# 8 Risk Assessment and Risk Register

## 8.1 Method

Following NIST SP 800-30 [20] and ISO/IEC 27005 [21], likelihood (1 Rare to 5 Almost certain) and impact (1 Negligible to 5 Severe) give score = L × I, banded 1–4 Low, 5–9 Medium, 10–16 High, 20–25 Critical. Inherent risk assumes a conventional upload site with server-held keys and password-only sign-in; residual risk is rated after Amanah's controls. Treatments are Mitigate, Accept, Transfer or Avoid; risks are owned by the System owner (the team).

## 8.2 Risk register (top 10)

| ID | Risk | Inherent L×I | Key controls | Residual L×I |
| --- | --- | --- | --- | --- |
| R-01 | Database/blob breach exposes files | 4×5=20 | Client-side AES-256-GCM, no server keys (INV-01/02) | 4×1=4 |
| R-02 | Database breach exposes passwords | 4×5=20 | PBKDF2 600k, HKDF split, Argon2id (INV-07) | 2×2=4 |
| R-03 | Credential stuffing / guessing | 4×4=16 | Mandatory TOTP, lockout, rate limits | 1×4=4 |
| R-05 | Share link leaked | 4×4=16 | Expiry, limits, one-time, password, revoke | 3×2=6 |
| R-08 | IDOR / broken access control | 4×4=16 | Single access service, 404 on deny (INV-05) | 1×4=4 |
| R-06 | Administrator reads files | 3×5=15 | No admin key path (INV-10) | 1×5=5 |
| R-16 | Secrets leaked from repository | 3×5=15 | Environment-only secrets, startup refusal (NFR-SEC-04) | 1×5=5 |
| R-21 | Modified JavaScript exfiltrates keys | 3×5=15 | Self-hosted assets, strict CSP; accepted residual | 1×5=5 |
| R-04 | Server-side tampering | 3×4=12 | GCM tag and ECDSA manifest checked in browser (INV-06) | 1×4=4 |
| R-07 | Insider alters audit log | 3×4=12 | HMAC chain, key outside DB (INV-09) | 2×3=6 |

*Table 8.1: Top 10 risks by inherent score. All 25 risks are in Appendix B.*

Across all 25 risks, 2 are Critical and 15 High before controls; afterwards none is High or Critical (14 Medium, 11 Low) and the total score falls from 307 to 130. The scores are qualitative team judgements, not measured probabilities.

**Worked example (R-03).** Credential stuffing is Likely (4) with Major impact (4), score 16 High. Mandatory TOTP means a stolen password alone no longer opens an account, and lockout plus rate limits slow guessing, so likelihood falls to Rare (1). Impact stays Major (4) because a full takeover would still expose that user's files: residual 4, Low.

![Figure 8.1: Heat maps](../../deliverables/figures/heatmaps-combined.png)

*Figure 8.1: Risk heat maps before (left) and after (right) controls.*

## 8.3 Accepted risks and monitoring

Accepted residual risks: lost password and recovery key (R-10, a server recovery path would break INV-01), malware scanning (R-11, impossible on ciphertext), sign-up enumeration (R-15, D-09), malicious JavaScript from a compromised server (R-21) and metadata leakage (R-25). Monitoring uses dashboard counters (failed sign-ins, lockouts, integrity failures, canary alerts), audit chain verification with recorded head hashes, dependency audits before each release and a quarterly register review.

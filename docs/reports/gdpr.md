# 10 Privacy and GDPR

The analysis treats Amanah as if operated by an EU controller under the GDPR [24]; the instance uses synthetic data only (INV-15). Personal data processed: name and email (contract), password-derived hashes and TOTP secrets (contract), IP address, user agent and device identifier (legitimate interest in security), audit events (legitimate interest) and encrypted files (contract). Pending accounts are deleted after 24 h, trash after 30 days, expired links 7 days after expiry; audit retention is by export and anchored new chain, because deleting entries would break the chain (D-21). The cookie notice and privacy policy are published on the `/privacy` page.

## 10.1 Data subject rights and privacy by design

| Right / article | Implementation |
| --- | --- |
| Access, portability (Art. 15, 20) | *Export my data*: profile, activity, shares and decrypted files as a ZIP built in the browser (FR-PRV-01) |
| Rectification (Art. 16) | Profile editing in Settings |
| Erasure (Art. 17) | *Delete my account* with password and TOTP; crypto-shredding (FR-PRV-02) |
| Restriction, objection (Art. 18, 21) | Admin account lock; consent settings (FR-PRV-03) |
| By design and default (Art. 25) | Zero-knowledge; metadata stripping on by default; links expire by default; re-sharing off; necessary cookies only |
| Security of processing (Art. 32) | Client-side encryption, mandatory 2FA, tamper-evident log, regular testing (Chapter 11) |

*Table 10.1: GDPR rights and articles mapped to features.*

## 10.2 Crypto-shredding and breaches

Account deletion runs in one transaction: it deletes every wrapped file key addressed to the user, both encrypted copies of the private keys, the user's files with their versions, links and shares, sessions, backup codes, devices, alerts and the user row; `PRAGMA secure_delete=ON` zeroes freed pages and the blobs are then removed (`test_crypto_shred`, AC-09). A backup taken earlier still holds ciphertext, but its keys are wrapped to private keys protected by secrets the operator never held, so it cannot be decrypted. Crypto-shredding supports the right to erasure; account data and metadata are deleted too and logs follow a stated retention period. It is not proof of compliance, which would also need backup rotation and documented legal retention duties. For the same reason a database breach exposes file contents only as ciphertext (Art. 34(3)(a)), while names, emails and IP addresses are exposed and must be assessed for 72-hour notification (Art. 33; policy P7).

| Processing | Risk to individuals | Measures | Residual |
| --- | --- | --- | --- |
| Storing files | Disclosure by breach or insider | Client-side encryption, no operator keys | Low |
| Sharing | Leaked links, retained copies | Expiry, limits, revoke, rotation | Medium |
| Security logging | Excessive monitoring | Minimal fields, no secrets, user can view own log | Low |
| Account deletion | Incomplete erasure | Crypto-shredding, secure delete | Low |

*Table 10.2: DPIA summary (Art. 35).*

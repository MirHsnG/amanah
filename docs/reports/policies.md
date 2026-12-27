# Appendix: Information Security Policies (ISMS)

Nine policies, written as if Amanah were operated by an organisation, form the policy layer of an ISMS aligned with ISO/IEC 27001:2022 [25]. The System owner reviews them annually and after incidents or new design decisions.

| # | Policy | Key rules | Enforced by | Annex A |
| --- | --- | --- | --- | --- |
| P1 | Information security | Server never reads content; recipients verify integrity; one fail-closed decision point; admins get no keys | INV-01/05/06/10/11 | A.5.1, A.5.2, A.5.36 |
| P2 | Access control | Access only by ownership, share, link proof or approval; least privilege (Viewer default); denial looks like absence | `access.py`, INV-03/04, D-12, D-16 | A.5.15, A.5.18, A.8.2, A.8.3 |
| P3 | Authentication | ≥ 12-character passwords, mandatory TOTP, lockout after 5 failures for 15 min, generic errors, session expiry | FR-AUTH-01..10, INV-07/08/12 | A.5.16, A.5.17, A.8.5 |
| P4 | Cryptography and keys | SDS 5 algorithms only; keys generated in browser, memory-only, wrapped for distribution, crypto-shredded | NFR-SEC-01, FR-KEY-03/06, FR-SHR-07 | A.8.24 |
| P5 | Classification | Public, Internal (default), Confidential, Restricted; Restricted needs 2-of-3 approval, no links | FR-FILE-05, FR-APR-01..06 | A.5.12, A.5.13, A.5.14 |
| P6 | Logging and monitoring | Record SDS 9 events, never secrets; HMAC chain; verify weekly; review dashboard daily | INV-09, FR-AUD-01..06, FR-ADM-01 | A.8.15, A.8.16, A.8.17 |
| P7 | Incident response | Triggers: canary, integrity failure, chain break, lockout spike; contain, preserve, eradicate, recover; GDPR notice within 72 h | FR-ADM-02/04, FR-AUD-04 | A.5.24–A.5.28, A.6.8 |
| P8 | Retention and disposal | Pending 24 h, trash 30 days, links 7 days; crypto-shredding; yearly audit export with anchored new chain | FR-PRV-02/05, D-21 | A.8.10, A.5.33, A.5.34 |
| P9 | Secure development | Invariants before code; ORM only; tests, linters and audits per change; reviews; synthetic data | INV-13/15, NFR-SEC-04/06 | A.8.25–A.8.29, A.8.8 |

*Table A.1: Security policies with key rules, enforcement and ISO/IEC 27001:2022 Annex A controls.*

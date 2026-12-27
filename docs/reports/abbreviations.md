# Abbreviations

| Abbreviation | Meaning in plain English |
| --- | --- |
| AAD | Additional authenticated data: labels (such as file and version IDs) that AES-GCM checks but does not encrypt, so a ciphertext cannot be moved to another purpose |
| AC | Acceptance check: a pass/fail test of the finished system defined in the SRS |
| AES | Advanced Encryption Standard: the standard symmetric cipher; Amanah uses 256-bit keys |
| API | Application programming interface: the set of HTTP endpoints the browser calls |
| CBC | Cipher block chaining: an older AES mode that hides patterns but does not detect changes on its own |
| CIA | Confidentiality, integrity, availability: the three basic security goals |
| CSP | Content Security Policy: a browser header that limits which scripts and resources a page may load |
| CSPRNG | Cryptographically secure random number generator: the source of all keys, IVs and tokens |
| CSRF | Cross-site request forgery: a hostile site making the user's browser send an unwanted request |
| DPIA | Data protection impact assessment: the GDPR review of risks to people from a type of processing |
| E2EE | End-to-end encryption: data is encrypted on the sender's device and decrypted only on the recipient's |
| ECB | Electronic codebook: an insecure AES mode that encrypts each block alone and leaks patterns |
| ECDSA | Elliptic Curve Digital Signature Algorithm: signs data so others can check who holds the signing key |
| GCM | Galois/Counter Mode: an AES mode that encrypts and also detects any change to the ciphertext |
| GDPR | General Data Protection Regulation: the EU law on personal data |
| HKDF | HMAC-based key derivation function: splits one secret into several independent keys |
| HMAC | Hash-based message authentication code: a keyed hash that only key holders can compute |
| HTTPS | HTTP over TLS: encrypted web traffic between browser and server |
| IDOR | Insecure direct object reference: reaching another user's data by changing an ID in a request |
| INV | Security invariant: a rule from the SRS that must always hold |
| ISMS | Information security management system: an organisation's set of security policies and processes (ISO/IEC 27001) |
| IV | Initialisation vector: a fresh random value used with each encryption so equal inputs give different outputs |
| KDF | Key derivation function: turns a password or secret into a cryptographic key |
| KEK | Key-encryption key: a key whose only job is to encrypt other keys |
| MFA / 2FA | Multi-factor / two-factor authentication: signing in with something you know plus something you have |
| OAEP | Optimal asymmetric encryption padding: the safe way to use RSA for encryption |
| OPAQUE / SRP | Password-authenticated key exchange protocols that let a server check a password without receiving anything replayable |
| ORM | Object-relational mapper: a library that builds parameterised database queries from code objects |
| OWASP | Open Worldwide Application Security Project: publisher of the Top 10 list of web risks |
| PBKDF2 | Password-Based Key Derivation Function 2: deliberately slow stretching of a password into a key |
| PKCS8 | Standard format for storing a private key |
| PKI | Public key infrastructure: certificate authorities that vouch for who owns a public key |
| RSA | Rivest–Shamir–Adleman: a public-key algorithm; Amanah uses 3072-bit keys to wrap file keys |
| SHA-256 | Secure Hash Algorithm with a 256-bit output: a one-way fingerprint of data |
| SPA | Single-page application: a web app that runs mostly in the browser |
| SPKI | Subject public key info: standard format for storing a public key |
| SQL | Structured Query Language: the language used to query the database |
| STRIDE | Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege: a checklist of threat types |
| TOFU | Trust on first use: accept a contact's key the first time and warn if it ever changes |
| TOTP | Time-based one-time password: six-digit codes from an authenticator app that change every 30 seconds |
| UUID | Universally unique identifier: a random 128-bit ID |
| XSS | Cross-site scripting: injecting script into a page so it runs in other users' browsers |

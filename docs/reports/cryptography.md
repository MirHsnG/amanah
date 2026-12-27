# 6 Cryptography

All formats are fixed by SDS 5 and implemented with Web Crypto in the browser and well-known libraries on the server (NFR-SEC-01); the only home-made primitive is Shamir's Secret Sharing, covered by dedicated tests. The key hierarchy is Figure 4.2. Every AES-GCM operation uses a fresh 12-byte random IV and a 128-bit tag, every HKDF label and AAD string starts with `amanah/v1/` for domain separation, and binary values travel as unpadded base64url.

## 6.1 Primitives

| Primitive | Parameters | Use in Amanah | Where |
| --- | --- | --- | --- |
| AES-256-GCM [12] | 256-bit key, 96-bit IV, 128-bit tag; AAD `file/{file_id}/{version_id}`, `meta/…`, `privkey/{enc,sign,vault}`, `link/{file_id}` | Content, names, private keys, link-wrapped keys | `crypto/aead.ts`, `files.ts` |
| RSA-OAEP-3072 [15] | e = 65537, SHA-256, MGF1-SHA-256; 384-byte output (server checks length) | Wrap file keys and Shamir shares for a recipient | `crypto/wrap.ts` |
| ECDSA P-256 [16] | SHA-256, raw 64-byte `r‖s` | Sign upload manifests | `crypto/sign.ts`, `services/signatures.py` |
| PBKDF2-HMAC-SHA256 [14] | 600 000 iterations, 16-byte salt, 256-bit output | Stretch password and link password | `crypto/kdf.ts`, `links.ts` |
| HKDF-SHA256 [13] | Empty salt, labelled `info` | Split master secret into auth key and KEK; link key and access token | `crypto/kdf.ts` |
| Argon2id [17] | t = 2, m = 19 456 KiB, p = 1 | Server hash of auth key and recovery auth | `services/passwords.py` |
| SHA-256 / HMAC-SHA256 | 256-bit; keys ≥ 32 bytes from the environment | Manifest hashes, fingerprints, token hashes; audit chain, backup codes | browser and server |
| TOTP [10] / Fernet | SHA-1, 6 digits, 30 s; AES-128-CBC + HMAC | Second factor; TOTP secrets at rest | `services/totp.py` |
| Shamir [18] | GF(2^8), polynomial 0x11B, threshold 2 of 3 | Split Restricted file keys among approvers | `crypto/shamir.ts` |

*Table 6.1: Cryptographic primitives and parameters.*

**Rationale.** AES-GCM is the only authenticated cipher in Web Crypto. RSA-OAEP wrapping is a single stateless call, simpler than per-recipient ECDH plus KDF (D-03). PBKDF2 is used because Web Crypto has no memory-hard KDF; Argon2id on the server means a stolen `users` table costs an attacker both functions (D-02). The browser rejects server-supplied KDF parameters weaker than specified, so a malicious server cannot downgrade stretching.

## 6.2 Manifest, integrity and non-repudiation

The AES-GCM tag gives integrity and authenticity only with respect to holders of the file key, and every recipient holds it. Each upload is therefore signed with the uploader's ECDSA key over a manifest of exact bytes (FR-FILE-02):

```
amanah/v1/manifest
{file_id}
{version_id}
{signer_id}
{b64u(SHA-256(content_ct))}
{b64u(SHA-256(meta_ct))}
```

Signing ciphertext hashes lets the server verify too: it rebuilds the manifest with the session user as `signer_id` (INV-04) and rejects mismatches. The recipient's browser repeats the check with the signer's pinned key before decrypting; any failure refuses the save and logs `integrity_failure` (INV-06). A valid signature proves the holder of that private key signed it; linking the key to a person relies on fingerprint verification (trust on first use, D-14). The AAD binds each ciphertext to its file and version, so swapping ciphertexts fails tag verification.

## 6.3 Why GCM, not ECB or CBC

ECB encrypts equal blocks to equal ciphertext, leaking structure (Figure 6.1); CBC hides patterns but provides no integrity and is open to bit-flipping and padding-oracle attacks. Web Crypto's AES-GCM releases no plaintext unless the authentication tag verifies, so a tampered file is never shown or saved. GCM's one hard rule, never repeat an IV under a key, is met by random IVs, one key per file and re-encryption with new IVs on key rotation (INV-02); IVs that are not 12 bytes are rejected.

![Figure 6.1: AES-ECB vs AES-GCM on the same image (Crypto Lab)](../../deliverables/figures/ecb-vs-gcm.png)

*Figure 6.1: AES-ECB versus AES-GCM on the same image (Crypto Lab).*

The Crypto Lab also breaks Caesar (exhaustive search over 26 shifts with chi-squared scoring) and Vigenère (key length by index of coincidence, then per-column Caesar), showing why classical ciphers that preserve language statistics fail and AES with a 2^256 key space does not.

## 6.4 Key lifecycle

Keys are created in the browser from a cryptographically secure random source; private keys are stored only encrypted under the KEK and recovery KEK, and held in memory as non-extractable `CryptoKey` objects (FR-KEY-06). A password change re-encrypts private keys only (FR-KEY-04); revocation can rotate a file key, re-encrypting every version (FR-SHR-07). Destruction is crypto-shredding: deleting every wrapped copy makes the ciphertext permanently unreadable, with `PRAGMA secure_delete=ON` zeroing freed pages (Section 10.2). The main limit is browser trust: the server delivers the JavaScript, so a fully malicious server could ship code that leaks keys (Chapter 13).

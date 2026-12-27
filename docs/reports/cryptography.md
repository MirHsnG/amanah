# 6 Cryptography

This chapter documents the cryptographic design of Amanah. It explains how every key is derived, what each primitive protects, why each algorithm was chosen and where its limits lie. All formats described here are fixed by SDS section 5; the implementation lives in `frontend/src/crypto/` (browser) and `backend/app/services/` (server). The browser uses only the Web Crypto API and the server uses only well-known libraries (`cryptography`, `argon2-cffi`, `pyotp`, `hmac`, `hashlib`), as required by NFR-SEC-01. The single home-made primitive is Shamir's Secret Sharing, which is covered by dedicated tests.

## 6.1 Design goals

The cryptographic design serves one goal: the server stores and enforces, but can never read (INV-01). Four sub-goals follow from it.

1. **Confidentiality against the operator.** Every file is encrypted in the browser under a key that the server never receives (INV-01, INV-02).
2. **Integrity and authenticity against the operator.** A recipient's browser checks both the AES-GCM tag and an ECDSA signature over a manifest before saving any file. AES-GCM releases no plaintext unless its tag verifies, and the signature check detects a file substituted by someone without the signer's private key, so a tampered file is never shown or saved (INV-06).
3. **Authentication without revealing the password.** The server verifies a key derived from the password, never the password itself, and that key is independent of the key that protects the user's private keys (INV-07, D-02). The derived key is still password-equivalent for sign-in step 1 (D-23), so TOTP remains mandatory.
4. **Domain separation.** Every derived key carries a distinct HKDF label and every AES-GCM ciphertext carries an associated-data (AAD) string that binds it to its purpose, so a value produced for one purpose cannot be replayed in another. All labels start with the version prefix `amanah/v1/`.

All binary values travel as unpadded base64url (`b64u`), passwords are normalised with Unicode NFKC before use, and every AES-GCM operation uses a fresh 12-byte random IV and a 128-bit tag (SDS 5).

## 6.2 Key hierarchy

Figure 6.1 shows every key in the system and how it is derived from, or protected by, another. Keys shaded as server-held are the only values that leave the browser; every one of them is either public, a one-way hash, or ciphertext.

```mermaid
flowchart TD
    PW["Password (NFKC)"] -->|"PBKDF2-HMAC-SHA256, 600 000 it., 16-byte salt"| M["Master secret (32 B)"]
    M -->|"HKDF info amanah/v1/auth"| AK["Auth key (32 B)"]
    M -->|"HKDF info amanah/v1/kek"| KEK["KEK (AES-256-GCM, non-extractable)"]
    AK -->|"sent at sign-in"| AH["Server: Argon2id(auth key)"]
    KEK -->|"AES-GCM, AAD amanah/v1/privkey/enc, sign, vault"| PRIV["RSA-OAEP-3072 private key<br/>ECDSA P-256 private key<br/>Vault key (AES-256)"]
    RK["Recovery key (32 random B)"] -->|"HKDF amanah/v1/recovery-auth"| RA["Recovery auth"]
    RK -->|"HKDF amanah/v1/recovery-kek"| RKEK["Recovery KEK"]
    RA --> RAH["Server: Argon2id(recovery auth)"]
    RKEK -->|"second encrypted copy"| PRIV
    PRIV -->|"RSA-OAEP unwrap"| FK["File key (AES-256, one per file per epoch)"]
    PRIV -->|"vault key: AES-GCM"| FN["Folder names"]
    FK -->|"AES-GCM, AAD amanah/v1/file/{file_id}/{version_id}"| CT["File content"]
    FK -->|"AES-GCM, AAD amanah/v1/meta/{file_id}/{version_id}"| META["File name, type, size"]
    LS["Link secret (32 B, URL fragment)"] -->|"concatenated with optional PBKDF2 of link password"| IKM["Link IKM"]
    IKM -->|"HKDF amanah/v1/link-key"| LK["Link key"]
    IKM -->|"HKDF amanah/v1/link-access"| AT["Access token"]
    AT --> ATH["Server: SHA-256(access token)"]
    LK -->|"AES-GCM, AAD amanah/v1/link/{file_id}"| FK
    FK -->|"Shamir 2-of-3 over GF(2^8)"| SH["Approver shares (RSA-wrapped)"]
```

*Figure 6.1: Amanah key hierarchy. Only the Argon2id hashes, SHA-256 access hash, public keys and ciphertexts are stored by the server.*

### 6.2.1 Password branch

At sign-up the browser creates a 16-byte random salt. On every sign-in it fetches the salt and iteration count from `POST /api/auth/prelogin`, then computes (SDS 5.1, `frontend/src/crypto/kdf.ts`):

```
master   = PBKDF2-HMAC-SHA256(NFKC(password), salt, 600 000, 256 bits)
auth_key = HKDF-SHA256(master, salt = "", info = "amanah/v1/auth", 32 bytes)   -> sent to the server
kek      = HKDF-SHA256(master, salt = "", info = "amanah/v1/kek", AES-GCM-256, non-extractable)
```

The server stores only `argon2id(auth_key)` with time cost 2, memory cost 19 456 KiB and parallelism 1 (`backend/app/services/passwords.py`). Because `auth_key` and `kek` are produced by independent HKDF expansions [4], knowledge of `auth_key`, which is exactly what the server sees, gives no information about `kek` (D-02). The KEK is imported as a non-extractable `CryptoKey` and never leaves memory (FR-KEY-06).

The server therefore never receives the password or any key that decrypts data. However, `auth_key` is password-equivalent for sign-in step 1: whoever captures it in transit could replay it to pass that step (D-23). It is stored only as an Argon2id hash, so a database thief cannot reuse the stored value; step 2 still needs a TOTP code; and lockout, rate limits and HTTPS in a real deployment limit capture and replay. A password-authenticated key exchange (OPAQUE or SRP) would remove this replayable secret and is future work.

A crypto review identified that the salt and iteration count come from the server: a malicious server could return `iterations = 1` and make the auth key trivial to brute-force from captured traffic. The browser therefore refuses any parameters weaker than the specification (iterations below 600 000 or above 2 000 000, or a salt that is not 16 bytes) with a `weak_kdf` error. This is tested by the Vitest case "FR-AUTH-01: browser refuses weak KDF parameters from the server".

For unknown emails the pre-login endpoint returns a stable fake salt `HMAC-SHA256(SECRET_KEY, "fake-salt|" + email)[:16]`, so the response does not reveal whether an account exists (INV-12; `tests/test_auth.py::test_generic_errors_and_fake_salt`).

### 6.2.2 Recovery branch

The recovery key is 32 random bytes shown once at sign-up as 52 Crockford base32 characters in groups of four (SDS 5.2). Two HKDF expansions give `recovery_auth`, stored as an Argon2id hash, and `recovery_kek`, which encrypts a second copy of each private key (FR-KEY-03). Recovery (FR-AUTH-10) therefore requires the recovery key *and* a TOTP or backup code, after which the browser re-encrypts the private keys under a new password-derived KEK; files are not re-encrypted (FR-KEY-04).

### 6.2.3 User key pairs and vault key

At sign-up each browser generates an RSA-OAEP 3072-bit encryption pair (e = 65537, SHA-256), an ECDSA P-256 signing pair and a random AES-256 vault key (SDS 5.3, `frontend/src/crypto/keys.ts`). Public keys are stored as SPKI. Each private key is stored twice, encrypted as `{iv, ct}` under the KEK and under the recovery KEK, with AAD `amanah/v1/privkey/enc`, `/sign` or `/vault`. After unlocking, private keys are imported as non-extractable `CryptoKey` objects held only in `VaultContext` (`frontend/src/vault/VaultContext.tsx`); they are never written to localStorage, sessionStorage or IndexedDB (FR-KEY-06).

The key fingerprint is `SHA-256(spki_enc || spki_sign)`, truncated to 20 bytes and shown as ten groups of four hexadecimal digits (FR-KEY-05). The sharer's browser pins a contact's fingerprint on first share and warns if it ever changes (trust on first use, D-14).

### 6.2.4 File branch

Each file has its own random 256-bit file key per key epoch (INV-02, D-04). Content and metadata are encrypted separately (SDS 5.4, `frontend/src/crypto/files.ts`):

```
content_ct = AES-GCM(file_key, iv_c, plaintext, AAD = "amanah/v1/file/{file_id}/{version_id}")
meta_ct    = AES-GCM(file_key, iv_m, {"name","type","size"}, AAD = "amanah/v1/meta/{file_id}/{version_id}")
```

File and version identifiers are UUIDv4 values created in the browser because they must appear in the AAD before upload (D-13). The AAD makes ciphertexts non-transferable: moving version A's ciphertext into version B's slot causes tag verification to fail. The file key is wrapped for the owner, and later for each recipient, with RSA-OAEP-SHA256 under the recipient's public key, producing 384 bytes (FR-SHR-02). The server rejects any wrapped key that does not decode to exactly 384 bytes (`tests/test_sharing.py::test_share_validation`).

### 6.2.5 Link branch

A share link carries a 32-byte secret in the URL fragment, `/s/{id}#k=...`, which browsers do not send to servers (FR-LNK-02, SDS 5.7):

```
pw_part      = has_password ? PBKDF2-SHA256(NFKC(password), link_salt, 600 000, 256 bits) : empty
ikm          = link_secret || pw_part
link_key     = HKDF-SHA256(ikm, info = "amanah/v1/link-key",    AES-GCM-256)
access_token = HKDF-SHA256(ikm, info = "amanah/v1/link-access", 32 bytes)
wrapped      = AES-GCM(link_key, file_key, AAD = "amanah/v1/link/{file_id}")
```

The server stores `wrapped`, the IV, the link salt and `SHA-256(access_token)`. Before returning anything or counting a download it compares hashes in constant time (`hmac.compare_digest`). The visitor thus proves possession of the secret and password without revealing either. For Quick Share the fragment carries the file key itself and the access token is `HKDF(file_key, "amanah/v1/quick-access")` (FR-LNK-06). The end-to-end test `FR-LNK-01..03: password share link opened by a visitor` asserts that the fragment value never appears in any request URL or body.

### 6.2.6 Approval branch

For Restricted files the browser splits the file key with Shamir's Secret Sharing (threshold 2 of 3) and wraps one share for each approver with RSA-OAEP (FR-APR-01, SDS 5.8). On approval an approver's browser unwraps its share and re-wraps it for the requester; two shares reconstruct the key in the requester's browser. No single approver, and not the server, can recover the key alone.

## 6.3 Primitives

Table 6.1 lists each primitive, its parameters and where it appears, together with the course week it illustrates.

| Primitive | Purpose in Amanah | Parameters | Where used | Week |
| --- | --- | --- | --- | --- |
| AES-256-GCM | Confidentiality and integrity of file content, metadata, private keys, folder names, link-wrapped keys | 256-bit key, fresh 12-byte random IV, 128-bit tag, AAD per purpose | `crypto/aead.ts`, `files.ts`, `keys.ts`, `links.ts` | 4 |
| RSA-OAEP-3072 | Wrap file keys and Shamir shares for a recipient | 3072-bit modulus, e = 65537, SHA-256, MGF1-SHA-256; 384-byte output | `crypto/wrap.ts`; server checks length | 5 |
| ECDSA P-256 | Sign upload manifests (authenticity, non-repudiation) | Curve P-256, SHA-256, raw 64-byte `r‖s` | `crypto/sign.ts`; server verify in `services/signatures.py` | 5–6 |
| SHA-256 | Ciphertext hashes in manifests, fingerprints, token and access-hash storage | 256-bit output | browser and server | 6 |
| PBKDF2-HMAC-SHA256 | Stretch the password (and link password) into a master secret | 600 000 iterations, 16-byte salt, 256-bit output | `crypto/kdf.ts`, `links.ts` | 6–7 |
| HKDF-SHA256 | Split one secret into independent keys (domain separation) | Empty salt, labelled `info`, 32-byte or AES-256 output | `crypto/kdf.ts`, `links.ts` | 6 |
| Argon2id | Slow, memory-hard hash of the auth key and recovery auth on the server | t = 2, m = 19 456 KiB, p = 1 | `services/passwords.py` | 7 |
| HMAC-SHA256 | Audit hash chain, backup-code storage, fake salts | Keys `AMANAH_AUDIT_KEY` / `AMANAH_SECRET_KEY` (≥ 32 bytes, distinct) | `services/audit.py`, `services/totp.py` | 6 |
| TOTP (RFC 6238) | Mandatory second factor | SHA-1, 6 digits, 30 s step, window ±1, replay guard on step | `services/totp.py` (`pyotp`) | 7 |
| Fernet | Encrypt TOTP secrets at rest on the server | AES-128-CBC + HMAC-SHA256 (encrypt-then-MAC) | `services/totp.py` with `AMANAH_TOTP_KEY` | 4 |
| Shamir's Secret Sharing | Split a Restricted file key among 3 approvers | GF(2^8), polynomial 0x11B, threshold 2, x = 1, 2, 3 | `crypto/shamir.ts` (Python twin in tests) | 8 |
| CSPRNG | All keys, IVs, salts, tokens, identifiers | `crypto.getRandomValues`, `secrets.token_bytes` | browser and server | 4 |

*Table 6.1: Cryptographic primitives, parameters and placement.*

**Choice rationale.** AES-GCM is the only authenticated cipher in Web Crypto and provides confidentiality and integrity in one pass [3]. RSA-OAEP [6] was chosen for wrapping because it is a single, stateless call in Web Crypto and maps directly to the asymmetric cryptography week; an ECDH-based scheme would need an extra key-agreement and KDF step per recipient (D-03). ECDSA P-256 [7] keeps signatures to 64 bytes and verifies quickly on both sides. PBKDF2 [5] is used in the browser because Web Crypto offers no memory-hard KDF; Argon2id [9] is layered on the server so that a stolen `users` table costs an attacker both functions (D-02). Fernet protects TOTP secrets, which the server must be able to read, so a server-held key is appropriate there; unlike the CBC misuse discussed in section 6.4, Fernet authenticates its ciphertext with HMAC before decryption.

**Shamir over GF(2^8).** Shamir's scheme [15] is applied to the 32-byte key byte by byte. For each byte *s* a random coefficient *a* is drawn and the share for *x* is `s ⊕ a·x` computed in GF(2^8) with the AES reduction polynomial x^8 + x^4 + x^3 + x + 1. Any two points determine the line and thus *s* by Lagrange interpolation at x = 0; a single point is consistent with every possible *s*, so one share reveals nothing. The Vitest suite checks that any two of three shares reconstruct, that a single share leaves all secrets equally likely (on a small field), and round-trips 1 000 random keys; `tests/test_restricted.py::test_python_shamir_twin` checks that a Python implementation agrees byte for byte.

## 6.4 Why GCM and not ECB or CBC

ECB encrypts each 16-byte block independently, so identical plaintext blocks give identical ciphertext blocks and the structure of the data remains visible. The Crypto Lab demonstrates this on an image (FR-LAB-02). Web Crypto deliberately omits ECB, so the lab emulates it for teaching purposes only: each block is encrypted alone with AES-CBC and an all-zero IV, which yields exactly AES(key, block) for a single block (`aesEcbEncryptBlocks` in `crypto/classical.ts`). The same image encrypted with AES-GCM is indistinguishable from noise.

![Figure 6.2: AES-ECB vs AES-GCM on the same image (Crypto Lab)](../../deliverables/figures/ecb-vs-gcm.png)

*Figure 6.2: AES-ECB versus AES-GCM on the same image (Crypto Lab). The outline survives ECB encryption; GCM output shows no structure.*

CBC hides patterns but, on its own, provides no integrity: an attacker can flip bits in one block and cause predictable changes in the next, and padding-oracle attacks recover plaintext from error behaviour. Adding a MAC fixes this, but requires two keys and careful encrypt-then-MAC composition. GCM provides both properties in one standard mode, and its associated data lets Amanah bind each ciphertext to its identifiers without encrypting them.

GCM has one hard requirement: an IV must never repeat under the same key, otherwise the authentication key and the XOR of two plaintexts are exposed. Amanah generates a fresh 96-bit random IV on every encryption (INV-02); with one key per file and at most a handful of encryptions per key, the collision probability is negligible. Key rotation (FR-SHR-07) re-encrypts every version with new IVs under a new key. A crypto review added strict IV enforcement on decryption: any IV that is not exactly 12 bytes is rejected before Web Crypto is called (Vitest "INV-02: decrypt rejects a non-12-byte IV and a tampered tag"), and the server schema `Iv` in `backend/app/schemas/common.py` accepts only base64url strings that decode to 12 bytes.

## 6.5 Classical ciphers and how the lab breaks them

The public Crypto Lab (`/crypto-lab`, `frontend/src/crypto/classical.ts`) implements Caesar and Vigenère ciphers and breaks them in the browser (FR-LAB-02).

- **Caesar.** The key space has only 26 shifts. The lab tries every shift and scores each candidate with the chi-squared distance between its letter counts and standard English letter frequencies; the lowest score is almost always the plaintext. This is exhaustive key search combined with frequency analysis.
- **Vigenère.** The lab first estimates the key length: for each candidate length *L* from 1 to 12 it splits the ciphertext into *L* columns and averages the index of coincidence of the columns. English text has an index of about 0.066, random text about 0.038, so the correct length (and its multiples) stands out; the smallest length within 90% of the best is chosen. Each column is then a Caesar cipher and is broken by the chi-squared method above, yielding the key.

Both attacks succeed because classical ciphers preserve the statistical structure of the language and have small key spaces. AES-256 resists them because it is designed so that output is computationally indistinguishable from random for any key, the key space of 2^256 rules out exhaustive search, and each block's output depends on every key bit and plaintext bit (diffusion and confusion). The lab's SHA-256 avalanche demonstration makes the same point for hashing: one changed input bit flips about half of the output bits.

## 6.6 Integrity, authenticity and non-repudiation

Three distinct properties are often conflated:

- **Integrity**: the data has not changed. A SHA-256 hash detects accidental change, but anyone who can modify the data can also recompute an unkeyed hash.
- **Authenticity**: the data came from a known party. The AES-GCM tag provides integrity and authenticity with respect to holders of the file key: only someone with the key can produce a valid ciphertext. However, every recipient holds the same file key, so a recipient (or a server colluding with one) could forge a file that decrypts correctly.
- **Non-repudiation**: a third party can be convinced who produced the data. This requires a signature under a private key that only the signer holds. Strictly, a valid signature proves that the holder of that private key signed; linking the key to a person relies on the fingerprint check and trust on first use (D-14).

Amanah therefore signs every upload with the uploader's ECDSA key over a manifest of exact bytes (SDS 5.6, FR-FILE-02):

```
amanah/v1/manifest
{file_id}
{version_id}
{signer_id}
{b64u(SHA-256(content_ct))}
{b64u(SHA-256(meta_ct))}
```

The manifest is UTF-8 with lines separated by a single newline. The signature is ECDSA-P256-SHA256 over these bytes, output as raw 64-byte `r‖s`. Signing ciphertext hashes rather than plaintext allows the server to verify the signature too: on upload `services/signatures.py` recomputes both hashes from the received bytes, rebuilds the manifest with the session user as `signer_id` (INV-04), converts `r‖s` to DER and verifies with the user's stored public key. A mismatch returns `bad_signature` and is audited (`tests/test_files.py::test_upload_with_bad_signature_rejected`). On download the recipient's browser repeats the computation with the signer's public key, checked against the pinned fingerprint, and only then decrypts and saves. Any failure refuses the save, shows a red integrity warning and reports an `integrity_failure` event (FR-FILE-07, INV-06). After decryption the browser also re-runs the file-type allowlist check (FR-FILE-08, D-22). Renaming produces a new `meta_ct`, so the renamer re-signs (`tests/test_files.py::test_rename_resigned`).

The two layers complement each other. The Attack Lab "Ciphertext tampering" card flips a byte of a stored blob: the hash in the manifest no longer matches, and AES-GCM releases no plaintext because the tag does not verify. The "Forged sender" card replaces a signature with one made by a different user's key, simulating a malicious database: the ciphertext is intact but the signature does not verify against the owner's key, so the file is shown as "Unverified sender" and the download is refused. Known-answer vectors shared between Python and TypeScript (`backend/tests/fixtures/vectors.json`, checked by `tests/test_formats.py::test_manifest_signature_fingerprint` and Vitest "FR-FILE-02: manifest bytes and a Python signature verify") ensure both sides build identical manifest bytes (T-FMT).

## 6.7 Key lifecycle

| Phase | User key pairs and vault key | File keys | Link secrets | Server secrets |
| --- | --- | --- | --- | --- |
| Generation | Browser, Web Crypto, at sign-up | Browser, 32 random bytes per file per epoch | Browser, 32 random bytes per link | `amanah init-env`, `secrets` module |
| Storage | Server: AES-GCM ciphertext under KEK and recovery KEK; browser: non-extractable `CryptoKey` in memory only | Server: RSA-OAEP-wrapped per user, AES-GCM-wrapped per link, Shamir shares wrapped per approver | URL fragment only; server stores SHA-256 of the derived access token | `backend/.env` only; app refuses to start if missing, short or equal (NFR-SEC-04) |
| Use | Unwrap file keys, sign manifests, decrypt folder names | Encrypt and decrypt content and metadata | Derive link key and access token | Audit HMAC, fake salts, backup-code pepper, TOTP secret encryption |
| Rotation | Password change re-encrypts private keys only (FR-KEY-04); recovery key can be regenerated (FR-KEY-07) | Key rotation on revoke re-encrypts every version with a new key and new IVs and revokes links (FR-SHR-07, D-20) | New link per share; revoke or extend | Manual; audit-key change starts a new anchored chain (D-21) |
| Destruction | Crypto-shredding deletes both encrypted copies (FR-PRV-02); memory cleared on sign-out or idle lock | Deleting all wrapped copies makes ciphertext permanently unreadable; `PRAGMA secure_delete` zeroes freed database pages | Expiry, download limits, one-time use, revoke | Operator procedure |

*Table 6.2: Key lifecycle.*

Destruction deserves emphasis. Because each file key exists on the server only in wrapped form, deleting every wrapped copy is equivalent to destroying the plaintext, even where ciphertext persists in backups. This crypto-shredding underpins account deletion and is analysed for GDPR purposes in Chapter 10. A security review found that SQLite left deleted wrapped keys in free pages of the database file; `PRAGMA secure_delete=ON` in `backend/app/db.py` now overwrites freed pages, verified by `tests/test_review_fixes.py::test_shredded_keys_leave_no_residue_in_db_file`.

## 6.8 Limitations

**Browser trust.** The fundamental limit of web-based end-to-end encryption is that the server delivers the JavaScript that performs the encryption. A fully malicious server could ship modified code that sends passwords or keys elsewhere, and a user would have no practical way to notice. The CSP permits scripts only from the application's own origin, there are no third-party CDNs, and the frontend is a single static build; these measures block injected or third-party code but not a malicious origin. Production systems reduce this risk with Subresource Integrity, signed desktop apps or browser extensions, reproducible builds and independent audits.

**Offline guessing floor.** An attacker with a database copy can test a password guess by running PBKDF2 (600 000 iterations) and HKDF and attempting one AES-GCM decryption of a private key, bypassing the server-side Argon2id. This follows current OWASP guidance for PBKDF2-HMAC-SHA256 [59] but is not memory-hard; the 12-character minimum and zxcvbn score of at least 3 (FR-AUTH-01) are the main defence.

**Other limits**, discussed in Chapter 13: the auth key is password-equivalent for sign-in step 1 (Section 6.2.1, D-23); link fragments can leak through browser history, extensions, a compromised device or malicious JavaScript; trust on first use protects only after the first contact (D-14); revocation cannot recall copies already downloaded (FR-SHR-07); the server sees sizes, timestamps and the sharing graph; and one-shot encryption limits files to 50 MB (D-07).

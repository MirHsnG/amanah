# Amanah: presentation speaking notes

CS-484 Information Security · 10-minute talk (target 9:10, hard limit 10:00) · GitHub: https://github.com/MirHsnG/amanah

**Hasan Anser presents slides 1–10 (about 4 min 55 s). Muhammad Abdullah Masood presents slides 11–18 (about 4 min 15 s).**

How to use these notes: each slide has its own section. **Say** is the script, in bold: say it in your own words, but keep the meaning and the precise wording of the security claims. **Explanation** is the background you need to understand the slide and answer questions. **Technical terms** explains every term on the slide in plain English. Timings are targets; the "ends at" time tells you whether you are on schedule.

---

## Slide 1 · Title · Hasan · 15 s (ends at 0:15)

**Say:**

**"Good morning. I am Hasan Anser and this is Muhammad Abdullah Masood. Our project is Amanah, an Arabic word meaning 'a trust held in safe keeping'. Amanah is a file sharing web application where even our own server cannot read your files."**

**Explanation:** Introduce both names, the project name and its meaning, and the one-sentence idea. Do not explain any technology yet; the next slides do that. Point once at the tagline "Your files, held in trust".

**Technical terms:**
- **Zero-knowledge (secure file sharing):** the service provider knows nothing about the content it stores. The server only ever holds encrypted data and has no key that can decrypt it.
- **Web application:** a program used through a web browser (here: a React front end in the browser and a Python FastAPI server).

---

## Slide 2 · Why it matters · Hasan · 35 s (ends at 0:50)

**Say:**

**"Three real incidents shaped our design. In 2012 Dropbox lost about 68 million email addresses and password hashes: credential security matters. In 2022 researchers at ETH Zurich broke MEGA's end-to-end encryption: the cryptography must be implemented correctly. And Firefox Send, Mozilla's encrypted sharing service, was taken offline in 2020 after it was abused for malware and phishing: encrypted sharing still carries abuse risk. On the right is who can attack a file sharing system, and what each attacker is after."**

**Explanation:** Read only the lesson of each case, not the whole story. The table on the right is the attacker-by-asset grid from our threat model: rows are attackers, columns are what they want, a dot means "this attacker can realistically target this asset". The most powerful attacker is a compromised server, which can reach everything; that is exactly the attacker zero-knowledge design is built for. Details and references are in the report, chapter 2.

**Technical terms:**
- **Breach:** an incident where an attacker obtains data they should not have.
- **Password hash:** a one-way scrambled version of a password that a site stores instead of the password. A good hash (slow, salted) makes guessing the original very expensive; a weak or leaked hash lets attackers try guesses offline.
- **End-to-end encryption (E2EE):** data is encrypted on the sender's device and only decrypted on the recipient's device, so anyone in between (including the provider) sees only ciphertext.
- **Malware / phishing:** malicious software, and fake messages that trick people into revealing secrets or opening harmful files.
- **Attacker types:** *internet outsider* (anyone online), *database thief* (has a copy of the database), *curious admin* (a legitimate administrator who looks where they should not), *network attacker* (can watch or change traffic), *malicious recipient* (someone you shared with who misbehaves), *compromised server* (an attacker fully controls the server).
- **Keys / Login / Session / Logs (grid columns):** encryption keys, login credentials, logged-in sessions, and the audit log.

---

## Slide 3 · The problem: providers hold the keys · Hasan · 25 s (ends at 1:15)

**Say:**

**"The core problem: most cloud storage encrypts your files, but the provider keeps the keys, so the provider can read them. Some products offer end-to-end encryption, often only on certain plans. Our comparison shows two gaps: only one of these products documents signed files, and none makes two-factor login mandatory. Amanah combines end-to-end encryption by default, signed and verified uploads, mandatory two-factor login and a tamper-evident activity log."**

**Explanation:** Do not read the table cell by cell; point at the two columns that matter: "Signed files" (only Proton Drive documents it) and "2FA" (optional everywhere else). Every cell comes from the vendor's own documentation, accessed 27 December 2026; "Not documented" means we could not find it in official documentation, not that the feature definitely does not exist. Amanah does not claim to be better than commercial products; it is a course project that makes each security property explicit and tests it. The privacy comparison is in appendix A.

**Technical terms:**
- **Server-side encryption:** the provider encrypts files on its own servers with keys it holds; it protects against stolen disks but not against the provider.
- **E2EE by default:** end-to-end encryption is on for every file without paying for a special plan or turning it on.
- **Signed files:** each upload carries a digital signature so the recipient can check who uploaded it and that it was not changed.
- **2FA (two-factor authentication):** login needs a second proof besides the password, here a six-digit code from an authenticator app. *Optional* means users may switch it on; *mandatory* means no account works without it.
- **Limited links:** share links that expire, allow only a number of downloads, or work only once.
- **Activity / hash-chained log:** a record of security events; *hash-chained* means each entry is cryptographically linked to the previous one so edits can be detected.

---

## Slide 4 · Architecture · Hasan · 30 s (ends at 1:45)

**Say:**

**"Amanah has three parts. The browser does all file cryptography with the built-in Web Crypto API and keeps keys only in memory. The FastAPI server handles login, permissions, rate limits and the audit chain. Storage holds accounts, wrapped keys and encrypted metadata in SQLite, and the files themselves as ciphertext with random names. The key point is the arrow: no plaintext and no decryption key ever crosses it."**

**Explanation:** Follow the picture left to right. Stress that the server is not trusted with content but is trusted to enforce rules: it checks who may download what, slows down attackers and records events. It also verifies what it can without keys, for example upload signatures. In the other direction, the browser does not blindly trust the server either: it verifies signatures and checks recipients' key fingerprints. "The browser encrypts, the server stores and enforces, and neither trusts the other blindly."

**Technical terms:**
- **Browser / React UI:** the user interface, written in the React JavaScript framework, running in the user's browser.
- **Web Crypto API:** cryptography built into every modern browser (encryption, signatures, key derivation), implemented natively rather than in our own code.
- **Keys in memory only:** unlocked keys exist only while the page is open; they are never written to the browser's storage, so closing the tab or idling locks them away.
- **FastAPI:** a Python web framework used for our server (the API the browser talks to).
- **Permissions / one access service:** a single module on the server decides every "may this user do this?" question; if the answer is no, the server replies "not found" so it does not even confirm the file exists.
- **Rate limits:** caps on how many requests a client may make per minute or hour, to slow guessing and flooding.
- **Audit chain:** the security event log, linked with HMACs so tampering is detectable.
- **SQLite:** a small file-based database; it stores accounts, wrapped keys and encrypted metadata.
- **Ciphertext:** encrypted data; unreadable without the key. **Plaintext** is the readable original.
- **Wrapped key:** a file key that has been encrypted ("locked") with someone's public key so only they can unlock it.
- **Auth key:** a value derived from the password that proves the user knows the password, without sending the password itself.

---

## Slide 5 · User journey · Hasan · 25 s (ends at 2:10)

**Say:**

**"Here is what each type of user can do. Without an account, anyone can use Quick Share from the landing page, open a share link, or try the Crypto Lab. Signing up generates the user's keys in the browser, shows a recovery key once, and requires two-factor setup before the account works. Signed-in users manage files, sharing, approvals, activity, security settings and privacy. Administrators manage accounts and the audit log and run the Attack Lab, but they hold no file keys."**

**Explanation:** Three zones: free, signed in, admin. Mention that sign-up is where keys are created: the server never generates or sees a user's private keys. The admin area is deliberately powerless over content: an admin who opens a user's file gets "Encrypted, no key available to admin".

**Technical terms:**
- **Quick Share:** anonymous one-file sharing without an account (up to 10 MB, 7 days, 10 downloads); the key travels inside the link.
- **Share link:** a link that lets anyone holding it download one file, within its expiry and download limits.
- **Crypto Lab:** an educational page that shows Caesar and Vigenère ciphers being broken, AES-ECB leaking an image's outline, and SHA-256 hashing.
- **Recovery key:** a long random code shown once at sign-up; it can unlock the account if the password is forgotten.
- **Approvals 2-of-3:** for Restricted files, two of three chosen approvers must agree before someone else can open the file once.
- **Security Center:** the page with sessions, password change, two-factor reset, recovery key and the user's key fingerprint.
- **Attack Lab:** an admin page (demo mode only) that runs real attacks against the system to show the defences.

---

## Slide 6 · The key hierarchy · Hasan · 25 s (ends at 2:35)

**Say:**

**"This is how all our keys connect. The password plus a random salt goes through PBKDF2, which is deliberately slow, and then HKDF splits the result into two unrelated keys. The auth key goes to the server and is stored only as an Argon2id hash. The key-encryption key, the KEK, never leaves the browser: it unlocks the user's private keys, and those unlock each file's own key, which decrypts the file. A recovery key can also unlock the private keys, and a link secret unlocks a single file key."**

**Explanation:** Trace the arrows with your hand from left to right. The important idea is the split: what the server receives (auth key) is mathematically unrelated to what decrypts data (KEK), so even a server that stores everything it receives cannot decrypt files. Every file has its own key, so sharing one file never exposes another.

**Technical terms:**
- **Salt:** random bytes unique to each user, mixed into the password before stretching, so two people with the same password get different keys and precomputed guess tables are useless.
- **PBKDF2 (Password-Based Key Derivation Function 2):** repeats a hash 600,000 times to turn a password into key material; the repetition makes each password guess slow and expensive for an attacker.
- **HKDF (HMAC-based Key Derivation Function):** a fast, standard way to derive several independent keys from one secret; knowing one output reveals nothing about the others.
- **Auth key:** the HKDF output sent to the server to log in.
- **Argon2id:** a modern password-hashing function that is slow and memory-hard; the server stores only Argon2id(auth key), so a stolen database does not reveal it.
- **KEK (key-encryption key):** the HKDF output that stays in the browser and encrypts the user's private keys.
- **Private keys:** the user's secret RSA key (to unwrap file keys) and ECDSA key (to sign uploads); stored on the server only encrypted under the KEK.
- **File key:** a random 256-bit AES key unique to each file.
- **AES-GCM:** the encryption algorithm used for files (explained on the next slide).
- **Link secret (#):** a random secret placed after the "#" in a share link; it unlocks that link's copy of one file key.

---

## Slide 7 · One job per algorithm · Hasan · 25 s (ends at 3:00)

**Say:**

**"Each algorithm has exactly one job. AES-256-GCM encrypts files and detects any change. RSA-OAEP locks a file key for one recipient. ECDSA signs uploads, and the recipient verifies them. PBKDF2 and HKDF turn a password into two independent keys. Argon2id hardens the login hash the server stores. And Shamir's Secret Sharing splits a key so that two people must cooperate."**

**Explanation:** Read the right column while pointing at each row. These are all standard, widely reviewed algorithms used through the browser's Web Crypto API and well-known Python libraries; the only primitive we implemented ourselves is Shamir's scheme, which has dedicated tests. Parameters: AES 256-bit keys, RSA 3072-bit keys, ECDSA curve P-256, PBKDF2 600,000 iterations.

**Technical terms:**
- **AES-256-GCM:** AES is the standard symmetric cipher (same key encrypts and decrypts); 256 is the key length in bits; GCM (Galois/Counter Mode) also produces an authentication tag, so any modification of the ciphertext is detected and no plaintext is released.
- **RSA-OAEP-3072:** RSA is public-key encryption (anyone can encrypt with the public key, only the private key decrypts); OAEP is the safe padding scheme; 3072 is the key size in bits. We use it to "wrap" file keys for recipients.
- **ECDSA P-256:** the Elliptic Curve Digital Signature Algorithm on the standard P-256 curve; the private key signs, the public key verifies.
- **PBKDF2 + HKDF:** see slide 6: slow stretching of the password, then splitting into independent keys.
- **Argon2id:** slow, memory-hard password hash used on the server side.
- **Shamir 2-of-3 (Shamir's Secret Sharing):** a method that splits a secret into three shares so that any two reconstruct it, while one share alone reveals nothing.
- **Symmetric vs public-key cryptography:** symmetric uses one shared key (fast, for files); public-key uses a key pair (slower, used to exchange or protect the symmetric keys).

---

## Slide 8 · Signing in without revealing the password · Hasan · 35 s (ends at 3:35)

**Say:**

**"How do you log in if the server never sees your password? Every user has a random salt; PBKDF2 makes guessing slow; HKDF splits the result into an auth key and a key-encryption key. The server stores only an Argon2id hash of the auth key, and the private keys are encrypted under the KEK. The second step is a six-digit TOTP code, which is mandatory for everyone. One honest limit: the auth key itself is password-equivalent for the first step, so anyone who captured it could pass step one, but not step two. A protocol like OPAQUE would remove this, and it is future work."**

**Explanation:** This is the most likely examiner question, so say the honest limit clearly. The server never receives the password or any key that can decrypt data. What it receives, the auth key, works like a password for sign-in step 1 (decision D-23), but it is stored only as an Argon2id hash, so a database thief cannot use the stored value; capturing the auth key in transit would require breaking HTTPS in a real deployment, and the attacker would still need the TOTP code. Lockout: five wrong attempts lock the account for 15 minutes.

**Technical terms:**
- **Random per-user salt:** see slide 6.
- **TOTP (Time-based One-Time Password):** the six-digit code from an authenticator app (Google or Microsoft Authenticator). It changes every 30 seconds and is computed from a secret shared at setup and the current time (RFC 6238). We also reject reuse of a code.
- **Password-equivalent:** a value that, if stolen, lets someone log in as if they knew the password (here: only for step 1).
- **OPAQUE / SRP:** password-authenticated key exchange protocols where the server never learns anything password-equivalent; listed as future work.
- **Lockout:** temporary blocking of an account after repeated failures, to slow guessing.
- **HTTPS:** encrypted web traffic (TLS), which protects data in transit in a real deployment.

---

## Slide 9 · Sharing = locking a copy of the file key · Hasan · 30 s (ends at 4:05)

**Say:**

**"Sharing never re-uploads the file. Alice's browser takes the file key and locks a copy with Bob's public key; only Bob's private key can unlock it. Before the first share, Alice compares Bob's key fingerprint, and her browser remembers it, so a swapped key is noticed. Alice's signing key is stored encrypted under her KEK, so only her unlocked browser can sign. On the right: the browser checks file types against an allowlist, using the file's first bytes, before encryption and after decryption. That is hygiene, not malware protection."**

**Explanation:** The server only stores the wrapped key and cannot unwrap it. The fingerprint check protects against a malicious server handing Alice a fake "Bob" key (a man-in-the-middle attack); it works like WhatsApp or Signal safety numbers and relies on users actually comparing it, which we list as a limitation. File types: only listed types are accepted (documents, images, audio/video, zip), and executables, scripts and macro-enabled Office files are refused even if renamed. The server cannot scan files because it only sees ciphertext.

**Technical terms:**
- **Wrap / unwrap:** encrypt a key with another key (here RSA-OAEP with the recipient's public key) / decrypt it again with the private key.
- **Public key / private key:** a key pair; the public key can be shared with everyone, the private key stays secret with its owner.
- **Fingerprint:** a short hash of a user's public keys, shown as groups of hex characters, that two people can compare out of band to confirm a key is genuine.
- **Pinned (trust on first use, TOFU):** the browser stores the fingerprint the first time and warns if it ever changes.
- **Man-in-the-middle (MITM):** an attacker who secretly replaces or relays messages between two parties, for example by handing out a fake public key.
- **Signing key:** the ECDSA private key used to sign uploads.
- **Allowlist:** only explicitly approved file types are accepted (the opposite, a blocklist, refuses only known-bad types and fails open).
- **First bytes / file signature ("magic bytes"):** most file formats start with fixed bytes (a PDF starts with "%PDF-"), which reveal the real type regardless of the file name.
- **Macro-enabled Office files:** Word/Excel/PowerPoint files that can contain executable macros (.docm, .xlsm, .pptm).

---

## Slide 10 · Four ways to share Transcript.pdf · Hasan · 50 s (ends at 4:55)

**Say:**

**"Let us follow one file, Transcript.pdf, through the four options. One: share with a registered user as viewer or editor, with an optional expiry and download limit; it appears in their 'Shared with me', and if Alice revokes it she can rotate the key. Two: a share link, with an expiry up to 30 days, a download limit, one-time use and an optional password, sent through any messaging app. Three: Quick Share, with no account at all, up to 10 megabytes, 7 days and 10 downloads. Four: if the file is Restricted, nobody can open it directly: a requester asks, two of three approvers agree, and the requester gets one download within 24 hours. Now Abdullah will show it working."**

**Explanation:** Speak, do not read the table. Key rotation means the owner's browser re-encrypts every version of the file under a brand-new key and re-wraps it only for the people still allowed, so a revoked user's old key no longer opens future content; a copy they already downloaded cannot be recalled. For share links, the decryption key sits after the "#" in the URL, which browsers do not send to the server. Restricted uses Shamir's Secret Sharing: each approver holds one share of the file key, and approving re-wraps that share for the requester after checking the requester's fingerprint.

**Technical terms:**
- **Viewer / Editor:** a viewer can download; an editor can also upload new versions.
- **Revoke:** remove someone's access (their wrapped key is deleted immediately).
- **Key rotation:** replacing a file's key with a new one and re-encrypting all versions, so old keys stop working for the current data.
- **One-time link:** a link that stops working after the first download.
- **URL fragment (#):** the part of a link after "#"; browsers keep it locally and do not send it in requests, so the server never logs it (it can still leak through browser history, extensions or a compromised device).
- **Restricted classification:** the highest of four levels (Public, Internal, Confidential, Restricted); no links and no direct shares.
- **Grant:** the one-time permission a requester receives after two approvals (single download, 24 hours).

---

## Slide 11 · Demo: encrypt, share, tamper, detect · Abdullah · 60 s (ends at 5:55)

**Say (while the clip plays, one line per scene):**

**"Thank you, Hasan. This clip is the live system. Alice uploads Transcript.pdf with the 'Under the hood' panel open: you can see a new AES-256 key, the encryption, the ECDSA signature, and only then the upload."**

**"This is everything the server stores: random bytes and wrapped keys, no file name and no content."**

**"Alice shares with Bob. She first compares Bob's key fingerprint; her browser then locks a copy of the file key with Bob's public key."**

**"Now we play an attacker with access to the server: the Attack Lab flips one bit of the stored file."**

**"Bob downloads. AES-GCM releases nothing because the authentication tag no longer verifies: the file is blocked, nothing is saved, and the event is logged in the audit trail."**

**Explanation:** Start the video at the beginning of your section. If the clip does not play, open `deliverables/video/demo-clip.mp4` in a media player, or the full demo video link. The point of the demo: confidentiality (the server holds only ciphertext) and integrity (any change to the stored file is detected before anything is shown). "Under the hood" is a side panel in our app that logs every crypto step as it happens; it exists to make the invisible cryptography visible.

**Technical terms:**
- **Under the hood panel:** an in-app log of each cryptographic step with timings.
- **Insider database view:** the Attack Lab card that shows raw database rows as an insider would see them (values truncated).
- **Tampering / bit flip:** changing even one bit of the encrypted file on the server, simulating a malicious server or storage attack.
- **Authentication tag:** the 128-bit value AES-GCM attaches to ciphertext; decryption recomputes it and refuses to release any plaintext if it does not match.
- **Audit log entry:** the "integrity_failure" event recorded when a download is blocked, and an alert to the file owner.

---

## Slide 12 · Key screens · Abdullah · 15 s (ends at 6:10)

**Say:**

**"Here are six key screens: the landing page with Quick Share, sign-up with the recovery key before two-factor setup, My Files, the share dialog with the fingerprint check, the Security Center, and the Attack Lab. The full walk-through is in our demo video."**

**Explanation:** Leave it on screen for about fifteen seconds and move on. All data shown is synthetic (demo accounts end in @amanah.test). More screens are in appendix C if asked.

**Technical terms:**
- **Synthetic demo data:** invented users and files created only for demonstration; no real personal data is used.
- **Sign-up recovery key step:** the account is only created after the user confirms they saved the recovery key; two-factor setup follows and must be completed before the account becomes active.

---

## Slide 13 · Risk assessment · Abdullah · 35 s (ends at 6:45)

**Say:**

**"We modelled threats with STRIDE. The four most important: password guessing, answered by mandatory TOTP and lockout; a file changed on the server, detected by the GCM tag and the signature; a stolen database, which yields only ciphertext; and an admin or user reaching files they should not, stopped by one access service that answers 'not found'. Risk is likelihood times impact on one-to-five scales. Take R-01, a database breach exposing files: before our controls, likely and severe, four times five, twenty, critical. Our control is zero-knowledge storage: the server holds no keys. After: likelihood stays four, because breaches still happen, but impact falls to one, because only ciphertext leaks: a score of four, low."**

**Explanation:** The left heat map shows risks before controls (inherent risk) and the right after (residual risk); green is low, yellow medium, orange high, red critical. The method follows ISO/IEC 27005 and NIST SP 800-30. Do not explain every cell; the worked example is enough. Highest remaining risks: users skipping fingerprint checks, leaked share links, and a malicious server serving modified JavaScript.

**Technical terms:**
- **STRIDE:** Microsoft's threat categories: Spoofing (pretending to be someone), Tampering (changing data), Repudiation (denying an action), Information disclosure (leaking data), Denial of service (making it unavailable), Elevation of privilege (gaining rights you should not have).
- **IDOR (Insecure Direct Object Reference):** accessing someone else's resource just by changing an id in a request.
- **Likelihood × impact:** risk score = how probable (1 rare to 5 almost certain) times how harmful (1 negligible to 5 severe).
- **Inherent vs residual risk:** risk before our controls versus the risk that remains after them.
- **Heat map:** a 5×5 grid coloured by risk level, with each risk placed by its likelihood and impact.
- **Control:** a safeguard that reduces likelihood or impact.

---

## Slide 14 · Privacy and GDPR · Abdullah · 20 s (ends at 7:05)

**Say:**

**"Each GDPR right we support maps to a feature. Access and portability: 'Export my data' builds a ZIP in your browser, including your decrypted files. Erasure: deleting an account uses crypto-shredding: the keys are destroyed, so every encrypted copy, even in backups, becomes unreadable. Privacy by design and by default: zero-knowledge storage, metadata stripping and links that expire. Crypto-shredding supports the right to erasure; on its own it is not proof of compliance."**

**Explanation:** Account data, metadata, sessions and alerts are deleted too; audit entries are kept without personal data for a stated retention period. Metadata stripping removes camera details and GPS location from photos, and author fields from PDFs, before encryption.

**Technical terms:**
- **GDPR:** the EU General Data Protection Regulation (2016/679), which gives people rights over their personal data.
- **Art. 15 / Art. 20:** the right of access (see your data) and the right to data portability (take it with you in a usable format).
- **Art. 17:** the right to erasure ("right to be forgotten").
- **Art. 25:** data protection by design and by default.
- **Art. 32:** security of processing (appropriate technical measures such as encryption and testing).
- **Crypto-shredding:** deleting data by destroying the keys that decrypt it; all remaining ciphertext becomes permanently unreadable.
- **Metadata stripping:** removing hidden information such as EXIF camera data and GPS coordinates from images, or author/title fields from PDFs.

---

## Slide 15 · How we tested · Abdullah · 30 s (ends at 7:35)

**Say:**

**"We tested at four levels. 108 backend tests cover unit logic, the API and security rules, including a full access-control matrix. 85 frontend tests cover every crypto function, including known-answer vectors that prove the browser and the server produce byte-identical results. Eight end-to-end tests drive a real browser through sign-up, sharing, approvals and the Attack Lab. And twelve of twelve simulated attacks were blocked or detected. Backend line coverage is 91 percent, but coverage only shows how much code ran, not how secure it is."**

**Explanation:** All numbers come from real runs recorded on 27 December 2026 (metrics file in the repository). We also ran three internal reviews (backend, frontend, cryptography) and fixed every finding with a regression test. Dependency audits (pip-audit and npm audit) report no known vulnerabilities.

**Technical terms:**
- **Unit test:** checks one small function in isolation.
- **Integration (API) test:** checks that server endpoints behave correctly end to end through real HTTP requests.
- **End-to-end (E2E) test:** a script drives a real browser (Microsoft Edge via Playwright) like a user would.
- **Access-control matrix:** a test that tries every action as every role (owner, viewer, editor, stranger, admin) and checks the expected allow/deny result.
- **Known-answer vectors:** fixed inputs with recorded correct outputs, checked by both the Python and the browser implementation so their formats cannot drift apart.
- **Line coverage:** the percentage of code lines executed by the tests.
- **Regression test:** a test added after fixing a bug so the bug cannot silently return.

---

## Slide 16 · Attacks: expected vs actual · Abdullah · 55 s (ends at 8:30)

**Say:**

**"These are attacks we actually ran, with the expected and actual result. Two in detail. Tampering: we flip one bit of a stored file; AES-GCM releases no plaintext unless its authentication tag verifies, so the download is blocked and logged. Brute force: ten rapid wrong logins; after five failures the account locks for fifteen minutes and the IP is rate-limited. Lockout slows guessing, and the mandatory TOTP code is the main barrier. Every row passed; the full list of twelve attacks is in the appendix."**

**Explanation:** The other rows in one sentence each if asked: a forged signature fails verification; a one-time link returns "not found" on its second use; after revocation the server refuses the download; SQL injection text is treated as plain data because all queries are parameterised; a file named like HTML code is shown as text because React escapes output; an admin requesting a user's file gets "not found" because admins hold no keys. "Pass" means the attack was stopped or detected as designed. Note the trade-off of lockout: an attacker can deliberately lock a victim out for 15 minutes.

**Technical terms:**
- **Forged signature:** a signature made with the wrong private key (here, Mallory's), so verification with Alice's public key fails.
- **Brute force:** trying many passwords quickly.
- **429 (Too Many Requests):** the HTTP status the server returns when a rate limit is exceeded.
- **404 (Not Found):** the status we return for anything a user may not access, so its existence is not revealed.
- **SQL injection:** sneaking database commands into input fields; prevented by parameterised queries, which treat input strictly as data.
- **Stored XSS (cross-site scripting):** saving malicious script (for example in a file name) that runs in other users' browsers; prevented by React's output escaping, with a strict Content Security Policy as defence in depth.
- **Content Security Policy (CSP):** a browser rule set sent by our server that forbids inline and third-party scripts.

---

## Slide 17 · Limitations and future work · Abdullah · 25 s (ends at 8:55)

**Say:**

**"We want to be honest about the limits. A fully malicious server could serve modified JavaScript that steals keys: that is the limit of any web-based end-to-end encryption. Fingerprint checks only help if users compare them. The server cannot scan ciphertext for malware; our file-type check is hygiene only. And the auth key is password-equivalent for step one. Future work: OPAQUE login, chunked encryption for large files, a verified key directory, email alerts and an HTTPS deployment."**

**Explanation:** Other limits, if asked: share links can leak through browser history or extensions; revoked users keep copies they already downloaded; lockout can be abused to lock someone out temporarily; sign-up reveals whether an email is registered; someone with both the database and the audit key could rebuild the audit chain; files are limited to 50 MB; there is no email delivery; it runs as a single process. Real products reduce the malicious-JavaScript risk with signed app bundles, subresource integrity and independent audits.

**Technical terms:**
- **Malicious JavaScript:** since the server sends the web app's code, a compromised server could send altered code; users cannot easily verify it.
- **Verified key directory / key transparency:** a public, auditable log of users' public keys, replacing trust on first use.
- **Chunked encryption:** encrypting large files in pieces so they can be streamed instead of held in memory at once.
- **Subresource integrity / signed bundles:** ways to make browsers check that delivered code matches a known, published version.

---

## Slide 18 · Conclusion · Abdullah · 15 s (ends at 9:10)

**Say:**

**"To conclude: even we can't read your files, and we attacked our own system to show where that holds and where it doesn't. The source code is at the QR code and the link on the slide. Thank you; we are happy to take questions."**

**Explanation:** Pause after the closing sentence. Both presenters stand together for questions; use the Q&A preparation sheet. Appendix slides (privacy comparison, all attacks, more screens, measured numbers) are after this slide for questions only.

**Technical terms:**
- **QR code:** a scannable square barcode; this one opens the GitHub repository https://github.com/MirHsnG/amanah.

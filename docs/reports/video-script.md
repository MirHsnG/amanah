# Demo video script (V1)

**Output:** `deliverables/Amanah-Demo.mp4` (4:15, 1920 × 1080, 30 fps, H.264 + silent AAC track) with burned-in captions and a separate `deliverables/Amanah-Demo.srt`.
**Short clip for slide 10:** `deliverables/video/demo-clip.mp4`, scenes E, F, I and J only ("encrypt, share, tamper, detect", about 77 s), same encoding and captions.

The presentation has no live demo, so this video is the demo. It has **captions only** (no narration); the audio track is silent so every player behaves. All data is synthetic (G-7): seeded `@amanah.test` demo users (Alice, Bob, the admin) and one throwaway sign-up account (Dana Demo). No `.env`, credential file or seeded user's password or TOTP secret is ever on screen. Wording follows G-3 and only claims marked *implemented and tested* in `claims.md` are made.

## Editing notes

- Every scene is a real recording of the app (Microsoft Edge, 1920 × 1080) driven by `tools/video/record.mjs` against a fresh, seeded demo server (`AMANAH_DEMO_MODE=true`, throwaway data folder).
- A blue cursor dot with a click ripple is drawn on top of the page so viewers can follow each click.
- **Trimmed:** sign-ins (password + TOTP) and vault unlocks of the seeded users happen off camera; each scene starts on the page where the action begins.
- **Sped up:** in scene D the account form is shown at 1.5× and key generation at 3×. Everything else plays at normal speed.
- The Under the hood panel is opened where crypto happens (scenes E and F) and closed to click table rows it would cover.

## Scenes

| Time | Scene | On screen | Captions |
| --- | --- | --- | --- |
| 0:00 | A. Title (5 s) | Brand title card: NUST SEECS banner, Amanah logo, "Your files, held in trust", "Zero-knowledge secure file sharing", team, course, Fall 2026 | (none) |
| 0:05 | B. The problem (15 s) | Card: "Many cloud services hold the keys to your files. A breach, a rogue insider or a court order can expose them. Amanah encrypts in the browser, so the server stores only ciphertext." | Many cloud services hold the keys to the files they store. / Amanah encrypts and signs files in the browser before upload. |
| 0:20 | C. Architecture (20 s) | Architecture diagram: browser (React UI, Web Crypto, keys in memory), FastAPI server (sessions, one access service, rate limits, audit chain), storage (SQLite, disk) | The browser encrypts, signs and verifies with Web Crypto. Keys live only in browser memory. / The server receives ciphertext, signatures and wrapped keys, never plaintext and never a key that decrypts data. / One access service makes every permission decision; an HMAC chain protects the audit log. |
| 0:40 | D. Sign-up, recovery key, mandatory 2FA (27 s) | Dana Demo fills the sign-up form (1.5×), keys are generated (3×), the recovery key step, the two-factor step (code typed), backup codes, then My Files | A new user signs up. The password never leaves the browser: keys are derived from it locally (PBKDF2, 600,000 rounds). / The browser generates the encryption and signing key pairs. / A recovery key is shown once. It can unlock the private keys if the password is forgotten; the server never sees it. / Two-factor login is mandatory: the account stays inactive until a valid authenticator code is entered. / One-time backup codes are shown for a lost phone. / The account is active and lands in My Files. |
| 1:07 | E. Upload with Under the hood (20 s) | Alice turns on Under the hood, uploads the synthetic `Transcript.pdf`; the panel lists: allowlist check, PDF metadata stripped, AES-256-GCM encryption, key wrapped with RSA-OAEP, manifest signed with ECDSA P-256, ciphertext uploaded | Alice (a seeded demo user) turns on "Under the hood" to watch each crypto step as it happens. / She uploads Transcript.pdf. The browser strips PDF metadata, encrypts the file and its name with AES-256-GCM, and signs it. / The server stores only ciphertext, a signature and the file key wrapped with Alice's public key. |
| 1:27 | F. Share with Bob (33 s) | Share dialog: Bob's key fingerprint, "I verified it", share; Under the hood shows the key wrapped for Bob. Then Bob opens Shared with me, downloads; "Verified sender" badge and toast; his panel shows signature verified, GCM tag verified, decrypted | Alice shares the file with Bob. / She compares Bob's key fingerprint with him (trust on first use). This links his public key to the real Bob. / The file key is wrapped with Bob's RSA-OAEP public key in Alice's browser. The server cannot unwrap it. / Bob opens Shared with me and downloads the file. / His browser checks the signature and the GCM tag, then decrypts. "Verified sender": Alice's key signed this exact file. |
| 2:00 | G. Share link in a private window (33 s) | Link tab: password protect, create link (URL with `#k=` fragment and QR). A fresh browser context opens it, enters the link password, Decrypt & Download, "Signature and integrity checked" | Alice also creates a password-protected share link. / The link key sits after the "#". Browsers do not send the fragment in HTTP requests, so the server never logs it. / A visitor opens the link in a fresh private window and enters the link password. / The file is decrypted in the visitor's browser and the sender's signature is checked before saving. |
| 2:33 | H. Quick Share (15 s) | Landing page Quick Share: choose `Lecture-notes.txt`, Encrypt & Get Link; a fresh context opens the link and downloads ("Anonymous", integrity checked) | Quick Share: anyone can send a file without an account. It is encrypted in the browser before upload. / Limits: 10 MB, up to 7 days, up to 10 downloads. / The recipient opens the link and decrypts locally. |
| 2:48 | I. Stored data is ciphertext (13 s) | Admin opens the Attack Lab and runs "Insider database view": raw `users`, `files`, `file_versions` rows | Attack Lab: each card runs a real attack against this server, signed in as the admin. / Insider view: the raw database rows hold only ciphertext, hashes and wrapped keys. No file names, no file contents. |
| 3:01 | J. Tampering attack fails (17 s) | "Ciphertext tampering" card flips one bit of `Lab-Target.txt` on disk ("Blocked"). Bob downloads it: red "File integrity check failed — download blocked" dialog. The lab is reset afterwards (off camera) | Ciphertext tampering: one bit of a stored file is flipped directly on the server's disk. / Bob downloads the tampered file. / The altered file fails the signature check (and AES-GCM's tag check): nothing is decrypted or saved, and the event is logged. |
| 3:18 | K. Audit log edit detected (18 s) | "Audit log tampering" card edits entry #7; Audit Log, Verify chain: "Chain broken at entry #7: entry was altered". After Reset lab: "Chain intact" | Audit log tampering: an entry is edited directly in the database. / Verify chain recomputes the HMAC chain and shows exactly which entry was changed. / After the lab is reset, the chain verifies as intact again. |
| 3:36 | L. Brute force and admin overreach (20 s) | "Brute-force sign-in" card: 10 attempts, all 401, account locked and IP throttled. "Admin overreach" card: every content request returns 404 | Brute-force sign-in: lockout after 5 failures and rate limits slow guessing; mandatory 2FA is the main barrier. / Admin overreach: the admin tries to download a user's file. Admins hold no keys, and every content endpoint returns 404. |
| 3:56 | M. Export my data (9 s) | Alice, Privacy & Data, Export my data: ZIP downloads, "Export saved" | Privacy & Data: Alice exports her data. The ZIP is built in her browser, with her files decrypted locally. |
| 4:05 | N. Outro (10 s) | Card: Amanah, "Thank you", github.com/MirHsnG/amanah, team, course | (none) |

Timestamps are the scene starts in the final MP4 (the stitcher prints them). The exact caption timings are in `deliverables/Amanah-Demo.srt`.

## Evidence behind each claim

| Scene | Claims (`claims.md`) |
| --- | --- |
| C | C1, C3, C4, C19, C32 |
| D | C3, C4, C12, C17 |
| E | C1, C2, C8, C29, C30 (PDF metadata; image re-encoding is the partial part and is not shown) |
| F | C5, C9, C10 |
| G | C23, C24 |
| H | C25 |
| I | C1, C4 (Attack Lab insider card) |
| J | C10, C11 (signature and GCM tag both protect the ciphertext; the dialog shows the signature check firing first) |
| K | C32 |
| L | C13, C20 |
| M | C35 |

## Rebuilding the video

From `tools/video/` (needs the built frontend in `frontend/dist`, `uv` and Microsoft Edge):

1. `npm install` (once; also `npx playwright install ffmpeg` once for the recorder).
2. `node record.mjs`: seeds a throwaway demo server on port 8766, records every scene to `out/clips/*.webm`, renders the cards and writes `out/timeline.json`; it stops the server and deletes the data folder at the end (about 5 minutes).
3. `node stitch.mjs`: trims and speeds the clips, burns the captions and writes `deliverables/Amanah-Demo.mp4`, `deliverables/Amanah-Demo.srt` and `deliverables/video/demo-clip.mp4` (about 9 minutes on the dev laptop).

Upload: the student uploads `Amanah-Demo.mp4` to YouTube (Unlisted) or Google Drive (anyone with the link) and adds the URL to `docs/project-info.md`.

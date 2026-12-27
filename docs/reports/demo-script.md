# Amanah: presentation run sheet and demo script

GitHub repository: https://github.com/MirHsnG/amanah

CS-484 Information Security · 10-minute limit · Hasan Anser presents slides 1–10, Muhammad Abdullah Masood slides 11–18. Full slide-by-slide notes: Amanah-Speaking-Notes.pdf

The demo is shown as **video** (no live demo). Slide 11 plays the embedded 60–75 second clip "encrypt, share, tamper, detect"; the full demo video (about 4–5 minutes) is linked from the last slide, the README and the brochure. Speaker notes on every slide give the talking points and the target time.

## Checklist (the day before and 15 minutes before)

- Open `deliverables/Amanah-Presentation.pptx` in PowerPoint on the presenting laptop; press F5 once and click to slide 11 to confirm the clip plays with the laptop's codecs. If it does not, open `deliverables/video/demo-clip.mp4` in a media player instead.
- Keep `deliverables/Amanah-Demo.mp4` on the desktop and the uploaded video link open in a browser tab as a fallback.
- Keep `deliverables/Amanah-Presentation.pdf` on a USB stick in case PowerPoint is unavailable (the PDF has no video: use the MP4 file).
- Laptop on power, notifications off, display mirrored, presenter view on so the speaker notes and timer are visible.
- Rehearse with the timer: finish at 9:30, leaving 30 seconds of buffer.

## Run sheet

| Time | Slide | Who | What happens |
| --- | --- | --- | --- |
| 0:00 | 1 Title | Hasan | Names, project, one sentence: "a file sharing system where even the server cannot read your files." |
| 0:15 | 2 Why it matters | Hasan | Read only the three lessons; point at the attacker grid. |
| 0:50 | 3 Problem + comparison | Hasan | Providers hold the keys; few products sign files; 2FA is optional everywhere else. Do not read the table. |
| 1:15 | 4 Architecture | Hasan | Browser encrypts, server checks and stores; nothing readable crosses the arrow. |
| 1:45 | 5 User journey | Hasan | Free, signed-in and admin areas in one sentence each. |
| 2:10 | 6 Key hierarchy | Hasan | Password → PBKDF2 + HKDF → auth key (Argon2id on server) and KEK (stays in browser) → private keys → file keys. |
| 2:35 | 7 Algorithm roles | Hasan | Point down the table: one job per algorithm. |
| 3:00 | 8 Signing in | Hasan | Salt, slow PBKDF2, HKDF split, Argon2id; say the honest limit (D-23) clearly. |
| 3:35 | 9 Sharing = locking a key | Hasan | Wrap with the recipient's public key after the fingerprint check; file-type box in one sentence. |
| 4:05 | 10 Four ways to share | Hasan | Follow Transcript.pdf through the four options. |
| 4:55 | 11 Demo video | Abdullah | Start the clip; narrate over it with the lines below. |
| 5:55 | 12 Key screens | Abdullah | Fifteen seconds, then move on. |
| 6:10 | 13 Risk assessment | Abdullah | Top four STRIDE threats; worked example R-01 (20 → 4). |
| 6:45 | 14 GDPR | Abdullah | Rights → features; crypto-shredding supports erasure. |
| 7:05 | 15 How we tested | Abdullah | Four numbers; coverage is not security. |
| 7:35 | 16 Attacks: expected vs actual | Abdullah | Explain tampering and brute force in one line each. |
| 8:30 | 17 Limitations | Abdullah | Top four; mention future OPAQUE/SRP. |
| 8:55 | 18 Conclusion | Abdullah | Closing sentence, QR code, questions. Target end: 9:10 (≤ 9:30). |

## What to say over the demo clip (slide 11, about 60 seconds)

1. "Alice uploads Transcript.pdf. On the right, Under the hood shows each step in her browser: a new AES-256 key, encryption, an ECDSA signature, and only then the upload."
2. "This is everything the server stores: random bytes and wrapped keys, no file name, no content."
3. "Alice shares with Bob. She first compares Bob's key fingerprint; her browser then locks a copy of the file key with Bob's public key."
4. "Now we play the attacker with access to the server: the Attack Lab flips one bit of the stored file."
5. "Bob downloads. AES-GCM releases nothing because the authentication tag no longer verifies: the file is blocked, nothing is saved, and the event is logged."

## If an examiner asks to see it live (optional, after the talk)

Prepare beforehand: `cd backend`, `uv run amanah reset-demo`, `uv run amanah serve`, open http://localhost:8000. Demo users and their 2FA secrets are in `data/demo-credentials.txt` (never show this file on screen); `uv run amanah demo-totp alice` prints the current code. Good short scenarios: Quick Share into an incognito window; Attack Lab "Run all" (10 of 10 automated attacks blocked); audit log edit and "Verify chain"; admin opening a user's file (404).

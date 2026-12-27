# Sources: case studies and product comparison

Research notes for the report (background and related work) and the presentation. Every claim below cites a numbered reference in the list at the end. All references were accessed on 27 December 2026. Product features change often, so the tables show what the vendors' own help pages said on that date.

---

## 1. Case studies

### 1a. Dropbox credential breach (2012, confirmed 2016)

**Summary.** In mid-2012 an attacker used a stolen employee password to get into Dropbox's systems. At the time Dropbox disclosed only that a document containing user email addresses had been exposed, which led to spam [1], [3]. In August 2016 Dropbox confirmed that a set of credentials obtained in that incident (email addresses with hashed and salted passwords) was real. It forced a password reset for every account that had not changed its password since mid-2012, and it said it had "no indication that Dropbox user accounts have been improperly accessed" [1]. Have I Been Pwned lists about 68.6 million affected accounts (breach dated July 2012, added 31 Aug. 2016). The passwords were stored about half as salted SHA-1 and half as bcrypt [2].

**Lesson.** Credential security matters. A reused password can expose a whole service, and hash strength and a second factor decide what a leaked password database is worth to an attacker. Dropbox's own advice after the breach was to choose a unique password and turn on two-step verification [1]. (Amanah uses Argon2id and mandatory TOTP 2FA.)

### 1b. ETH Zurich analysis of MEGA ("MEGA: Malleable Encryption Goes Awry", 2022)

**Summary.** Researchers Backendal, Haller and Paterson (ETH Zurich) studied MEGA, a cloud storage service that advertises end-to-end, user-controlled encryption. They assumed a malicious or compromised server [4], [5]. They found five attacks. (1) RSA key recovery: the server tampers with the encrypted RSA private key, which has no integrity protection, and uses the login session-ID exchange to leak the key (first estimated at 512 logins, later cut to 6 by Ryan and Heninger). (2) Plaintext recovery of node keys, and therefore files, because key material is encrypted with AES-ECB under the master key. (3) Framing: planting files that look as if the victim uploaded them. (4) An integrity attack that forges files. (5) A new Bleichenbacher-style padding attack, which is not practical [5]. The flaws were disclosed on 24 March 2022. MEGA paid a bug bounty and shipped a client-side patch that checks the format of RSA private keys. The patch blocks attacks 1 to 3 but differs from the countermeasures the researchers recommended [5], [7]. MEGA said exploitation would require it to turn against its own users, or its servers to be compromised, and that it knew of no compromised accounts [7]. A 2023 follow-up showed that MEGA's new checks could themselves be turned against users to recover RSA keys [6]. The paper appeared at IEEE S&P 2023 [4].

**Lesson.** End-to-end encryption must be implemented correctly. Choosing the right primitive is not enough: keys need integrity (authenticated encryption, not ECB) and the client must not trust the server. (Amanah wraps keys with AES-GCM and AES-KW, binds context through AAD, and signs file manifests with ECDSA.)

### 1c. Firefox Send (suspended July 2020, shut down September 2020)

**Summary.** Firefox Send was Mozilla's free, end-to-end encrypted file sharing service. Links expired after a set time or number of downloads [8]. Mozilla took the service offline in July 2020 because "some abusive users were beginning to use Send to ship malware and conduct spear phishing attacks" [8]. Security researchers had complained that it had no abuse-reporting mechanism, and Mozilla said it would add one and require sign-in before relaunch [9]. On 17 September 2020, as part of refocusing its products, Mozilla announced that it would not relaunch the service and was ending both Send and Firefox Notes [8].

**Lesson.** Encrypted sharing still carries abuse and operational risk. Because the provider cannot inspect content, it needs accountable accounts, rate and size limits, and an abuse process. Otherwise the service becomes a malware host. (Amanah requires verified accounts with 2FA, limits link lifetime and downloads, and keeps a hash-chained audit log.)

---

## 2. Comparison table 1: security and sharing features

Rows are products. Cells are 8 words or fewer. Reference numbers are in brackets. "Not documented" means the vendor's current help pages did not confirm the feature.

| Product | E2EE by default | Zero-knowledge (provider cannot read files) | File signatures / sender verification | 2FA | Expiring or download-limited links | Audit / activity log |
| --- | --- | --- | --- | --- | --- | --- |
| Google Drive | No; client-side encryption on Enterprise/Education plans [10] | No by default; CSE plans only [10] | Not documented | Optional; Workspace admins can enforce [12], [13] | Access expiry, work/school accounts only [11] | Activity dashboard; Drive audit log (Workspace) [14] |
| Dropbox | No; opt-in E2EE team folders [17] | Only in E2EE team folders (Business Plus+) [17] | Not documented | Optional; team admins can require [19], [20] | Expiry, password on paid plans [18] | File activity; admin activity log (business) [21] |
| MEGA | Yes [24] | Yes (claimed; see case study 1b) [24] | Not documented for files | Optional (TOTP) [26] | Expiry, password on paid accounts [25] | Session history only [27] |
| Tresorit | Yes [30] | Yes [30] | Not documented (authenticated encryption only) [30] | Optional; admins can enforce via policy [32] | Expiry, open limit, password (plan-dependent) [31] | Folder activity log; link access logs [31], [33] |
| Proton Drive | Yes [36] | Yes [36] | Yes, uploader signs block hashes [36] | Optional; business admins can enforce [38] | Expiry, password [37] | Business plans: file activity, activity monitor [39] |
| **Amanah** | Yes | Yes | Yes (ECDSA, verified in browser) | Mandatory | Yes (expiry, download limit, one-time, password) | Yes (hash-chained) |

Notes:
- Google Drive client-side encryption (CSE) needs Enterprise Plus, Education Standard/Plus or Frontline Plus licences to create encrypted files. It is set up by an administrator with an external key service [10].
- Dropbox end-to-end encryption is available only to Business Plus, Advanced and Enterprise teams. An admin must turn it on, and it applies only to folders explicitly marked for encryption [17]. Link passwords, expiry and disabled downloads need Professional, Essentials or a business plan [18].
- None of the five products documents a download-count limit on a normal share link except Tresorit (link "open limit") [31]. Dropbox can turn downloads off entirely [18].

---

## 3. Comparison table 2: privacy features

| Product | Data export (self-service) | Account deletion / erasure | Stated retention after deletion |
| --- | --- | --- | --- |
| Google Drive | Yes, Google Takeout [15] | Self-service; short recovery window [16] | About 2 months; backups up to 6 months [22] |
| Dropbox | Download files; data request via Privacy tab [23], [34] | Self-service [23] | File deletion starts 30 days after deletion [23] |
| MEGA | Files downloadable; account-data export not documented | Self-service, confirmed by email [28] | Account data kept 12 months, then anonymised [29] |
| Tresorit | Files downloadable; account-data export not documented | Self-service, permanent, confirmed by email [35] | Session history deleted within 90 days [40] |
| Proton Drive | Files downloadable; full export not documented | Self-service, permanent [41] | Encrypted backups kept up to 30 days [42] |

Notes:
- MEGA's privacy policy says Personal Data is kept while the account is active. After termination it may be kept for 12 months, or longer if enforcement action is likely, and then anonymised. Files are "marked for deletion" and removed at the next purge, with no stated time [29].
- Tresorit says personal data is kept "only as long as necessary". The 90-day figure covers device and browser session history and error logs [35], [40].
- Proton's Drive privacy policy states "Backups are kept for up to 30 days" and that Proton cannot decrypt user content in backups [42].

---

## 4. References

[1] Dropbox, "Resetting passwords to keep your files safe," *Dropbox Blog*, 25 Aug. 2016 (updated 31 Aug. 2016). [Online]. Available: https://blog.dropbox.com/topics/company/resetting-passwords-to-keep-your-files-safe (accessed Dec. 27, 2026).

[2] T. Hunt, "Dropbox data breach," *Have I Been Pwned*. [Online]. Available: https://haveibeenpwned.com/Breach/Dropbox (accessed Dec. 27, 2026).

[3] TechCrunch, "Dropbox is resetting passwords for accounts that haven't changed them since mid-2012," 25 Aug. 2016. [Online]. Available: https://techcrunch.com/2016/08/25/dropbox-is-resetting-passwords-for-accounts-that-havent-changed-them-since-mid-2012/ (accessed Dec. 27, 2026).

[4] M. Backendal, M. Haller, and K. G. Paterson, "MEGA: Malleable Encryption Goes Awry," in *Proc. IEEE Symp. Security and Privacy (S&P)*, 2023. Preprint: IACR ePrint 2022/959. [Online]. Available: https://eprint.iacr.org/2022/959 (accessed Dec. 27, 2026).

[5] M. Backendal, M. Haller, and K. G. Paterson, "MEGA: Malleable Encryption Goes Awry" (project site, last updated 1 Sep. 2022). [Online]. Available: https://mega-awry.io/ (accessed Dec. 27, 2026).

[6] M. R. Albrecht, M. Haller, L. Mareková, and K. G. Paterson, "Caveat Implementor! Key Recovery Attacks on MEGA," IACR ePrint 2023/329 (Eurocrypt 2023). [Online]. Available: https://eprint.iacr.org/2023/329 (accessed Dec. 27, 2026).

[7] The Hacker News, "Researchers uncover ways to break the encryption of MEGA cloud storage," Jun. 2022 (includes MEGA's statement). [Online]. Available: https://thehackernews.com/2022/06/researchers-uncover-ways-to-break.html (accessed Dec. 27, 2026).

[8] Mozilla, "Update on Firefox Send and Firefox Notes," *The Mozilla Blog*, 17 Sep. 2020. [Online]. Available: https://blog.mozilla.org/en/mozilla/update-on-firefox-send-and-firefox-notes/ (accessed Dec. 27, 2026).

[9] Sophos Naked Security, "Mozilla turns off Firefox Send following malware abuse reports," Jul. 2020. [Online]. Available: https://www.sophos.com/en-us/blog/mozilla-turns-off-firefox-send-following-malware-abuse-reports (accessed Dec. 27, 2026).

[10] Google, "Client-side encryption FAQ" and "Client-side encryption setup overview," *Google Workspace Admin Help*. [Online]. Available: https://support.google.com/a/answer/14328489 and https://support.google.com/a/answer/14309952 (accessed Dec. 27, 2026).

[11] Google, "Share files from Google Drive" (section "Add an expiration date"), *Google Drive Help*. [Online]. Available: https://support.google.com/drive/answer/2494822 (accessed Dec. 27, 2026).

[12] Google, "Turn on 2-Step Verification," *Google Account Help*. [Online]. Available: https://support.google.com/accounts/answer/185839 (accessed Dec. 27, 2026).

[13] Google, "Deploy 2-Step Verification," *Google Workspace Admin Help*. [Online]. Available: https://knowledge.workspace.google.com/admin/security/deploy-2-step-verification (accessed Dec. 27, 2026).

[14] Google, "Let users see file activity (Activity dashboard)" and "Drive log events," *Google Workspace Admin Help*. [Online]. Available: https://support.google.com/a/answer/7573825 and https://support.google.com/a/answer/4579696 (accessed Dec. 27, 2026).

[15] Google, "How to download your Google data" (Google Takeout), *Google Account Help*. [Online]. Available: https://support.google.com/accounts/answer/3024190 (accessed Dec. 27, 2026).

[16] Google, "Delete your Google Account," *Google Account Help*. [Online]. Available: https://support.google.com/accounts/answer/32046 (accessed Dec. 27, 2026).

[17] Dropbox, "Encrypted team folders: an overview," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/security/encrypted-team-folders (accessed Dec. 27, 2026).

[18] Dropbox, "How to set or change shared link permissions," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/share/set-link-permissions (accessed Dec. 27, 2026).

[19] Dropbox, "How to enable two-step verification," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/account-access/enable-two-step-verification (accessed Dec. 27, 2026).

[20] Dropbox, "How to require two-factor authentication for Dropbox teams," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/teams-admins/team-member/two-step-verification (accessed Dec. 27, 2026).

[21] Dropbox, "File activity" and "View team activity in the admin console," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/files-folders/file-activity and https://help.dropbox.com/teams-admins/admin/view-activity (accessed Dec. 27, 2026).

[22] Google, "How Google retains data we collect," *Google Privacy & Terms*. [Online]. Available: https://policies.google.com/technologies/retention (accessed Dec. 27, 2026).

[23] Dropbox, "The Dropbox Privacy Policy: frequently asked questions," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/accounts-billing/security/privacy-policy-faq (accessed Dec. 27, 2026).

[24] MEGA, "How does MEGA's zero-knowledge encryption work?," *MEGA Help Centre*, updated 24 Mar. 2025. [Online]. Available: https://help.mega.io/security/data-protection/zero-knowledge-encryption (accessed Dec. 27, 2026).

[25] MEGA, "How can I make my links more secure?," *MEGA Help Centre*, updated 14 Jul. 2026. [Online]. Available: https://help.mega.io/security/data-protection/make-links-more-secure (accessed Dec. 27, 2026).

[26] MEGA, "Why should I enable two-factor authentication (2FA)?," *MEGA Help Centre*, updated 16 Mar. 2026. [Online]. Available: https://help.mega.io/accounts/password-management/two-factor-authentication (accessed Dec. 27, 2026).

[27] MEGA, "How can I check MEGA login sessions and log them out remotely?," *MEGA Help Centre*, updated 3 Nov. 2026. [Online]. Available: https://help.mega.io/security/data-protection/login-sessions (accessed Dec. 27, 2026).

[28] MEGA, "How do I delete my MEGA account?," *MEGA Help Centre*, updated 18 Jun. 2026. [Online]. Available: https://help.mega.io/accounts/delete-account/delete-mega-account (accessed Dec. 27, 2026).

[29] MEGA, "Privacy and Data Policy." [Online]. Available: https://mega.io/privacy (accessed Dec. 27, 2026).

[30] Tresorit, "Cloud storage security." [Online]. Available: https://tresorit.com/security (accessed Dec. 27, 2026).

[31] Tresorit, "Manage shared links," *Tresorit Help Center*, updated 6 Oct. 2026. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/360005537333-Manage-shared-links (accessed Dec. 27, 2026).

[32] Tresorit, "Two-step verification," *Tresorit Help Center*. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/216114307-Two-step-verification (accessed Dec. 27, 2026).

[33] Tresorit, "Folder activity logs," *Tresorit Help Center*. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/360011757753-Folder-activity-logs (accessed Dec. 27, 2026).

[34] Dropbox, "Access personal information on your Dropbox account," *Dropbox Help Center*. [Online]. Available: https://help.dropbox.com/accounts-billing/security/access-personal-information (accessed Dec. 27, 2026).

[35] Tresorit, "Delete account," *Tresorit Help Center*, updated 21 Oct. 2026. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/360008033453-Delete-your-account (accessed Dec. 27, 2026).

[36] Proton, "The Proton Drive security model," *Proton Blog*. [Online]. Available: https://proton.me/blog/protondrive-security (accessed Dec. 27, 2026).

[37] Proton, "How to create a shareable link in Proton Drive," *Proton Support*. [Online]. Available: https://proton.me/support/drive-shareable-link (accessed Dec. 27, 2026).

[38] Proton, "Enforcing two-factor authentication (2FA) for organizations," *Proton Support*. [Online]. Available: https://proton.me/support/two-factor-authentication-organization (accessed Dec. 27, 2026).

[39] Proton, "Proton Drive for Business core features" and "Activity monitor," *Proton*. [Online]. Available: https://proton.me/business/drive/features and https://proton.me/support/business-activity-monitor (accessed Dec. 27, 2026).

[40] Tresorit, "Logging, anonymization and retention," *Tresorit Help Center*. [Online]. Available: https://support.tresorit.com/hc/en-us/articles/10367647725202-Logging-Anonymization-and-Retention (accessed Dec. 27, 2026).

[41] Proton, "How to delete your Proton Account," *Proton Support*. [Online]. Available: https://proton.me/support/delete-account (accessed Dec. 27, 2026).

[42] Proton, "Proton Drive privacy policy." [Online]. Available: https://proton.me/drive/privacy-policy (accessed Dec. 27, 2026).

---

## 5. Not fully verified (check before quoting)

1. File signatures for Google Drive, Dropbox, MEGA and Tresorit: no vendor page documents signing of file contents. Tresorit documents only authenticated encryption (HMAC/AEAD) [30]. "Not documented" is not the same as "absent".
2. Tresorit pages [32], [33], [40] block automated readers. Their wording comes from search-index text of the official pages, not a full read. [31] and [35] were read in full.
3. Proton pages [38], [39], [41] could not be loaded directly because of connection resets. The cells rely on the official pages' indexed text. Proton Drive audit logging for personal plans is not documented.
4. Self-service account-data export (beyond downloading files) is not documented for MEGA, Tresorit or Proton Drive. Google's account-deletion recovery window length is not stated [16].
5. Case study 1b: MEGA's own blog response could not be retrieved, so MEGA's statement is quoted through [7]. The Dropbox "68 million" figure is from [1] and [2]. The account of the 2012 employee-account intrusion is from press coverage [3].

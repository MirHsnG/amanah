# D-17: Attack Lab raw-rows values are truncated

**Context.** The "Insider DB view" card (SDS 10) shows raw database rows to prove only ciphertext is stored. INV-10 says admin endpoints never return wrapped keys, ciphertext or encrypted metadata.

**Decision.** `GET /api/admin/lab/raw-rows` (demo mode + admin only) returns a few columns of demo users' rows with every long value cut to 24 characters plus an ellipsis.

**Consequences.** The card still makes the point (base64 noise, hashes, Argon2 strings) while returning nothing an admin could use to attack a key or a file. The endpoint is 404 outside demo mode.

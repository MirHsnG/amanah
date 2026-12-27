# D-23: The auth key is a password-equivalent for sign-in step 1

**Context.** SDS 5.1 sends `auth_key` (an HKDF branch of the PBKDF2 output) to the server instead of the password. The server never learns the password or the KEK, but `auth_key` itself is enough to pass step 1 of sign-in. Anyone who captured it in transit could replay it.

**Decision.** Accept this for the project and state it openly. Mitigations: mandatory TOTP (step 2 cannot be passed with `auth_key` alone), Argon2id storage (a database thief cannot reuse the stored hash), lockout and rate limits, HTTPS in any real deployment. Capturing `auth_key` gives no way to decrypt data, because the KEK comes from an independent HKDF branch.

**Consequences.** Listed in the report's limitations, the Q&A sheet and the presentation. Future work: a password-authenticated key exchange (OPAQUE or SRP), so that no replayable login secret ever crosses the network.

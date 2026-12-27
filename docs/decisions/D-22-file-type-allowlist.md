# D-22: File-type allowlist instead of a blocklist

**Context.** SDS 5.4 first blocked known-dangerous types (executables, scripts) and allowed everything else. A blocklist fails open: any dangerous type nobody listed gets through, which contradicts the fail-closed principle (INV-11).

**Decision.** `filetype.ts` accepts only the extensions in the SDS 5.4 allowlist, and only when the file's first bytes match the expected signature. Everything else is refused with a message naming the allowed types. The explicit refusal list (executables, scripts, macro-enabled Office files) stays, to give clear error messages and for tests. The same check runs after decryption on download (FR-FILE-08).

**Consequences.** Some harmless but unusual types can no longer be uploaded; zip them first. The check remains client-side hygiene, not malware protection, because the server only sees ciphertext (D-08), and the report and slides say so. Tests: every allowed type is accepted with a valid signature and refused with a mismatched one; every listed dangerous type is refused even when renamed.

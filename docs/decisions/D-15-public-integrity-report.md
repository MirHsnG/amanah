# D-15: Visitors can report integrity failures

**Context.** INV-06 requires that a tampered file is never shown as valid and that the event is logged. SDS 9.4 only defines `POST /files/{id}/integrity-failure`, which needs a session, so a share-link visitor's browser could block a tampered download but not report it.

**Decision.** Add `POST /api/public/links/{id}/integrity-failure {access_token, reason}`. It requires the same access-token proof as opening the link (but not remaining downloads, since the failed download already used one), writes an `integrity_failure` audit entry and a high-severity alert for the file owner.

**Consequences.** Owners learn about tampering seen by visitors. The endpoint reveals nothing new: unknown ids and wrong tokens get the usual identical 404.

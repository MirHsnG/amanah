# D-20: Key-rotation upload layout

**Context.** SDS 9.4 defines `POST /files/{id}/rotate (multipart)` but not how many version blobs are sent in one request.

**Decision.** The request has one `meta` JSON part (`key_epoch`, `versions[]`, `wrapped_keys[]`, optional `approver_shares[]`) and one `blobs` file part per version, whose filename is the version id. The server checks the browser rotated from the current epoch (409 `stale_epoch` otherwise), that every version is present exactly once, that recipients are a subset of the current ones, verifies each new signature, then swaps everything in one transaction and deletes the old blobs after commit.

**Consequences.** Rotation is atomic; a failure leaves the old key and blobs in place.

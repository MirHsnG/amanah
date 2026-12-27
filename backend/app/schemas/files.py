from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.schemas.common import B64Ct, EncBlob, Iv, Signature, Strict, Uuid4, Wrapped384

UploadClass = Literal["public", "internal", "confidential"]


class FolderIn(Strict):
    id: Uuid4
    parent_id: Uuid4 | None = None
    name_ct: EncBlob


class FolderPatch(Strict):
    name_ct: EncBlob | None = None
    parent_id: Uuid4 | None = None
    move_to_root: bool = False


class UploadMeta(Strict):
    """The JSON `meta` part of POST /files (SDS 9.4)."""

    file_id: Uuid4
    version_id: Uuid4
    folder_id: Uuid4 | None = None
    classification: UploadClass = "internal"
    content_iv: Iv
    meta_iv: Iv
    meta_ct: B64Ct
    wrapped_key: Wrapped384
    signature: Signature


class VersionMeta(Strict):
    # The key epoch the browser encrypted under: refused if the file was rotated
    # meanwhile, so nobody adds content under a key that was meant to retire.
    key_epoch: int = Field(ge=1)
    version_id: Uuid4
    content_iv: Iv
    meta_iv: Iv
    meta_ct: B64Ct
    signature: Signature


class MoveIn(Strict):
    folder_id: Uuid4 | None = None


class RenameIn(Strict):
    key_epoch: int = Field(ge=1)
    meta_iv: Iv
    meta_ct: B64Ct
    signature: Signature


class IntegrityIn(Strict):
    version_id: Uuid4
    reason: str = Field(min_length=1, max_length=100)


class ApproverShare(Strict):
    user_id: Uuid4
    x: int = Field(ge=1, le=3)
    wrapped_share: Wrapped384


class ClassificationIn(Strict):
    classification: Literal["public", "internal", "confidential", "restricted"]
    approvers: list[ApproverShare] | None = Field(default=None, max_length=3)


class RotatedVersion(Strict):
    version_id: Uuid4
    content_iv: Iv
    meta_iv: Iv
    meta_ct: B64Ct
    signature: Signature


class RotatedKey(Strict):
    user_id: Uuid4
    wrapped_key: Wrapped384


class RotateMeta(Strict):
    """POST /files/{id}/rotate (SDS 5.9): every version re-encrypted under a new key."""

    key_epoch: int = Field(ge=1)  # the epoch the browser rotated from (detects races)
    versions: list[RotatedVersion] = Field(min_length=1, max_length=200)
    wrapped_keys: list[RotatedKey] = Field(min_length=1, max_length=500)
    approver_shares: list[ApproverShare] | None = Field(default=None, max_length=3)

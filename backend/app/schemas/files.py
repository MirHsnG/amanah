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
    version_id: Uuid4
    content_iv: Iv
    meta_iv: Iv
    meta_ct: B64Ct
    signature: Signature


class MoveIn(Strict):
    folder_id: Uuid4 | None = None


class RenameIn(Strict):
    meta_iv: Iv
    meta_ct: B64Ct
    signature: Signature


class IntegrityIn(Strict):
    version_id: Uuid4
    reason: str = Field(min_length=1, max_length=100)

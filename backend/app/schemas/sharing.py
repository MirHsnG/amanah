from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import (
    B64Ct,
    B64Short,
    Iv,
    Key32,
    Salt16,
    Sha256B64,
    Strict,
    Uuid4,
    Wrapped384,
)


class ShareIn(Strict):
    recipient_id: Uuid4
    role: Literal["viewer", "editor"] = "viewer"
    wrapped_key: Wrapped384
    expires_at: datetime | None = None
    max_downloads: int | None = Field(default=None, ge=1, le=1000)
    allow_reshare: bool = False


class SharePatch(Strict):
    role: Literal["viewer", "editor"] | None = None
    expires_at: datetime | None = None
    clear_expiry: bool = False
    max_downloads: int | None = Field(default=None, ge=1, le=1000)
    allow_reshare: bool | None = None


class LinkIn(Strict):
    wrapped_key: B64Short  # AES-GCM(link_key, file_key): 32 + 16 bytes
    wrap_iv: Iv
    link_salt: Salt16 | None = None
    has_password: bool = False
    access_hash: Sha256B64
    expires_at: datetime
    max_downloads: int | None = Field(default=None, ge=1, le=1000)
    one_time: bool = False


class LinkPatch(Strict):
    expires_at: datetime


class AccessTokenIn(Strict):
    access_token: Key32


class PublicIntegrityIn(Strict):
    access_token: Key32
    reason: str = Field(min_length=1, max_length=100)


class QuickMeta(Strict):
    file_id: Uuid4
    version_id: Uuid4
    content_iv: Iv
    meta_iv: Iv
    meta_ct: B64Ct
    access_hash: Sha256B64
    expires_in_hours: int = Field(ge=1, le=168)
    max_downloads: int = Field(ge=1, le=10)

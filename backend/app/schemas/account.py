from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.schemas.auth import MAX_ITERATIONS, MIN_ITERATIONS, KekBlobs, RecoveryBlobs
from app.schemas.common import Key32, Salt16, Strict, TotpCode


class PasswordChangeIn(KekBlobs):
    auth_key: Key32  # current password's auth key
    code: TotpCode
    salt: Salt16
    iterations: int = Field(ge=MIN_ITERATIONS, le=MAX_ITERATIONS)
    new_auth_key: Key32
    password_score: int = Field(ge=0, le=4)


class RecoveryKeyIn(RecoveryBlobs):
    code: TotpCode
    recovery_auth: Key32


class CodeOnly(Strict):
    code: TotpCode


class TotpResetStartIn(Strict):
    auth_key: Key32
    code: TotpCode


class DeleteAccountIn(Strict):
    auth_key: Key32
    code: TotpCode


class SettingsIn(Strict):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    default_classification: Literal["public", "internal", "confidential"] | None = None
    default_link_expiry_days: int | None = Field(default=None, ge=1, le=30)
    idle_lock_minutes: int | None = Field(default=None, ge=1, le=15)
    security_emails: bool | None = None
    cookie_notice_ack: bool | None = None

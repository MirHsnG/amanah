from __future__ import annotations

from pydantic import Field, field_validator, model_validator

from app.schemas.common import (
    BackupCodeStr,
    Email,
    EncBlob,
    Key32,
    LooseEmail,
    Salt16,
    SpkiEc,
    SpkiRsa,
    Strict,
    TotpCode,
)
from app.services.keys import check_public_enc_key, check_public_sign_key

# The browser must use at least the SDS 5.1 work factor; a lower value would
# make the stored auth hash cheaper to attack.
MIN_ITERATIONS = 600_000
MAX_ITERATIONS = 2_000_000


class PreloginIn(Strict):
    email: LooseEmail


class KekBlobs(Strict):
    priv_enc_by_kek: EncBlob
    priv_sign_by_kek: EncBlob
    vault_key_by_kek: EncBlob


class RecoveryBlobs(Strict):
    priv_enc_by_recovery: EncBlob
    priv_sign_by_recovery: EncBlob
    vault_key_by_recovery: EncBlob


class RegisterIn(KekBlobs, RecoveryBlobs):
    name: str = Field(min_length=1, max_length=100)
    email: Email
    salt: Salt16
    iterations: int = Field(ge=MIN_ITERATIONS, le=MAX_ITERATIONS)
    auth_key: Key32
    recovery_auth: Key32
    public_enc_key: SpkiRsa
    public_sign_key: SpkiEc
    password_score: int = Field(ge=0, le=4)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("name required")
        return v

    @field_validator("public_enc_key")
    @classmethod
    def _enc(cls, v: str) -> str:
        check_public_enc_key(v)
        return v

    @field_validator("public_sign_key")
    @classmethod
    def _sign(cls, v: str) -> str:
        check_public_sign_key(v)
        return v


class CodeIn(Strict):
    code: TotpCode


class CodeOrBackup(Strict):
    code: TotpCode | None = None
    backup_code: BackupCodeStr | None = None

    @model_validator(mode="after")
    def _one(self) -> CodeOrBackup:
        if (self.code is None) == (self.backup_code is None):
            raise ValueError("give exactly one of code or backup_code")
        return self


class LoginIn(Strict):
    email: LooseEmail
    auth_key: Key32


class RecoverStartIn(Strict):
    email: LooseEmail
    recovery_auth: Key32


class RecoverCompleteIn(CodeOrBackup, KekBlobs):
    salt: Salt16
    iterations: int = Field(ge=MIN_ITERATIONS, le=MAX_ITERATIONS)
    auth_key: Key32
    password_score: int = Field(ge=0, le=4)

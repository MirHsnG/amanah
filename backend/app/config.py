"""Configuration from the environment (SDS 4).

The app refuses to start when a secret is missing or weak (NFR-SEC-04): a
server that silently ran with a default key would sign audit entries and fake
salts with a value anyone can read in the source code.
"""

from __future__ import annotations

import base64
import binascii
from functools import lru_cache
from pathlib import Path

from cryptography.fernet import Fernet
from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
MIN_SECRET_BYTES = 32


def _decode_secret(value: str) -> bytes:
    """Accept standard or URL-safe base64, with or without padding."""
    padded = value + "=" * (-len(value) % 4)
    try:
        return base64.urlsafe_b64decode(padded.replace("+", "-").replace("/", "_"))
    except (binascii.Error, ValueError) as exc:
        raise ValueError("must be base64") from exc


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="AMANAH_",
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    secret_key: str = Field(min_length=1)
    audit_key: str = Field(min_length=1)
    totp_key: str = Field(min_length=1)
    data_dir: Path = BACKEND_DIR.parent / "data"
    https: bool = False
    demo_mode: bool = False
    max_file_mb: int = 50
    quota_mb: int = 1024
    quick_max_mb: int = 10
    quick_total_mb: int = 500

    @field_validator("secret_key", "audit_key")
    @classmethod
    def _strong_secret(cls, value: str) -> str:
        if len(_decode_secret(value)) < MIN_SECRET_BYTES:
            raise ValueError(f"must decode to at least {MIN_SECRET_BYTES} random bytes")
        return value

    @field_validator("totp_key")
    @classmethod
    def _fernet_key(cls, value: str) -> str:
        try:
            Fernet(value.encode())
        except (ValueError, binascii.Error) as exc:
            raise ValueError("must be a Fernet key (run `amanah init-env`)") from exc
        return value

    @field_validator("data_dir")
    @classmethod
    def _absolute_data_dir(cls, value: Path) -> Path:
        return value if value.is_absolute() else (BACKEND_DIR / value).resolve()

    @model_validator(mode="after")
    def _distinct_keys(self) -> Settings:
        # The audit chain must not be forgeable by someone who only learned the
        # general secret key, so the two keys have to differ (D-11).
        if _decode_secret(self.secret_key) == _decode_secret(self.audit_key):
            raise ValueError("AMANAH_AUDIT_KEY must differ from AMANAH_SECRET_KEY")
        return self

    @property
    def secret_bytes(self) -> bytes:
        return _decode_secret(self.secret_key)

    @property
    def audit_bytes(self) -> bytes:
        return _decode_secret(self.audit_key)

    @property
    def db_path(self) -> Path:
        return self.data_dir / "amanah.db"

    @property
    def blob_dir(self) -> Path:
        return self.data_dir / "blobs"


@lru_cache
def get_settings() -> Settings:
    return Settings()

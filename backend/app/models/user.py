from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import UTCDateTime, new_id, utcnow


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(10), default="user")  # user | admin
    status: Mapped[str] = mapped_column(String(12), default="pending_2fa")  # | active
    kdf_salt: Mapped[str] = mapped_column(String(64))
    kdf_iterations: Mapped[int] = mapped_column(Integer)
    auth_hash: Mapped[str] = mapped_column(String(255))
    recovery_auth_hash: Mapped[str] = mapped_column(String(255))
    public_enc_key: Mapped[str] = mapped_column(String(1024))
    public_sign_key: Mapped[str] = mapped_column(String(256))
    # Each {iv, ct}: private material encrypted in the browser (SDS 5.3).
    priv_enc_by_kek: Mapped[dict[str, Any]] = mapped_column(JSON)
    priv_sign_by_kek: Mapped[dict[str, Any]] = mapped_column(JSON)
    vault_key_by_kek: Mapped[dict[str, Any]] = mapped_column(JSON)
    priv_enc_by_recovery: Mapped[dict[str, Any]] = mapped_column(JSON)
    priv_sign_by_recovery: Mapped[dict[str, Any]] = mapped_column(JSON)
    vault_key_by_recovery: Mapped[dict[str, Any]] = mapped_column(JSON)
    totp_secret_enc: Mapped[str] = mapped_column(String(255))
    totp_last_step: Mapped[int] = mapped_column(Integer, default=0)
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    force_password_change: Mapped[bool] = mapped_column(Boolean, default=False)
    recovery_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    password_score: Mapped[int] = mapped_column(Integer, default=0)
    settings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    activated_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    last_login_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class BackupCode(Base):
    __tablename__ = "backup_codes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hmac: Mapped[str] = mapped_column(String(64))
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)


class KnownDevice(Base):
    __tablename__ = "known_devices"

    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    device_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    first_seen_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    severity: Mapped[str] = mapped_column(String(8))  # info | warning | high
    kind: Mapped[str] = mapped_column(String(32))
    message: Mapped[str] = mapped_column(String(300))
    ref_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    acknowledged_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

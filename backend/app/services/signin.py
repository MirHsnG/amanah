"""Shared sign-in logic: lockout counting, second-factor checks, device alerts (SDS 6.4)."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Alert, BackupCode, KnownDevice, User
from app.models.base import utcnow
from app.services import audit, totp
from app.services.audit import Actor
from app.services.encoding import b64u_encode

MAX_FAILURES = 5
LOCK_FOR = timedelta(minutes=15)


def fake_salt(settings: Settings, email: str) -> str:
    """Stable per-email salt for unknown accounts so prelogin looks the same (INV-12)."""
    mac = hmac.new(settings.secret_bytes, b"fake-salt|" + email.encode(), hashlib.sha256)
    return b64u_encode(mac.digest()[:16])


def record_failure(db: Session, settings: Settings, user: User, actor: Actor, reason: str) -> bool:
    """Count one failed password/code attempt; lock at 5 (FR-AUTH-06). True if now locked."""
    user.failed_attempts += 1
    audit.append(
        db, settings, actor, "signin_failed",
        target_type="user", target_id=user.id, details={"reason": reason},
    )  # fmt: skip
    if user.failed_attempts >= MAX_FAILURES:
        user.locked_until = utcnow() + LOCK_FOR
        user.failed_attempts = 0
        audit.append(
            db, settings, actor, "account_locked",
            target_type="user", target_id=user.id, details={"minutes": 15},
        )  # fmt: skip
        return True
    return False


def check_totp(settings: Settings, user: User, code: str) -> bool:
    secret = totp.decrypt_secret(settings, user.totp_secret_enc)
    step = totp.verify_code(secret, code, user.totp_last_step)
    if step is None:
        return False
    user.totp_last_step = step  # replay guard: this and older steps are now spent
    return True


def use_backup_code(db: Session, settings: Settings, user: User, code: str) -> bool:
    mac = totp.backup_code_hmac(settings, code)
    rows = db.scalars(
        select(BackupCode).where(BackupCode.user_id == user.id, BackupCode.used_at.is_(None))
    ).all()
    match = None
    for row in rows:  # compare every row so timing does not depend on position
        if hmac.compare_digest(row.code_hmac, mac):
            match = row
    if match is None:
        return False
    match.used_at = utcnow()
    return True


def check_second_factor(
    db: Session, settings: Settings, user: User, code: str | None, backup_code: str | None
) -> str | None:
    """Return 'totp' or 'backup_code' on success, None on failure (does not count failures)."""
    if code is not None and check_totp(settings, user, code):
        return "totp"
    if backup_code is not None and use_backup_code(db, settings, user, backup_code):
        return "backup_code"
    return None


def issue_backup_codes(db: Session, settings: Settings, user: User) -> list[str]:
    for old in db.scalars(select(BackupCode).where(BackupCode.user_id == user.id)):
        db.delete(old)
    codes = totp.generate_backup_codes()
    for c in codes:
        db.add(BackupCode(user_id=user.id, code_hmac=totp.backup_code_hmac(settings, c)))
    return [totp.format_backup_code(c) for c in codes]


def note_device(
    db: Session, settings: Settings, user: User, device_id: str | None, actor: Actor
) -> str:
    """Remember the device; alert on a new one (FR-AUTH-11). Returns the device id to set."""
    from app.services.sessions import device_hash

    device_id = (
        device_id if device_id and len(device_id) <= 64 else b64u_encode(secrets.token_bytes(16))
    )
    dh = device_hash(device_id)
    now = utcnow()
    known = db.get(KnownDevice, (user.id, dh))
    if known is not None:
        known.last_seen_at = now
        return device_id
    had_devices = db.scalar(select(KnownDevice.device_hash).where(KnownDevice.user_id == user.id))
    db.add(KnownDevice(user_id=user.id, device_hash=dh, first_seen_at=now, last_seen_at=now))
    if had_devices is not None:
        where = actor.user_agent or "an unknown browser"
        db.add(
            Alert(
                user_id=user.id,
                severity="warning",
                kind="new_signin",
                message=f"New sign-in from {where} ({actor.ip or 'unknown IP'}).",
            )
        )
        audit.append(
            db, settings, actor, "new_device", target_type="user", target_id=user.id,
            details={"device": where},
        )  # fmt: skip
    return device_id

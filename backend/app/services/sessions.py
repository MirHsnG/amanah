"""Opaque session tokens and short-lived sign-in challenges (SDS 6.1, 6.2; D-06).

Only SHA-256(token) is stored, so a database leak does not hand out live sessions.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Challenge, SessionRow, User
from app.models.base import utcnow
from app.services.encoding import b64u_encode

SESSION_COOKIE = "amanah_session"
CHALLENGE_COOKIE = "amanah_challenge"
CSRF_COOKIE = "amanah_csrf"
DEVICE_COOKIE = "amanah_device"

ABSOLUTE_TTL = timedelta(hours=12)
IDLE_TTL = timedelta(minutes=15)
TOUCH_EVERY = timedelta(minutes=1)
CHALLENGE_TTL = timedelta(minutes=5)
MAX_CHALLENGE_ATTEMPTS = 5


def new_token() -> str:
    return b64u_encode(secrets.token_bytes(32))


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def device_hash(device_id: str) -> str:
    return hashlib.sha256(b"device|" + device_id.encode()).hexdigest()


def create_session(
    db: Session, user: User, *, ip: str | None, user_agent: str | None, device_id: str | None
) -> tuple[SessionRow, str]:
    token = new_token()
    now = utcnow()
    row = SessionRow(
        user_id=user.id,
        token_hash=token_hash(token),
        device_hash=device_hash(device_id) if device_id else None,
        ip=ip,
        user_agent=user_agent,
        created_at=now,
        last_seen_at=now,
        expires_at=now + ABSOLUTE_TTL,
    )
    db.add(row)
    db.flush()
    return row, token


def load_session(db: Session, token: str | None) -> tuple[SessionRow, User] | None:
    """Return the live session and its user, or None (fail closed, INV-11)."""
    if not token or len(token) > 64:
        return None
    row = db.scalar(select(SessionRow).where(SessionRow.token_hash == token_hash(token)))
    if row is None or row.revoked_at is not None:
        return None
    now = utcnow()
    if now >= row.expires_at or now - row.last_seen_at >= IDLE_TTL:
        return None
    user = db.get(User, row.user_id)
    if user is None or user.status != "active":
        return None
    if now - row.last_seen_at >= TOUCH_EVERY:
        row.last_seen_at = now
        db.commit()
    return row, user


def revoke(db: Session, row: SessionRow) -> None:
    row.revoked_at = utcnow()


def revoke_all(db: Session, user_id: str, *, except_id: str | None = None) -> int:
    stmt = (
        update(SessionRow)
        .where(SessionRow.user_id == user_id, SessionRow.revoked_at.is_(None))
        .values(revoked_at=utcnow())
    )
    if except_id:
        stmt = stmt.where(SessionRow.id != except_id)
    return db.execute(stmt).rowcount or 0  # type: ignore[attr-defined]


def create_challenge(
    db: Session, user: User, kind: str, data: dict[str, Any] | None = None
) -> tuple[Challenge, str]:
    # One open challenge of a kind per user: starting again burns the old one.
    for old in db.scalars(select(Challenge).where(Challenge.user_id == user.id)):
        db.delete(old)
    token = new_token()
    ch = Challenge(
        user_id=user.id,
        kind=kind,
        token_hash=token_hash(token),
        attempts=0,
        data=data or {},
        expires_at=utcnow() + CHALLENGE_TTL,
    )
    db.add(ch)
    db.flush()
    return ch, token


def load_challenge(db: Session, token: str | None, kind: str) -> Challenge | None:
    if not token or len(token) > 64:
        return None
    ch = db.scalar(select(Challenge).where(Challenge.token_hash == token_hash(token)))
    if ch is None or not hmac.compare_digest(ch.kind, kind) or utcnow() >= ch.expires_at:
        return None
    return ch


def is_locked(user: User, now: datetime | None = None) -> bool:
    now = now or utcnow()
    return user.locked_until is not None and user.locked_until > now

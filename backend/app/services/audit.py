"""Append-only, HMAC hash-chained audit log (SDS 11, INV-09, FR-AUD-*).

canonical = JSON {seq, ts, actor_id, actor_label, ip, event, target_type,
                  target_id, details}, sorted keys, no spaces, ensure_ascii=False
hash      = HMAC-SHA256(AUDIT_KEY, prev_hash_bytes || canonical_bytes)

An HMAC (not a plain hash) means someone who can edit the database but does
not hold AUDIT_KEY cannot recompute a valid chain after changing a row (D-11).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import threading
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import event as sa_event
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import AuditEntry
from app.models.base import utcnow

GENESIS = "00" * 32

# Keys that must never appear in details (FR-AUD-06). Checked recursively.
FORBIDDEN_DETAIL_KEYS = {
    "password",
    "auth_key",
    "new_auth_key",
    "recovery_auth",
    "token",
    "access_token",
    "code",
    "backup_code",
    "secret",
    "key",
    "file_key",
    "wrapped_key",
    "wrapped_share",
    "kek",
    "name",
    "filename",
    "meta",
    "meta_ct",
    "email",
}
MAX_DETAIL_STR = 100

EVENTS = {
    "user_registered", "totp_enabled", "signin_success", "signin_failed", "account_locked",
    "backup_code_used", "new_device", "recovery_failed", "account_recovered", "signout",
    "session_revoked", "password_changed", "recovery_key_regenerated",
    "backup_codes_regenerated", "totp_reset", "signin_disowned", "data_exported",
    "account_deleted", "file_uploaded", "file_moved", "file_renamed", "classification_changed",
    "version_uploaded", "file_downloaded", "integrity_failure", "key_rotated", "file_trashed",
    "file_restored", "file_deleted", "share_created", "share_updated", "share_revoked",
    "link_created", "link_extended", "link_revoked", "link_opened", "link_downloaded",
    "quick_share_created", "access_requested", "access_approved", "access_denied",
    "admin_role_changed", "admin_user_locked", "admin_user_unlocked", "admin_user_signout",
    "admin_user_deleted", "audit_verified", "canary_created", "canary_triggered",
    "lab_action", "csrf_rejected", "bad_signature",
}  # fmt: skip

# One writer at a time so two transactions never compute the same seq (no forks).
_chain_lock = threading.Lock()
_LOCK_FLAG = "audit_chain_lock"


@dataclass(frozen=True)
class Actor:
    id: str | None
    label: str  # user | admin | visitor | system
    ip: str | None = None
    user_agent: str | None = None


SYSTEM = Actor(id=None, label="system")


def _check_details(value: Any, path: str = "") -> Any:
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if str(k).lower() in FORBIDDEN_DETAIL_KEYS:
                raise ValueError(f"audit details may not contain '{path}{k}'")
            out[str(k)] = _check_details(v, f"{path}{k}.")
        return out
    if isinstance(value, list):
        return [_check_details(v, path) for v in value]
    if isinstance(value, str) and len(value) > MAX_DETAIL_STR:
        return value[:MAX_DETAIL_STR]
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    raise ValueError("audit details must be JSON scalars, lists or objects")


def canonical(
    *,
    seq: int,
    ts: datetime,
    actor_id: str | None,
    actor_label: str,
    ip: str | None,
    event: str,
    target_type: str | None,
    target_id: str | None,
    details: dict[str, Any],
) -> bytes:
    doc = {
        "seq": seq,
        "ts": ts.isoformat(),
        "actor_id": actor_id,
        "actor_label": actor_label,
        "ip": ip,
        "event": event,
        "target_type": target_type,
        "target_id": target_id,
        "details": details,
    }
    return json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def compute_hash(key: bytes, prev_hash: str, canon: bytes) -> str:
    return hmac.new(key, bytes.fromhex(prev_hash) + canon, hashlib.sha256).hexdigest()


def _entry_hash(key: bytes, e: AuditEntry) -> str:
    canon = canonical(
        seq=e.seq,
        ts=e.ts,
        actor_id=e.actor_id,
        actor_label=e.actor_label,
        ip=e.ip,
        event=e.event,
        target_type=e.target_type,
        target_id=e.target_id,
        details=e.details or {},
    )
    return compute_hash(key, e.prev_hash, canon)


def _release(session: Session) -> None:
    if session.info.pop(_LOCK_FLAG, False):
        _chain_lock.release()


def _on_transaction_end(session: Session, transaction: Any) -> None:
    # Fires for commit, rollback and close alike; only the outermost
    # transaction ending means the entries are durable (or gone).
    if transaction.parent is None:
        _release(session)


def _hold_lock_until_transaction_ends(db: Session) -> None:
    if db.info.get(_LOCK_FLAG):
        return  # this transaction already holds it (several entries in one request)
    # Lock order is always: SQLite write lock (BEGIN IMMEDIATE, taken by opening
    # the transaction) first, then the chain lock. Never the other way round.
    db.connection()
    if not _chain_lock.acquire(timeout=10):
        raise RuntimeError("audit log busy")
    db.info[_LOCK_FLAG] = True
    if not sa_event.contains(db, "after_transaction_end", _on_transaction_end):
        sa_event.listen(db, "after_transaction_end", _on_transaction_end)


def release_if_held(db: Session) -> None:
    """Safety net called when a request's session closes."""
    _release(db)


def append(
    db: Session,
    settings: Settings,
    actor: Actor,
    event: str,
    *,
    target_type: str | None = None,
    target_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditEntry:
    """Add one entry inside the caller's transaction (the caller commits)."""
    if event not in EVENTS:
        raise ValueError(f"unknown audit event {event!r}")
    clean = _check_details(details or {})
    _hold_lock_until_transaction_ends(db)
    last = db.execute(
        select(AuditEntry.seq, AuditEntry.hash).order_by(AuditEntry.seq.desc()).limit(1)
    ).first()
    seq = (last[0] + 1) if last else 1
    prev = last[1] if last else GENESIS
    ts = utcnow()
    entry = AuditEntry(
        seq=seq,
        ts=ts,
        actor_id=actor.id,
        actor_label=actor.label,
        ip=actor.ip,
        user_agent=actor.user_agent,
        event=event,
        target_type=target_type,
        target_id=target_id,
        details=clean,
        prev_hash=prev,
    )
    entry.hash = _entry_hash(settings.audit_bytes, entry)
    db.add(entry)
    db.flush()
    return entry


@dataclass
class VerifyResult:
    ok: bool
    checked: int
    first_bad_seq: int | None = None
    reason: str | None = None
    head_hash: str | None = None


def verify(db: Session, settings: Settings) -> VerifyResult:
    """Walk the whole chain: contiguity (deletions), prev links (reorders), HMACs (edits)."""
    key = settings.audit_bytes
    expected_prev = GENESIS
    expected_seq = 1
    checked = 0
    for e in db.scalars(select(AuditEntry).order_by(AuditEntry.seq)).yield_per(500):
        if e.seq != expected_seq:
            return VerifyResult(False, checked, expected_seq, "entry missing (gap in sequence)")
        if e.prev_hash != expected_prev:
            return VerifyResult(False, checked, e.seq, "link to previous entry broken")
        if not hmac.compare_digest(_entry_hash(key, e), e.hash):
            return VerifyResult(False, checked, e.seq, "entry was altered")
        expected_prev = e.hash
        expected_seq += 1
        checked += 1
    return VerifyResult(True, checked, head_hash=expected_prev if checked else None)


def count(db: Session) -> int:
    return int(db.scalar(select(func.count()).select_from(AuditEntry)) or 0)

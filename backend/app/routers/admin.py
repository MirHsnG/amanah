"""Admin: dashboard, users, audit log, canaries (SDS 9.9; FR-ADM-*).

Admins manage accounts and read the audit log. No endpoint here returns a
wrapped key, ciphertext or encrypted metadata (INV-10).
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, Form, Query, UploadFile
from fastapi import File as FormFile
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, get_app_settings, require_admin
from app.errors import AppError, Conflict, NotFound
from app.models import (
    Alert,
    AuditEntry,
    File,
    FileKey,
    FileVersion,
    ShareLink,
    User,
)
from app.models.base import utcnow
from app.routers.account import _parse_date, entry_out
from app.schemas.common import Strict
from app.schemas.files import UploadMeta
from app.services import audit, sessions, storage
from app.services import files as fs
from app.services.shred import shred_user

router = APIRouter(prefix="/admin", tags=["admin"])


class UserPatch(Strict):
    role: str | None = Field(default=None, pattern="^(user|admin)$")
    locked: bool | None = None


@router.get("/stats")
def stats(
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    now = utcnow()
    day = now - timedelta(hours=24)

    def count(stmt: Any) -> int:
        return int(db.scalar(stmt) or 0)

    series = []
    for i in range(6, -1, -1):
        start = (now - timedelta(days=i)).replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)
        ok = count(
            select(func.count()).where(
                AuditEntry.event == "signin_success", AuditEntry.ts >= start, AuditEntry.ts < end
            )
        )
        bad = count(
            select(func.count()).where(
                AuditEntry.event == "signin_failed", AuditEntry.ts >= start, AuditEntry.ts < end
            )
        )
        series.append({"date": start.date().isoformat(), "success": ok, "failed": bad})
    return {
        "users": count(select(func.count()).select_from(User).where(User.status == "active")),
        "files": count(select(func.count()).select_from(File).where(File.deleted_at.is_(None))),
        "storage_bytes": count(select(func.coalesce(func.sum(FileVersion.blob_size), 0))),
        "active_links": count(
            select(func.count())
            .select_from(ShareLink)
            .where(ShareLink.revoked_at.is_(None), ShareLink.expires_at > now)
        ),
        "failed_signins_24h": count(
            select(func.count()).where(AuditEntry.event == "signin_failed", AuditEntry.ts >= day)
        ),
        "locked_accounts": count(
            select(func.count()).select_from(User).where(User.locked_until > now)
        ),
        "integrity_failures": count(
            select(func.count()).where(AuditEntry.event == "integrity_failure")
        ),
        "canary_alerts": count(
            select(func.count()).select_from(Alert).where(Alert.kind == "canary")
        ),
        "audit_entries": audit.count(db),
        "signins_7d": series,
    }


def _user_row(db: Session, u: User) -> dict[str, Any]:
    files = db.scalar(select(func.count()).select_from(File).where(File.owner_id == u.id))
    return {
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "role": u.role,
        "status": u.status,
        "totp_enabled": u.status == "active",  # INV-08: active implies 2FA
        "locked": sessions.is_locked(u),
        "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        "created_at": u.created_at.isoformat(),
        "file_count": files or 0,
        "storage_bytes": fs.used_bytes(db, u.id),
    }


@router.get("/users")
def list_users(auth: Auth = Depends(require_admin), db: Session = Depends(get_db)) -> list[Any]:
    return [_user_row(db, u) for u in db.scalars(select(User).order_by(User.created_at))]


@router.get("/users/{user_id}/files")
def user_files(
    user_id: str, auth: Auth = Depends(require_admin), db: Session = Depends(get_db)
) -> list[Any]:
    """FR-ADM-05: metadata only. Names stay encrypted; no keys, no ciphertext."""
    rows = db.scalars(select(File).where(File.owner_id == user_id)).all()
    out = []
    for f in rows:
        v = db.get(FileVersion, f.current_version_id) if f.current_version_id else None
        out.append(
            {
                "id": f.id,
                "name": "Encrypted",
                "classification": f.classification,
                "size": v.blob_size if v else 0,
                "created_at": f.created_at.isoformat(),
                "deleted": f.deleted_at is not None,
                "content": "Encrypted, no key available to admin",
            }
        )
    return out


def _target(db: Session, auth: Auth, user_id: str) -> User:
    u = db.get(User, user_id)
    if u is None:
        raise NotFound()
    return u


@router.patch("/users/{user_id}")
def update_user(
    user_id: str,
    body: UserPatch,
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    u = _target(db, auth, user_id)
    if u.id == auth.user.id and (body.role == "user" or body.locked):
        raise AppError("You cannot demote or lock yourself.", code="self_action")
    if body.role is not None and body.role != u.role:
        u.role = body.role
        audit.append(
            db, settings, auth.actor, "admin_role_changed", target_type="user", target_id=u.id,
            details={"role": body.role},
        )  # fmt: skip
    if body.locked is True:
        u.locked_until = utcnow() + timedelta(days=3650)
        sessions.revoke_all(db, u.id)
        audit.append(
            db, settings, auth.actor, "admin_user_locked", target_type="user", target_id=u.id
        )
    elif body.locked is False:
        u.locked_until = None
        u.failed_attempts = 0
        audit.append(
            db, settings, auth.actor, "admin_user_unlocked", target_type="user", target_id=u.id
        )
    db.commit()
    return _user_row(db, u)


@router.post("/users/{user_id}/signout")
def force_signout(
    user_id: str,
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, int]:
    u = _target(db, auth, user_id)
    n = sessions.revoke_all(db, u.id, except_id=auth.session.id if u.id == auth.user.id else None)
    audit.append(
        db, settings, auth.actor, "admin_user_signout", target_type="user", target_id=u.id,
        details={"count": n},
    )  # fmt: skip
    db.commit()
    return {"revoked": n}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: str,
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    u = _target(db, auth, user_id)
    if u.id == auth.user.id:
        raise AppError("You cannot delete yourself here.", code="self_action")
    audit.append(db, settings, auth.actor, "admin_user_deleted", target_type="user", target_id=u.id)
    paths = shred_user(db, settings, u, auth.actor)
    db.commit()
    fs.remove_blobs(settings, paths)
    return {"ok": True}


@router.get("/audit")
def audit_log(
    event: str | None = Query(default=None, max_length=40),
    actor: str | None = Query(default=None, max_length=36),
    from_: str | None = Query(default=None, alias="from", max_length=40),
    to: str | None = Query(default=None, max_length=40),
    page: int = Query(default=1, ge=1, le=100000),
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    size = 50
    stmt = select(AuditEntry)
    if event:
        stmt = stmt.where(AuditEntry.event == event)
    if actor:
        stmt = stmt.where(AuditEntry.actor_id == actor)
    if (s := _parse_date(from_)) is not None:
        stmt = stmt.where(AuditEntry.ts >= s)
    if (e := _parse_date(to)) is not None:
        stmt = stmt.where(AuditEntry.ts <= e)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(AuditEntry.seq.desc()).offset((page - 1) * size).limit(size))
    head = db.scalar(select(AuditEntry.hash).order_by(AuditEntry.seq.desc()).limit(1))
    return {
        "total": total,
        "page": page,
        "page_size": size,
        "head_hash": head,
        "entries": [{**entry_out(r), "actor_id": r.actor_id, "hash": r.hash} for r in rows],
    }


@router.post("/audit/verify")
def verify_audit(
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    result = audit.verify(db, settings)
    audit.append(
        db, settings, auth.actor, "audit_verified",
        details={"ok": result.ok, "checked": result.checked, "first_bad_seq": result.first_bad_seq},
    )  # fmt: skip
    db.commit()
    return {
        "ok": result.ok,
        "checked": result.checked,
        "first_bad_seq": result.first_bad_seq,
        "reason": result.reason,
        "head_hash": result.head_hash,
    }


@router.get("/alerts")
def system_alerts(auth: Auth = Depends(require_admin), db: Session = Depends(get_db)) -> list[Any]:
    rows = db.scalars(
        select(Alert)
        .where(Alert.severity.in_(["high", "warning"]))
        .order_by(Alert.created_at.desc())
        .limit(50)
    )
    return [
        {
            "id": a.id,
            "severity": a.severity,
            "kind": a.kind,
            "message": a.message,
            "ref_id": a.ref_id,
            "user": fs.person(db, a.user_id) if a.user_id else None,
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


@router.post("/canaries")
def create_canary(
    meta: str = Form(...),
    blob: UploadFile = FormFile(...),
    auth: Auth = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """FR-ADM-04: a decoy file owned by the admin. Any access by others raises an alert."""
    m = fs.parse_meta(UploadMeta, meta)
    if db.get(File, m.file_id) is not None or db.get(FileVersion, m.version_id) is not None:
        raise Conflict("That id is already used.", code="duplicate_id")
    stored, content_hash, meta_hash = fs.store_verified_blob(
        db, settings, auth.actor, blob=blob, file_id=m.file_id, version_id=m.version_id,
        signer=auth.user, meta_ct=m.meta_ct, signature=m.signature,
        max_bytes=storage.max_ciphertext(settings.max_file_mb),
    )  # fmt: skip
    try:
        f = File(
            id=m.file_id, owner_id=auth.user.id, classification=m.classification, key_epoch=1,
            current_version_id=m.version_id, is_canary=True,
        )  # fmt: skip
        db.add(f)
        db.flush()
        db.add(
            FileVersion(
                id=m.version_id, file_id=f.id, version_no=1, uploader_id=auth.user.id,
                signer_id=auth.user.id, content_iv=m.content_iv, meta_iv=m.meta_iv,
                meta_ct=m.meta_ct, blob_path=stored.rel_path, blob_size=stored.size,
                content_sha256=content_hash, meta_sha256=meta_hash, signature=m.signature,
            )
        )  # fmt: skip
        db.add(
            FileKey(
                file_id=f.id, user_id=auth.user.id, key_epoch=1, wrapped_key=m.wrapped_key,
                role="owner", granted_by=auth.user.id,
            )
        )  # fmt: skip
        audit.append(db, settings, auth.actor, "canary_created", target_type="file", target_id=f.id)
        db.commit()
    except BaseException:
        db.rollback()
        storage.delete(settings, stored.rel_path)
        raise
    return {"id": f.id}

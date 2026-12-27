"""Sharing with people (SDS 9.5; FR-SHR-01..06). The server stores only wrapped keys."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, current_auth, get_app_settings
from app.errors import AppError, Conflict, NotFound
from app.models import File, FileKey, User
from app.models.base import utcnow
from app.schemas.sharing import ShareIn, SharePatch
from app.services import audit
from app.services import files as fs
from app.services.access import Action, require, share_is_valid

router = APIRouter(tags=["shares"])


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _share_out(db: Session, k: FileKey, f: File) -> dict[str, Any]:
    return {
        "id": k.id,
        "file_id": k.file_id,
        "recipient": fs.person(db, k.user_id),
        "role": k.role,
        "expires_at": k.expires_at.isoformat() if k.expires_at else None,
        "max_downloads": k.max_downloads,
        "downloads": k.downloads,
        "allow_reshare": k.allow_reshare,
        "granted_by": k.granted_by,
        "valid": share_is_valid(k, f),
        "created_at": k.created_at.isoformat(),
    }


@router.get("/files/{file_id}/shares")
def list_shares(
    file_id: str, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> list[Any]:
    f = db.get(File, file_id)
    require(db, auth.user, Action.REVOKE, f)  # owner only
    assert f is not None  # noqa: S101
    rows = db.scalars(select(FileKey).where(FileKey.file_id == f.id, FileKey.role != "owner"))
    return [_share_out(db, k, f) for k in rows]


@router.post("/files/{file_id}/shares")
def create_share(
    file_id: str,
    body: ShareIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    f = db.get(File, file_id)
    grant = require(db, auth.user, Action.SHARE, f)
    assert f is not None  # noqa: S101
    recipient = db.get(User, body.recipient_id)
    if recipient is None or recipient.status != "active":
        raise NotFound("No active user with that id.")
    if recipient.id in (auth.user.id, f.owner_id):
        raise AppError("You cannot share a file with its owner.", code="invalid_recipient")
    expires = _aware(body.expires_at)
    if expires is not None and expires <= utcnow():
        raise AppError("The expiry must be in the future.", code="invalid_expiry")
    role, allow_reshare, max_dl = body.role, body.allow_reshare, body.max_downloads
    if grant.share is not None:
        # A re-sharer can pass on at most what they hold, and never the right to re-share.
        mine = grant.share
        if mine.role == "viewer":
            role = "viewer"
        allow_reshare = False
        if mine.expires_at is not None and (expires is None or expires > mine.expires_at):
            expires = mine.expires_at
    if db.scalar(select(FileKey).where(FileKey.file_id == f.id, FileKey.user_id == recipient.id)):
        raise Conflict("This person already has access.", code="already_shared")
    k = FileKey(
        file_id=f.id, user_id=recipient.id, key_epoch=f.key_epoch, wrapped_key=body.wrapped_key,
        role=role, granted_by=auth.user.id, allow_reshare=allow_reshare, expires_at=expires,
        max_downloads=max_dl, downloads=0,
    )  # fmt: skip
    db.add(k)
    db.flush()
    audit.append(
        db, settings, auth.actor, "share_created", target_type="file", target_id=f.id,
        details={"share_id": k.id, "recipient_id": recipient.id, "role": role},
    )  # fmt: skip
    db.commit()
    return _share_out(db, k, f)


def _share_and_file(db: Session, share_id: str) -> tuple[FileKey, File]:
    k = db.get(FileKey, share_id)
    f = db.get(File, k.file_id) if k else None
    if k is None or f is None or k.role == "owner":
        raise NotFound()
    return k, f


@router.patch("/shares/{share_id}")
def update_share(
    share_id: str,
    body: SharePatch,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    k, f = _share_and_file(db, share_id)
    require(db, auth.user, Action.REVOKE, f)  # owner only (FR-SHR-06)
    if body.role is not None:
        k.role = body.role
    if body.clear_expiry:
        k.expires_at = None
    elif body.expires_at is not None:
        k.expires_at = _aware(body.expires_at)
    if body.max_downloads is not None:
        k.max_downloads = body.max_downloads
    if body.allow_reshare is not None:
        k.allow_reshare = body.allow_reshare
    audit.append(
        db, settings, auth.actor, "share_updated", target_type="file", target_id=f.id,
        details={"share_id": k.id, "role": k.role},
    )  # fmt: skip
    db.commit()
    return _share_out(db, k, f)


@router.delete("/shares/{share_id}")
def revoke_share(
    share_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """Owner revokes, or a recipient removes the file from their own list."""
    k, f = _share_and_file(db, share_id)
    if k.user_id != auth.user.id:
        require(db, auth.user, Action.REVOKE, f)
    db.delete(k)
    audit.append(
        db, settings, auth.actor, "share_revoked", target_type="file", target_id=f.id,
        details={"share_id": share_id, "self": k.user_id == auth.user.id},
    )  # fmt: skip
    db.commit()
    # A revoked recipient may have kept the key: offer rotation for sensitive files (FR-SHR-07).
    return {"ok": True, "rotate_suggested": f.classification in ("confidential", "restricted")}

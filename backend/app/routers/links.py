"""Share links (SDS 9.6; FR-LNK-01..05). The link secret never reaches the server."""

from __future__ import annotations

import secrets
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, current_auth, get_app_settings
from app.errors import AppError, NotFound
from app.models import File, ShareLink
from app.models.base import utcnow
from app.routers.shares import _aware
from app.schemas.sharing import LinkIn, LinkPatch
from app.services import audit
from app.services.access import Action, require
from app.services.encoding import b64u_decode, b64u_encode

router = APIRouter(tags=["links"])
MAX_LINK_DAYS = 30


def link_status(li: ShareLink) -> str:
    if li.revoked_at is not None:
        return "revoked"
    if utcnow() >= li.expires_at:
        return "expired"
    if li.max_downloads is not None and li.downloads >= li.max_downloads:
        return "exhausted"
    return "active"


def link_out(li: ShareLink) -> dict[str, Any]:
    return {
        "id": li.id,
        "file_id": li.file_id,
        "kind": li.kind,
        "has_password": li.has_password,
        "expires_at": li.expires_at.isoformat(),
        "max_downloads": li.max_downloads,
        "downloads": li.downloads,
        "one_time": li.one_time,
        "status": link_status(li),
        "created_at": li.created_at.isoformat(),
    }


def _check_expiry(expires_at: Any) -> Any:
    exp = _aware(expires_at)
    now = utcnow()
    if exp is None or exp <= now or exp > now + timedelta(days=MAX_LINK_DAYS, minutes=5):
        raise AppError("Choose an expiry within the next 30 days.", code="invalid_expiry")
    return exp


@router.post("/files/{file_id}/links")
def create_link(
    file_id: str,
    body: LinkIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    f = db.get(File, file_id)
    require(db, auth.user, Action.CREATE_LINK, f)  # owner only
    assert f is not None  # noqa: S101
    if f.classification == "restricted":
        raise AppError("Restricted files cannot have share links.", code="links_disabled")
    if body.has_password != (body.link_salt is not None):
        raise AppError("A password link needs its salt.", code="validation_error")
    if len(b64u_decode(body.wrapped_key)) != 48:
        raise AppError("Wrapped key has the wrong size.", code="validation_error")
    li = ShareLink(
        id=b64u_encode(secrets.token_bytes(16)),  # 128-bit, unguessable (FR-LNK-05)
        file_id=f.id, kind="link", created_by=auth.user.id, wrapped_key=body.wrapped_key,
        wrap_iv=body.wrap_iv, link_salt=body.link_salt, has_password=body.has_password,
        access_hash=body.access_hash, expires_at=_check_expiry(body.expires_at),
        max_downloads=1 if body.one_time else body.max_downloads, downloads=0,
        one_time=body.one_time,
    )  # fmt: skip
    db.add(li)
    db.flush()
    audit.append(
        db, settings, auth.actor, "link_created", target_type="file", target_id=f.id,
        details={"link_id": li.id, "has_password": li.has_password, "one_time": li.one_time},
    )  # fmt: skip
    db.commit()
    return link_out(li)


@router.get("/links")
def my_links(auth: Auth = Depends(current_auth), db: Session = Depends(get_db)) -> list[Any]:
    rows = db.scalars(
        select(ShareLink)
        .join(File, File.id == ShareLink.file_id)
        .where(ShareLink.created_by == auth.user.id, File.deleted_at.is_(None))
        .order_by(ShareLink.created_at.desc())
    )
    return [link_out(li) for li in rows]


def _own_link(db: Session, auth: Auth, link_id: str) -> ShareLink:
    li = db.get(ShareLink, link_id) if len(link_id) <= 32 else None
    if li is None or li.created_by != auth.user.id:
        raise NotFound()
    f = db.get(File, li.file_id)
    require(db, auth.user, Action.REVOKE, f)
    return li


@router.patch("/links/{link_id}")
def extend_link(
    link_id: str,
    body: LinkPatch,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    li = _own_link(db, auth, link_id)
    if li.revoked_at is not None:
        raise AppError("A revoked link cannot be extended.", code="link_revoked")
    li.expires_at = _check_expiry(body.expires_at)
    audit.append(
        db, settings, auth.actor, "link_extended", target_type="file", target_id=li.file_id,
        details={"link_id": li.id},
    )  # fmt: skip
    db.commit()
    return link_out(li)


@router.delete("/links/{link_id}")
def revoke_link(
    link_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    li = _own_link(db, auth, link_id)
    li.revoked_at = li.revoked_at or utcnow()
    audit.append(
        db, settings, auth.actor, "link_revoked", target_type="file", target_id=li.file_id,
        details={"link_id": li.id},
    )  # fmt: skip
    db.commit()
    return {"ok": True}

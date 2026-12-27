"""Visitor endpoints: open/download share links and Quick Share (SDS 9.7; FR-LNK-*).

No session and no CSRF token: the visitor proves possession of the link secret
with an access token derived from the URL fragment, sent only in POST bodies.
Every failure gives the same 404 so ids cannot be probed (FR-LNK-05).
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, Form, UploadFile
from fastapi import File as FormFile
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import RequestContext, get_app_settings, request_context, visitor_actor
from app.errors import Conflict, NotFound, TooLarge
from app.models import Alert, File, FileVersion, ShareLink, User
from app.models.base import utcnow
from app.schemas.sharing import AccessTokenIn, PublicIntegrityIn, QuickMeta
from app.services import audit, storage
from app.services import files as fs
from app.services.access import Action, Grant, consume_download, require
from app.services.encoding import b64u_encode
from app.services.ratelimit import limiter

router = APIRouter(prefix="/public", tags=["public"])


def _fake_salt(settings: Settings, link_id: str) -> str:
    mac = hmac.new(settings.secret_bytes, b"fake-link-salt|" + link_id.encode(), hashlib.sha256)
    return b64u_encode(mac.digest()[:16])


def _open(
    db: Session, settings: Settings, ctx: RequestContext, link_id: str, token: str, action: Action
) -> tuple[ShareLink, File, FileVersion, Grant]:
    limiter.hit("link_open_ip", ctx.ip or "-")
    li = db.get(ShareLink, link_id) if len(link_id) <= 32 else None
    f = db.get(File, li.file_id) if li else None
    if li is None or f is None:
        raise NotFound()
    grant = require(
        db, None, action, f, link=li, access_token=token, settings=settings,
        actor=visitor_actor(ctx),
    )  # fmt: skip
    v = db.get(FileVersion, f.current_version_id) if f.current_version_id else None
    if v is None:
        raise NotFound()
    return li, f, v, grant


@router.get("/links/{link_id}/info")
def link_info(
    link_id: str,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    limiter.hit("link_open_ip", ctx.ip or "-")
    li = db.get(ShareLink, link_id) if len(link_id) <= 32 else None
    if li is None:
        # Same shape as a real link: a stable fake salt (SDS 9.7).
        return {"kind": "link", "has_password": False, "link_salt": _fake_salt(settings, link_id)}
    return {"kind": li.kind, "has_password": li.has_password, "link_salt": li.link_salt}


@router.post("/links/{link_id}/open")
def open_link(
    link_id: str,
    body: AccessTokenIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    try:
        li, f, v, _ = _open(db, settings, ctx, link_id, body.access_token, Action.READ_META)
    except NotFound:
        db.commit()  # keep a canary alert if one fired
        raise
    signer = db.get(User, v.signer_id) if v.signer_id else None
    audit.append(
        db, settings, visitor_actor(ctx), "link_opened", target_type="file", target_id=f.id,
        details={"link_id": li.id},
    )  # fmt: skip
    db.commit()
    return {
        "kind": li.kind,
        "file_id": f.id,
        "version_id": v.id,
        "wrapped_key": li.wrapped_key,
        "wrap_iv": li.wrap_iv,
        "meta_ct": v.meta_ct,
        "meta_iv": v.meta_iv,
        "content_iv": v.content_iv,
        "content_sha256": v.content_sha256,
        "meta_sha256": v.meta_sha256,
        "signature": v.signature,
        "signer": (
            {"id": signer.id, "name": signer.name, "public_sign_key": signer.public_sign_key}
            if signer
            else None
        ),
        "size": v.blob_size,
        "expires_at": li.expires_at.isoformat(),
        "downloads_left": (li.max_downloads - li.downloads) if li.max_downloads else None,
    }


@router.post("/links/{link_id}/download")
def download_link(
    link_id: str,
    body: AccessTokenIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> StreamingResponse:
    try:
        li, f, v, grant = _open(db, settings, ctx, link_id, body.access_token, Action.DOWNLOAD)
    except NotFound:
        db.commit()
        raise
    consume_download(grant)  # one-time links are revoked in the same transaction
    audit.append(
        db, settings, visitor_actor(ctx), "link_downloaded", target_type="file", target_id=f.id,
        details={"link_id": li.id, "downloads": li.downloads},
    )  # fmt: skip
    db.commit()
    return StreamingResponse(
        storage.iter_blob(settings, v.blob_path),
        media_type="application/octet-stream",
        headers={"Content-Length": str(v.blob_size)},
    )


@router.post("/links/{link_id}/integrity-failure")
def link_integrity_failure(
    link_id: str,
    body: PublicIntegrityIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, bool]:
    """The visitor's browser refused a tampered file (INV-06). Needs the token, but
    not downloads left: the failed download already used one."""
    limiter.hit("link_open_ip", ctx.ip or "-")
    li = db.get(ShareLink, link_id) if len(link_id) <= 32 else None
    from app.services.access import link_token_ok

    if li is None or not link_token_ok(li, body.access_token):
        raise NotFound()
    audit.append(
        db, settings, visitor_actor(ctx), "integrity_failure", target_type="file",
        target_id=li.file_id, details={"link_id": li.id, "reason": body.reason},
    )  # fmt: skip
    f = db.get(File, li.file_id)
    if f is not None and f.owner_id:
        db.add(
            Alert(
                user_id=f.owner_id, severity="high", kind="integrity_failure",
                message="A share-link download of your file failed its integrity check.",
                ref_id=f.id,
            )
        )  # fmt: skip
    db.commit()
    return {"ok": True}


@router.post("/quick")
def quick_share(
    meta: str = Form(...),
    blob: UploadFile = FormFile(...),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    """FR-LNK-06: anonymous, unsigned, ≤10 MB, ≤7 days, ≤10 downloads, 5/hour/IP."""
    limiter.hit("quick_upload_ip", ctx.ip or "-")
    m = fs.parse_meta(QuickMeta, meta)
    if db.get(File, m.file_id) is not None or db.get(FileVersion, m.version_id) is not None:
        raise Conflict("That id is already used.", code="duplicate_id")
    total = db.scalar(
        select(func.coalesce(func.sum(FileVersion.blob_size), 0))
        .join(File, File.id == FileVersion.file_id)
        .where(File.is_anonymous.is_(True))
    )
    if int(total or 0) > settings.quick_total_mb * 1024 * 1024:
        raise TooLarge("Quick Share is full right now. Please try again later.")
    stored, content_hash, meta_hash = fs.store_verified_blob(
        db, settings, visitor_actor(ctx), blob=blob, file_id=m.file_id, version_id=m.version_id,
        signer=None, meta_ct=m.meta_ct, signature=None,
        max_bytes=storage.max_ciphertext(settings.quick_max_mb),
    )  # fmt: skip
    try:
        now = utcnow()
        f = File(
            id=m.file_id, owner_id=None, classification="internal", key_epoch=1,
            current_version_id=m.version_id, is_anonymous=True, created_at=now, updated_at=now,
        )  # fmt: skip
        db.add(f)
        db.flush()
        db.add(
            FileVersion(
                id=m.version_id, file_id=f.id, version_no=1, uploader_id=None, signer_id=None,
                content_iv=m.content_iv, meta_iv=m.meta_iv, meta_ct=m.meta_ct,
                blob_path=stored.rel_path, blob_size=stored.size, content_sha256=content_hash,
                meta_sha256=meta_hash, signature=None,
            )
        )  # fmt: skip
        ip_hash = hmac.new(
            settings.secret_bytes, b"ip|" + (ctx.ip or "-").encode(), hashlib.sha256
        ).hexdigest()
        li = ShareLink(
            id=b64u_encode(secrets.token_bytes(16)), file_id=f.id, kind="quick", created_by=None,
            wrapped_key=None, wrap_iv=None, link_salt=None, has_password=False,
            access_hash=m.access_hash, expires_at=now + timedelta(hours=m.expires_in_hours),
            max_downloads=m.max_downloads, downloads=0, one_time=False, creator_ip_hash=ip_hash,
        )  # fmt: skip
        db.add(li)
        db.flush()
        audit.append(
            db, settings, visitor_actor(ctx), "quick_share_created", target_type="file",
            target_id=f.id, details={"size": stored.size, "hours": m.expires_in_hours},
        )  # fmt: skip
        db.commit()
    except BaseException:
        db.rollback()
        storage.delete(settings, stored.rel_path)
        raise
    return {"id": li.id, "expires_at": li.expires_at.isoformat()}

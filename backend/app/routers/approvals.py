"""Access requests for Restricted files, approved 2-of-3 (SDS 5.8, 9.8; FR-APR-*).

No single approver can open the file: each holds one Shamir share. An approval
re-wraps that share for the requester; with two, the requester's browser
rebuilds the key and downloads once within 24 hours.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, current_auth, get_app_settings
from app.errors import Conflict, NotFound
from app.models import AccessRequest, ApprovalVote, File, FileVersion, RestrictedShare, User
from app.models.base import utcnow
from app.schemas.approvals import ApproveIn, RequestIn
from app.services import audit
from app.services import files as fs
from app.services.access import Action, require

router = APIRouter(tags=["approvals"])
GRANT_TTL = timedelta(hours=24)
NEEDED = 2


def _votes(db: Session, req: AccessRequest) -> list[ApprovalVote]:
    return list(db.scalars(select(ApprovalVote).where(ApprovalVote.request_id == req.id)))


def _out(db: Session, req: AccessRequest, me: User) -> dict[str, Any]:
    votes = _votes(db, req)
    f = db.get(File, req.file_id)
    mine = next((v.decision for v in votes if v.approver_id == me.id), None)
    return {
        "id": req.id,
        "file_id": req.file_id,
        "owner": fs.person(db, f.owner_id) if f else None,
        "requester": fs.person(db, req.requester_id),
        "reason": req.reason,
        "status": req.status,
        "approvals": sum(v.decision == "approve" for v in votes),
        "denials": sum(v.decision == "deny" for v in votes),
        "my_vote": mine,
        "created_at": req.created_at.isoformat(),
        "decided_at": req.decided_at.isoformat() if req.decided_at else None,
        "grant_expires_at": req.grant_expires_at.isoformat() if req.grant_expires_at else None,
    }


@router.post("/files/{file_id}/access-requests")
def request_access(
    file_id: str,
    body: RequestIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    f = db.get(File, file_id)
    require(db, auth.user, Action.REQUEST_ACCESS, f)
    assert f is not None  # noqa: S101
    open_req = db.scalar(
        select(AccessRequest.id).where(
            AccessRequest.file_id == f.id,
            AccessRequest.requester_id == auth.user.id,
            AccessRequest.status.in_(["pending", "approved"]),
        )
    )
    if open_req:
        raise Conflict("You already have an open request for this file.", code="request_open")
    req = AccessRequest(file_id=f.id, requester_id=auth.user.id, reason=body.reason)
    db.add(req)
    db.flush()
    audit.append(
        db, settings, auth.actor, "access_requested", target_type="file", target_id=f.id,
        details={"request_id": req.id},
    )  # fmt: skip
    db.commit()
    return _out(db, req, auth.user)


@router.get("/approvals")
def approvals(
    box: str = Query(default="waiting", pattern="^(waiting|mine|history)$"),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
) -> list[Any]:
    uid = auth.user.id
    if box == "mine":
        rows = db.scalars(
            select(AccessRequest)
            .where(AccessRequest.requester_id == uid)
            .order_by(AccessRequest.created_at.desc())
        ).all()
        return [_out(db, r, auth.user) for r in rows]
    held = select(RestrictedShare.file_id).where(RestrictedShare.approver_id == uid)
    voted = select(ApprovalVote.request_id).where(ApprovalVote.approver_id == uid)
    if box == "waiting":
        stmt = select(AccessRequest).where(
            AccessRequest.file_id.in_(held),
            AccessRequest.status == "pending",
            AccessRequest.id.not_in(voted),
            AccessRequest.requester_id != uid,
        )
    else:
        stmt = select(AccessRequest).where(
            or_(
                AccessRequest.id.in_(voted),
                (AccessRequest.file_id.in_(held)) & (AccessRequest.status != "pending"),
            )
        )
    rows = db.scalars(stmt.order_by(AccessRequest.created_at.desc()).limit(200)).all()
    return [_out(db, r, auth.user) for r in rows]


def _request(db: Session, request_id: str) -> tuple[AccessRequest, File]:
    req = db.get(AccessRequest, request_id) if len(request_id) <= 36 else None
    f = db.get(File, req.file_id) if req else None
    if req is None or f is None:
        raise NotFound()
    return req, f


@router.get("/access-requests/{request_id}")
def get_request(
    request_id: str, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, Any]:
    req, f = _request(db, request_id)
    out = _out(db, req, auth.user)
    if req.requester_id == auth.user.id:
        return out
    require(db, auth.user, Action.APPROVE, f)  # only current share holders see more
    share = db.get(RestrictedShare, (f.id, auth.user.id))
    requester = db.get(User, req.requester_id)
    assert share is not None  # noqa: S101 - require() checked it
    out["my_share"] = {"x": share.x, "wrapped_share": share.wrapped_share}
    # Both keys, so the approver's browser can check the requester's fingerprint
    # before re-wrapping a share for them (a swapped key would leak the share).
    out["requester_public_enc_key"] = requester.public_enc_key if requester else None
    out["requester_public_sign_key"] = requester.public_sign_key if requester else None
    return out


def _vote(
    db: Session, settings: Settings, auth: Auth, request_id: str, decision: str, share: str | None
) -> dict[str, Any]:
    req, f = _request(db, request_id)
    require(db, auth.user, Action.APPROVE, f)
    if req.status != "pending" or req.requester_id == auth.user.id:
        raise NotFound()
    if db.get(ApprovalVote, (req.id, auth.user.id)) is not None:
        raise Conflict("You already voted on this request.", code="already_voted")
    holder = db.get(RestrictedShare, (f.id, auth.user.id))
    assert holder is not None  # noqa: S101
    db.add(
        ApprovalVote(
            request_id=req.id, approver_id=auth.user.id, decision=decision,
            rewrapped_share=share, x=holder.x if share else None,
        )
    )  # fmt: skip
    db.flush()
    votes = _votes(db, req)
    now = utcnow()
    if sum(v.decision == "approve" for v in votes) >= NEEDED:
        req.status, req.decided_at, req.grant_expires_at = "approved", now, now + GRANT_TTL
    elif sum(v.decision == "deny" for v in votes) >= NEEDED:
        req.status, req.decided_at = "denied", now
    event = "access_approved" if decision == "approve" else "access_denied"
    audit.append(
        db, settings, auth.actor, event, target_type="file", target_id=f.id,
        details={"request_id": req.id, "status": req.status},
    )  # fmt: skip
    db.commit()
    return _out(db, req, auth.user)


@router.post("/access-requests/{request_id}/approve")
def approve(
    request_id: str,
    body: ApproveIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    return _vote(db, settings, auth, request_id, "approve", body.rewrapped_share)


@router.post("/access-requests/{request_id}/deny")
def deny(
    request_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    return _vote(db, settings, auth, request_id, "deny", None)


@router.get("/access-requests/{request_id}/grant")
def grant(
    request_id: str, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, Any]:
    """Requester only, while approved and unexpired: two re-wrapped shares + version info."""
    req, f = _request(db, request_id)
    if req.requester_id != auth.user.id:
        raise NotFound()
    g = require(db, auth.user, Action.READ_META, f)
    if g.request is None or g.request.id != req.id:
        raise NotFound()
    shares = [
        {"x": v.x, "rewrapped_share": v.rewrapped_share}
        for v in _votes(db, req)
        if v.decision == "approve" and v.rewrapped_share
    ][:NEEDED]
    v = db.get(FileVersion, f.current_version_id) if f.current_version_id else None
    if v is None:
        raise NotFound()
    return {
        "file_id": f.id,
        "shares": shares,
        "version": fs.version_out(v),
        "signer": fs.person(db, v.signer_id),
        "grant_expires_at": req.grant_expires_at.isoformat() if req.grant_expires_at else None,
    }

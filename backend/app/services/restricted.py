"""Restricted files: approvers holding Shamir shares, and key rotation (SDS 5.8, 5.9)."""

from __future__ import annotations

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.errors import AppError, Conflict
from app.models import AccessRequest, File, FileKey, RestrictedShare, ShareLink, User
from app.models.base import utcnow
from app.schemas.files import ApproverShare


def check_approvers(db: Session, f: File, approvers: list[ApproverShare] | None) -> None:
    """Exactly 3 distinct active users (not the owner), shares at x = 1, 2, 3 (FR-APR-01)."""
    if not approvers or len(approvers) != 3:
        raise AppError("Choose exactly 3 approvers.", code="approvers_required")
    ids = {a.user_id for a in approvers}
    if len(ids) != 3 or {a.x for a in approvers} != {1, 2, 3}:
        raise AppError("Approvers must be 3 different people.", code="approvers_required")
    if f.owner_id in ids:
        raise AppError("The owner cannot be an approver.", code="approvers_required")
    for uid in ids:
        u = db.get(User, uid)
        if u is None or u.status != "active":
            raise AppError("Every approver must be an active user.", code="approvers_required")


def has_other_access(db: Session, f: File) -> bool:
    other_keys = db.scalar(
        select(FileKey.id).where(FileKey.file_id == f.id, FileKey.role != "owner").limit(1)
    )
    live_links = db.scalar(
        select(ShareLink.id)
        .where(ShareLink.file_id == f.id, ShareLink.revoked_at.is_(None))
        .limit(1)
    )
    return other_keys is not None or live_links is not None


def set_approvers(db: Session, f: File, approvers: list[ApproverShare]) -> None:
    db.execute(delete(RestrictedShare).where(RestrictedShare.file_id == f.id))
    db.flush()
    for a in approvers:
        db.add(
            RestrictedShare(
                file_id=f.id, approver_id=a.user_id, key_epoch=f.key_epoch, x=a.x,
                wrapped_share=a.wrapped_share,
            )
        )  # fmt: skip


def close_open_requests(db: Session, f: File) -> None:
    for r in db.scalars(
        select(AccessRequest).where(
            AccessRequest.file_id == f.id, AccessRequest.status.in_(["pending", "approved"])
        )
    ):
        r.status = "expired"
        r.decided_at = r.decided_at or utcnow()


def require_rotation_done(db: Session, f: File) -> None:
    """Marking a file Restricted that others can already open needs a new key first."""
    if has_other_access(db, f):
        raise Conflict(
            "Others can still open this file. Rotate its key (removing them) first.",
            code="rotation_required",
        )

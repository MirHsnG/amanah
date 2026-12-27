"""The single place that decides permissions (SDS 7, INV-03, INV-05, INV-10).

Every router asks `require(...)` before touching a file. A denial is always
NotFound (404), never Forbidden, so a probe cannot tell "exists but not yours"
from "does not exist" (D-12). The admin role grants nothing here (INV-10).
"""

from __future__ import annotations

import hmac
from dataclasses import dataclass
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import NotFound
from app.models import (
    AccessRequest,
    Alert,
    ApprovalVote,
    File,
    FileKey,
    RestrictedShare,
    ShareLink,
    User,
)
from app.models.base import utcnow
from app.services import audit
from app.services.audit import Actor
from app.services.encoding import b64u_decode, sha256_b64u


class Action(StrEnum):
    READ_META = "read_meta"
    DOWNLOAD = "download"
    UPLOAD_VERSION = "upload_version"
    SHARE = "share"
    CREATE_LINK = "create_link"
    REVOKE = "revoke"
    RENAME = "rename"
    MOVE = "move"
    CLASSIFY = "classify"
    DELETE = "delete"
    ROTATE = "rotate"
    RESTORE = "restore"
    DELETE_PERMANENT = "delete_permanent"
    REQUEST_ACCESS = "request_access"
    APPROVE = "approve"
    REPORT_INTEGRITY = "report_integrity"


OWNER_ONLY = {
    Action.REVOKE,
    Action.RENAME,
    Action.MOVE,
    Action.CLASSIFY,
    Action.DELETE,
    Action.ROTATE,
    Action.RESTORE,
    Action.DELETE_PERMANENT,
    Action.CREATE_LINK,
}
# What an owner may still do with a file in the trash.
TRASH_ACTIONS = {Action.RESTORE, Action.DELETE_PERMANENT, Action.READ_META}


@dataclass
class Grant:
    """Why access was allowed: owner, share:<id>, approval:<id> or link:<id>."""

    basis: str
    share: FileKey | None = None
    link: ShareLink | None = None
    request: AccessRequest | None = None

    @property
    def kind(self) -> str:
        return self.basis.split(":", 1)[0]


def share_is_valid(fk: FileKey, file: File) -> bool:
    """A wrapped key works only if current, unexpired and with downloads left (INV-03)."""
    if fk.key_epoch != file.key_epoch:
        return False
    if fk.expires_at is not None and utcnow() >= fk.expires_at:
        return False
    return fk.max_downloads is None or fk.downloads < fk.max_downloads


def link_is_valid(link: ShareLink) -> bool:
    if link.revoked_at is not None or utcnow() >= link.expires_at:
        return False
    return link.max_downloads is None or link.downloads < link.max_downloads


def link_token_ok(link: ShareLink, access_token: str) -> bool:
    """Visitor proves they hold the fragment secret (SDS 5.7), in constant time."""
    try:
        b64u_decode(access_token)
    except ValueError:
        return False
    return hmac.compare_digest(sha256_b64u(access_token_bytes(access_token)), link.access_hash)


def access_token_bytes(access_token: str) -> bytes:
    return b64u_decode(access_token)


def _my_share(db: Session, file: File, user: User) -> FileKey | None:
    return db.scalar(select(FileKey).where(FileKey.file_id == file.id, FileKey.user_id == user.id))


def _approved_request(db: Session, file: File, user: User) -> AccessRequest | None:
    req = db.scalar(
        select(AccessRequest)
        .where(
            AccessRequest.file_id == file.id,
            AccessRequest.requester_id == user.id,
            AccessRequest.status == "approved",
        )
        .order_by(AccessRequest.created_at.desc())
    )
    if req is None or req.grant_expires_at is None or utcnow() >= req.grant_expires_at:
        return None
    return req


def _canary(db: Session, settings: Settings | None, actor: Actor | None, file: File) -> None:
    """Decoy files: any access by someone other than the creating admin raises an alarm."""
    if settings is None or (actor is not None and actor.id == file.owner_id):
        return
    who = actor.id if actor else None
    db.add(
        Alert(
            user_id=None,
            severity="high",
            kind="canary",
            message="A canary file was accessed.",
            ref_id=file.id,
        )
    )
    audit.append(
        db,
        settings,
        actor or Actor(id=None, label="visitor"),
        "canary_triggered",
        target_type="file",
        target_id=file.id,
        details={"by": who},
    )


def require(
    db: Session,
    user: User | None,
    action: Action,
    file: File | None,
    *,
    link: ShareLink | None = None,
    access_token: str | None = None,
    settings: Settings | None = None,
    actor: Actor | None = None,
) -> Grant:
    """Allow or raise NotFound. Pass settings+actor so canary access is recorded."""
    if file is None:
        raise NotFound()
    if file.is_canary and action in (Action.READ_META, Action.DOWNLOAD):
        _canary(db, settings, actor, file)

    is_owner = user is not None and file.owner_id is not None and file.owner_id == user.id

    if file.deleted_at is not None:
        if is_owner and action in TRASH_ACTIONS:
            return Grant("owner")
        raise NotFound()

    # Visitors with a share link (no account needed).
    if link is not None:
        if (
            action in (Action.READ_META, Action.DOWNLOAD)
            and link.file_id == file.id
            and link_is_valid(link)
            and access_token is not None
            and link_token_ok(link, access_token)
            and (file.classification != "restricted" or link.kind == "quick")
        ):
            return Grant(f"link:{link.id}", link=link)
        raise NotFound()

    if user is None or user.status != "active":
        raise NotFound()

    if action == Action.REPORT_INTEGRITY:
        # Anyone who held a key may report a failed check, even if the share
        # is now used up or the one-time approval was spent by that download.
        if is_owner or _my_share(db, file, user) is not None:
            return Grant("reporter")
        used = db.scalar(
            select(AccessRequest.id).where(
                AccessRequest.file_id == file.id,
                AccessRequest.requester_id == user.id,
                AccessRequest.status.in_(["approved", "used"]),
            )
        )
        if used is not None:
            return Grant("reporter")
        raise NotFound()

    if action == Action.REQUEST_ACCESS:
        if not is_owner and file.classification == "restricted":
            return Grant("requester")
        raise NotFound()

    if action == Action.APPROVE:
        holder = db.get(RestrictedShare, (file.id, user.id))
        if holder is not None and holder.key_epoch == file.key_epoch:
            return Grant("approver")
        raise NotFound()

    restricted = file.classification == "restricted"
    # Restricted files are reachable only through approvals: no direct shares
    # and no links, not even by the owner (FR-APR-02).
    if restricted and action in (Action.SHARE, Action.CREATE_LINK):
        raise NotFound()

    if is_owner:
        return Grant("owner")

    if action in OWNER_ONLY:
        raise NotFound()

    share = _my_share(db, file, user)
    share_ok = share is not None and share.role != "owner" and share_is_valid(share, file)

    if action in (Action.READ_META, Action.DOWNLOAD):
        # Restricted files: owner, or an approved, unused, unexpired request only.
        if restricted:
            req = _approved_request(db, file, user)
            if req is not None:
                return Grant(f"approval:{req.id}", request=req)
            raise NotFound()
        if share_ok and share is not None:
            return Grant(f"share:{share.id}", share=share)
        raise NotFound()

    if action == Action.UPLOAD_VERSION:
        if not restricted and share_ok and share is not None and share.role == "editor":
            return Grant(f"share:{share.id}", share=share)
        raise NotFound()

    if action == Action.SHARE:
        # Re-sharing to people only, only if the owner allowed it; never Restricted.
        if not restricted and share_ok and share is not None and share.allow_reshare:
            return Grant(f"share:{share.id}", share=share)
        raise NotFound()

    raise NotFound()


def consume_download(grant: Grant) -> None:
    """Count one download in the caller's transaction (SDS 7: same transaction)."""
    now = utcnow()
    if grant.share is not None:
        grant.share.downloads += 1
    if grant.link is not None:
        grant.link.downloads += 1
        if grant.link.one_time:
            grant.link.revoked_at = now
    if grant.request is not None:
        grant.request.status = "used"
        grant.request.used_at = now


def has_voted(db: Session, request_id: str, user_id: str) -> bool:
    return db.get(ApprovalVote, (request_id, user_id)) is not None

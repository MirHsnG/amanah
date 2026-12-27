"""Retention jobs (SDS 2, FR-PRV-05). Runs every 10 minutes inside the server process."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.models import AccessRequest, Challenge, File, SessionRow, ShareLink, User
from app.models.base import utcnow
from app.services.access import link_is_valid
from app.services.files import purge_file, remove_blobs

log = logging.getLogger("amanah.cleanup")
INTERVAL_SECONDS = 600
PENDING_TTL = timedelta(hours=24)
TRASH_TTL = timedelta(days=30)
LINK_GRACE = timedelta(days=7)


def run_once(db: Session, settings: Settings) -> dict[str, int]:
    now = utcnow()
    counts: dict[str, int] = {}

    def _exec(name: str, stmt: object) -> None:
        counts[name] = db.execute(stmt).rowcount or 0  # type: ignore[call-overload]

    # Accounts that never finished the mandatory 2FA step (FR-AUTH-03).
    _exec(
        "pending_users",
        delete(User).where(User.status == "pending_2fa", User.created_at < now - PENDING_TTL),
    )
    _exec(
        "sessions",
        delete(SessionRow).where(
            or_(SessionRow.expires_at < now, SessionRow.revoked_at < now - timedelta(days=1))
        ),
    )
    _exec("challenges", delete(Challenge).where(Challenge.expires_at < now))
    blob_paths = _purge_files(db, settings, now, counts)
    _exec(
        "links",
        delete(ShareLink).where(ShareLink.kind == "link", ShareLink.expires_at < now - LINK_GRACE),
    )
    _expire_requests(db, now, counts)
    db.commit()
    remove_blobs(settings, blob_paths)
    return counts


def _purge_files(
    db: Session, settings: Settings, now: datetime, counts: dict[str, int]
) -> list[str]:
    paths: list[str] = []
    # Trash older than 30 days (FR-FILE-10).
    old_trash = db.scalars(select(File).where(File.deleted_at < now - TRASH_TTL)).all()
    for f in old_trash:
        paths += purge_file(db, settings, f)
    counts["trash"] = len(old_trash)
    # Quick Share files whose link is over: expired, used up or revoked.
    quick = db.scalars(
        select(File)
        .join(ShareLink, ShareLink.file_id == File.id)
        .where(File.is_anonymous.is_(True))
    ).all()
    n = 0
    for f in quick:
        li = db.scalar(select(ShareLink).where(ShareLink.file_id == f.id))
        if li is None or not link_is_valid(li):
            paths += purge_file(db, settings, f)
            n += 1
    counts["quick"] = n
    return paths


def _expire_requests(db: Session, now: datetime, counts: dict[str, int]) -> None:
    rows = db.scalars(
        select(AccessRequest).where(
            AccessRequest.status == "approved", AccessRequest.grant_expires_at < now
        )
    ).all()
    for r in rows:
        r.status = "expired"
    counts["grants_expired"] = len(rows)


async def loop(factory: sessionmaker[Session], settings: Settings) -> None:
    while True:
        try:
            with factory() as db:
                await asyncio.to_thread(run_once, db, settings)
        except Exception as exc:  # keep the loop alive; never crash the server
            log.error("cleanup failed: %s", type(exc).__name__)
        await asyncio.sleep(INTERVAL_SECONDS)

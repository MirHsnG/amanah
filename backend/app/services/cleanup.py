"""Retention jobs (SDS 2, FR-PRV-05). Runs every 10 minutes inside the server process."""

from __future__ import annotations

import asyncio
import logging
from datetime import timedelta

from sqlalchemy import delete, or_
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.models import Challenge, SessionRow, User
from app.models.base import utcnow

log = logging.getLogger("amanah.cleanup")
INTERVAL_SECONDS = 600
PENDING_TTL = timedelta(hours=24)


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
    for hook in EXTRA_JOBS:
        counts.update(hook(db, settings))
    db.commit()
    return counts


# Later modules (files, links, approvals) register their own retention jobs here.
EXTRA_JOBS: list = []  # type: ignore[type-arg]


async def loop(factory: sessionmaker[Session], settings: Settings) -> None:
    while True:
        try:
            with factory() as db:
                await asyncio.to_thread(run_once, db, settings)
        except Exception as exc:  # keep the loop alive; never crash the server
            log.error("cleanup failed: %s", type(exc).__name__)
        await asyncio.sleep(INTERVAL_SECONDS)

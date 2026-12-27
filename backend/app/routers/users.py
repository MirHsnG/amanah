"""Public-key directory (SDS 9.3). Public data only: id, name, public keys."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import Auth, current_auth
from app.errors import NotFound
from app.models import User
from app.services.ratelimit import limiter

router = APIRouter(prefix="/users", tags=["users"])


def _public(u: User) -> dict[str, Any]:
    return {
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "public_enc_key": u.public_enc_key,
        "public_sign_key": u.public_sign_key,
    }


@router.get("/lookup")
def lookup(
    email: str = Query(min_length=1, max_length=254),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    # Rate-limited so the directory cannot be scraped by guessing emails.
    limiter.hit("user_lookup", auth.user.id)
    u = db.scalar(select(User).where(User.email == email.strip().lower()))
    if u is None or u.status != "active":
        raise NotFound("No active user with that email.")
    return _public(u)


@router.get("/{user_id}/public-keys")
def public_keys(
    user_id: str, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, Any]:
    u = db.get(User, user_id) if len(user_id) <= 36 else None
    if u is None or u.status != "active":
        raise NotFound()
    return _public(u)

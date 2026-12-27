"""FastAPI dependencies: settings, request context, current user (SDS 3, INV-04)."""

from __future__ import annotations

import re
from dataclasses import dataclass

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.errors import NotFound, Unauthorized
from app.models import SessionRow, User
from app.services.audit import Actor
from app.services.sessions import SESSION_COOKIE, load_session


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def summarize_user_agent(ua: str | None) -> str | None:
    """Browser and OS only: enough to recognise a device, not a fingerprint."""
    if not ua:
        return None
    browser = "Browser"
    for pattern, name in (
        (r"Edg/", "Edge"),
        (r"OPR/|Opera", "Opera"),
        (r"Firefox/", "Firefox"),
        (r"Chrome/", "Chrome"),
        (r"Safari/", "Safari"),
        (r"python-httpx|testclient", "Test client"),
        (r"curl/", "curl"),
    ):
        if re.search(pattern, ua):
            browser = name
            break
    os_name = ""
    for pattern, name in (
        (r"Windows", "Windows"),
        (r"Android", "Android"),
        (r"iPhone|iPad", "iOS"),
        (r"Mac OS X|Macintosh", "macOS"),
        (r"Linux", "Linux"),
    ):
        if re.search(pattern, ua):
            os_name = name
            break
    return f"{browser} on {os_name}" if os_name else browser


@dataclass(frozen=True)
class RequestContext:
    ip: str | None
    user_agent: str | None
    device_id: str | None


def request_context(request: Request) -> RequestContext:
    from app.services.sessions import DEVICE_COOKIE

    return RequestContext(
        ip=request.client.host if request.client else None,
        user_agent=summarize_user_agent(request.headers.get("user-agent")),
        device_id=request.cookies.get(DEVICE_COOKIE),
    )


@dataclass(frozen=True)
class Auth:
    user: User
    session: SessionRow
    ctx: RequestContext

    @property
    def actor(self) -> Actor:
        return Actor(
            id=self.user.id,
            label="admin" if self.user.role == "admin" else "user",
            ip=self.ctx.ip,
            user_agent=self.ctx.user_agent,
        )


def visitor_actor(ctx: RequestContext, user_id: str | None = None) -> Actor:
    return Actor(id=user_id, label="visitor", ip=ctx.ip, user_agent=ctx.user_agent)


def user_actor(ctx: RequestContext, user: User) -> Actor:
    label = "admin" if user.role == "admin" else "user"
    return Actor(id=user.id, label=label, ip=ctx.ip, user_agent=ctx.user_agent)


# Users who must change their password may only reach these (SDS 6.2).
FORCED_CHANGE_ALLOWED = {"/api/account/password", "/api/auth/logout", "/api/auth/me"}


def _load_auth(request: Request, db: Session) -> Auth:
    loaded = load_session(db, request.cookies.get(SESSION_COOKIE))
    if loaded is None:
        raise Unauthorized()
    row, user = loaded
    return Auth(user=user, session=row, ctx=request_context(request))


def current_auth_any(request: Request, db: Session = Depends(get_db)) -> Auth:
    """Session required; allowed even while a password change is forced."""
    return _load_auth(request, db)


def current_auth(request: Request, db: Session = Depends(get_db)) -> Auth:
    auth = _load_auth(request, db)
    if auth.user.force_password_change and request.url.path not in FORCED_CHANGE_ALLOWED:
        raise Unauthorized("You must change your password first.", code="password_change_required")
    return auth


def require_admin(auth: Auth = Depends(current_auth)) -> Auth:
    if auth.user.role != "admin":
        raise NotFound()
    return auth


def require_demo_admin(
    auth: Auth = Depends(require_admin), settings: Settings = Depends(get_app_settings)
) -> Auth:
    if not settings.demo_mode:
        raise NotFound()
    return auth

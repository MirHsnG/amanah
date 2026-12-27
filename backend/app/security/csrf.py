"""Double-submit CSRF check (SDS 6.1, NFR-SEC-03).

Every state-changing /api request must echo the amanah_csrf cookie in the
X-CSRF-Token header. A cross-site page can make the browser send the cookie
but cannot read it, so it cannot set the header.
"""

from __future__ import annotations

import hmac

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp

from app.errors import error_body
from app.services.sessions import CSRF_COOKIE, new_token

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
# Public link endpoints are used by visitors without an account and carry
# their own proof (access token in the body); prelogin only returns a salt.
EXEMPT_PREFIXES = ("/api/public/",)
EXEMPT_PATHS = {"/api/auth/prelogin"}


class CSRFMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, *, https: bool) -> None:
        super().__init__(app)
        self.https = https

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        path = request.url.path
        if (
            request.method not in SAFE_METHODS
            and path.startswith("/api/")
            and path not in EXEMPT_PATHS
            and not path.startswith(EXEMPT_PREFIXES)
        ):
            cookie = request.cookies.get(CSRF_COOKIE, "")
            header = request.headers.get("x-csrf-token", "")
            if not cookie or not header or not hmac.compare_digest(cookie, header):
                return JSONResponse(
                    error_body("csrf_failed", "Security check failed. Reload the page."),
                    status_code=403,
                )
        response = await call_next(request)
        if not request.cookies.get(CSRF_COOKIE):
            # Readable by JS on purpose (that is how the header gets its value).
            response.set_cookie(
                CSRF_COOKIE,
                new_token(),
                httponly=False,
                samesite="strict",
                secure=self.https,
                path="/",
            )
        return response

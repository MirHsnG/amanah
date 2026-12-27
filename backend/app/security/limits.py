"""Reject oversized request bodies before they are read (FR-FILE-01, T17 DoS)."""

from __future__ import annotations

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp

from app.errors import error_body

OVERHEAD = 1024 * 1024  # multipart framing + the JSON meta part
SMALL_BODY = 256 * 1024  # every non-upload endpoint


class BodySizeMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, *, max_file_mb: int, quick_max_mb: int) -> None:
        super().__init__(app)
        self.upload_limit = max_file_mb * 1024 * 1024 + OVERHEAD
        self.quick_limit = quick_max_mb * 1024 * 1024 + OVERHEAD

    def _limit(self, request: Request) -> int:
        path = request.url.path
        if path == "/api/public/quick":
            return self.quick_limit
        if path in ("/api/files", "/api/admin/canaries") or path.endswith("/versions"):
            return self.upload_limit
        if path.endswith("/rotate"):
            return self.upload_limit * 4  # rotation re-sends every version
        return SMALL_BODY

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            length = request.headers.get("content-length")
            if length is None and request.headers.get("transfer-encoding"):
                return JSONResponse(error_body("length_required", "Length required."), 411)
            if length is not None and (not length.isdigit() or int(length) > self._limit(request)):
                return JSONResponse(error_body("too_large", "The upload is too large."), 413)
        return await call_next(request)

"""Application factory (SDS 2, 3)."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from starlette.requests import Request

from app.config import BACKEND_DIR, Settings, get_settings
from app.errors import error_body, install_error_handlers
from app.routers import health
from app.security.headers import SecurityHeadersMiddleware

FRONTEND_DIST = BACKEND_DIR.parent / "frontend" / "dist"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    app = FastAPI(
        title="Amanah",
        docs_url=None,  # no public API explorer in the demo build
        redoc_url=None,
        openapi_url=None,
    )
    install_error_handlers(app)
    app.add_middleware(SecurityHeadersMiddleware, https=settings.https)
    app.include_router(health.router, prefix="/api")
    _mount_frontend(app, FRONTEND_DIST)
    return app


def _mount_frontend(app: FastAPI, dist: Path) -> None:
    """Serve the built SPA with fallback to index.html for client routes."""

    @app.get("/{path:path}", include_in_schema=False, response_model=None)
    def spa(path: str, request: Request) -> FileResponse | JSONResponse:
        if path.startswith("api/") or path == "api":
            return JSONResponse(error_body("not_found", "Not found."), status_code=404)
        index = dist / "index.html"
        if not index.is_file():
            return JSONResponse(
                error_body("no_frontend", "Run `npm run build` in frontend/."), status_code=404
            )
        candidate = (dist / path).resolve()
        # Only serve files that really live inside dist (no path traversal).
        if path and candidate.is_file() and candidate.is_relative_to(dist.resolve()):
            return FileResponse(candidate)
        return FileResponse(index)


def __getattr__(name: str) -> FastAPI:
    # `uvicorn app.main:app` imports the attribute lazily so tests can import
    # this module without a configured environment.
    if name == "app":
        return create_app()
    raise AttributeError(name)

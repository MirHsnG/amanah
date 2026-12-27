"""Application factory (SDS 2, 3)."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.orm import sessionmaker
from starlette.requests import Request

from app.config import BACKEND_DIR, Settings, get_settings
from app.db import make_engine, migrate
from app.errors import error_body, install_error_handlers
from app.routers import (
    account,
    admin,
    approvals,
    auth,
    files,
    folders,
    health,
    lab,
    links,
    public,
    shares,
    users,
)
from app.security.csrf import CSRFMiddleware
from app.security.headers import SecurityHeadersMiddleware
from app.security.limits import BodySizeMiddleware
from app.services import cleanup

FRONTEND_DIST = BACKEND_DIR.parent / "frontend" / "dist"


def create_app(settings: Settings | None = None, *, run_jobs: bool = True) -> FastAPI:
    settings = settings or get_settings()
    settings.blob_dir.mkdir(parents=True, exist_ok=True)
    engine = make_engine(settings.db_path)
    migrate(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    @contextlib.asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        task = asyncio.create_task(cleanup.loop(factory, settings)) if run_jobs else None
        yield
        if task:
            task.cancel()
        engine.dispose()

    app = FastAPI(
        title="Amanah", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessionmaker = factory
    install_error_handlers(app)
    # Order: the last added runs first, so headers wrap everything (even CSRF 403s).
    app.add_middleware(
        BodySizeMiddleware, max_file_mb=settings.max_file_mb, quick_max_mb=settings.quick_max_mb
    )
    app.add_middleware(CSRFMiddleware, https=settings.https)
    app.add_middleware(SecurityHeadersMiddleware, https=settings.https)
    for module in (
        health,
        auth,
        account,
        users,
        folders,
        files,
        shares,
        links,
        public,
        approvals,
        admin,
        lab,
    ):
        app.include_router(module.router, prefix="/api")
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
    # `uvicorn app.main:app` reads this lazily so importing the module in tests
    # does not require a configured environment.
    if name == "app":
        return create_app()
    raise AttributeError(name)

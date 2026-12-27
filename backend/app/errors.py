"""Uniform error responses: {"error": {"code", "message"}} (SDS 9)."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

log = logging.getLogger("amanah")


class AppError(Exception):
    status = 400
    code = "bad_request"
    message = "The request could not be processed."

    def __init__(
        self, message: str | None = None, *, code: str | None = None, status: int | None = None
    ) -> None:
        super().__init__(message or self.message)
        self.message = message or self.message
        if code:
            self.code = code
        if status:
            self.status = status
        self.headers: dict[str, str] = {}


class NotFound(AppError):
    # Denied and missing look the same so a probe learns nothing (D-12).
    status = 404
    code = "not_found"
    message = "Not found."


class Unauthorized(AppError):
    status = 401
    code = "unauthorized"
    message = "Please sign in."


class Conflict(AppError):
    status = 409
    code = "conflict"
    message = "Conflict."


class TooLarge(AppError):
    status = 413
    code = "too_large"
    message = "The upload is too large."


class RateLimited(AppError):
    status = 429
    code = "rate_limited"
    message = "Too many requests. Please wait and try again."

    def __init__(self, retry_after: int) -> None:
        super().__init__()
        self.headers = {"Retry-After": str(max(1, retry_after))}


def error_body(code: str, message: str) -> dict[str, dict[str, str]]:
    return {"error": {"code": code, "message": message}}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            error_body(exc.code, exc.message), status_code=exc.status, headers=exc.headers
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Field names only; never echo the submitted values (they may be secrets).
        fields = sorted({".".join(str(p) for p in e.get("loc", ())[1:]) for e in exc.errors()})
        msg = "Invalid request" + (
            f": check {', '.join(f for f in fields if f)}." if fields else "."
        )
        return JSONResponse(error_body("validation_error", msg), status_code=400)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code == 404:
            return JSONResponse(error_body("not_found", "Not found."), status_code=404)
        if exc.status_code == 405:
            return JSONResponse(error_body("not_found", "Not found."), status_code=404)
        return JSONResponse(error_body("http_error", str(exc.detail)), status_code=exc.status_code)

    from sqlalchemy.exc import IntegrityError

    @app.exception_handler(IntegrityError)
    async def _integrity(_: Request, exc: IntegrityError) -> JSONResponse:
        # e.g. two uploads racing for the same client-chosen id: fail closed, say why.
        return JSONResponse(error_body("conflict", "That item already exists."), status_code=409)

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        # Fail closed (INV-11): log the type for the operator, reveal nothing.
        log.error("unhandled error: %s", type(exc).__name__)
        return JSONResponse(
            error_body("server_error", "Something went wrong. Please try again."),
            status_code=500,
        )

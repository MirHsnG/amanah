"""Cookie helpers (SDS 6.1): HttpOnly, SameSite=Strict, Secure over HTTPS."""

from __future__ import annotations

from fastapi import Response

from app.services.sessions import (
    ABSOLUTE_TTL,
    CHALLENGE_COOKIE,
    CHALLENGE_TTL,
    DEVICE_COOKIE,
    SESSION_COOKIE,
)

DEVICE_MAX_AGE = 365 * 24 * 3600


def set_session(response: Response, token: str, *, https: bool) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(ABSOLUTE_TTL.total_seconds()),
        httponly=True,
        samesite="strict",
        secure=https,
        path="/",
    )


def clear_session(response: Response, *, https: bool) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="strict", secure=https)


def set_challenge(response: Response, token: str, *, https: bool) -> None:
    response.set_cookie(
        CHALLENGE_COOKIE,
        token,
        max_age=int(CHALLENGE_TTL.total_seconds()),
        httponly=True,
        samesite="strict",
        secure=https,
        path="/api/auth",
    )


def clear_challenge(response: Response, *, https: bool) -> None:
    response.delete_cookie(
        CHALLENGE_COOKIE, path="/api/auth", httponly=True, samesite="strict", secure=https
    )


def set_device(response: Response, device_id: str, *, https: bool) -> None:
    response.set_cookie(
        DEVICE_COOKIE,
        device_id,
        max_age=DEVICE_MAX_AGE,
        httponly=True,
        samesite="strict",
        secure=https,
        path="/",
    )

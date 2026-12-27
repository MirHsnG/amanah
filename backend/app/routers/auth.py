"""Registration, two-step sign-in, recovery, session (SDS 6, 9.1, 9.2).

No path creates a session or activates an account without a verified TOTP or
backup code (INV-08).
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import (
    Auth,
    RequestContext,
    current_auth_any,
    get_app_settings,
    request_context,
    user_actor,
    visitor_actor,
)
from app.errors import AppError, Conflict, Unauthorized
from app.models import User
from app.models.base import utcnow
from app.schemas.auth import (
    CodeIn,
    CodeOrBackup,
    LoginIn,
    PreloginIn,
    RecoverCompleteIn,
    RecoverStartIn,
    RegisterIn,
)
from app.security import cookies
from app.services import audit, passwords, sessions, signin, totp
from app.services.encoding import b64u_decode
from app.services.ratelimit import limiter
from app.services.views import user_out, vault_out, vault_recovery_out

router = APIRouter(prefix="/auth", tags=["auth"])

DEFAULT_ITERATIONS = 600_000
SIGNIN_FAILED = Unauthorized(
    "Sign-in failed. Check your details, or try again in 15 minutes.", code="signin_failed"
)


def _signin_failed() -> AppError:
    # A fresh instance each time (exceptions carry tracebacks).
    return Unauthorized(SIGNIN_FAILED.message, code="signin_failed")


def _invalid_code() -> AppError:
    return Unauthorized(
        "That code is not valid. Enter the current code from your authenticator app.",
        code="invalid_code",
    )


def _find_user(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email))


def _start_session(
    db: Session,
    settings: Settings,
    response: Response,
    user: User,
    ctx: RequestContext,
) -> None:
    """Create a new session (fresh token = session rotation) and set cookies."""
    actor = user_actor(ctx, user)
    device_id = signin.note_device(db, settings, user, ctx.device_id, actor)
    _, token = sessions.create_session(
        db, user, ip=ctx.ip, user_agent=ctx.user_agent, device_id=device_id
    )
    cookies.set_session(response, token, https=settings.https)
    cookies.set_device(response, device_id, https=settings.https)
    cookies.clear_challenge(response, https=settings.https)


@router.post("/prelogin")
def prelogin(
    body: PreloginIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    limiter.hit("prelogin_ip", ctx.ip or "-")
    user = _find_user(db, body.email)
    if user is None:
        return {"salt": signin.fake_salt(settings, body.email), "iterations": DEFAULT_ITERATIONS}
    return {"salt": user.kdf_salt, "iterations": user.kdf_iterations}


@router.post("/register")
def register(
    body: RegisterIn,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    limiter.hit("register_ip", ctx.ip or "-")
    if _find_user(db, body.email) is not None:
        # Sign-up necessarily reveals that an email exists (D-09, accepted risk).
        raise Conflict("An account with this email already exists.", code="email_taken")
    secret = totp.new_secret()
    user = User(
        email=body.email,
        name=body.name,
        role="user",
        status="pending_2fa",
        kdf_salt=body.salt,
        kdf_iterations=body.iterations,
        auth_hash=passwords.hash_secret(b64u_decode(body.auth_key)),
        recovery_auth_hash=passwords.hash_secret(b64u_decode(body.recovery_auth)),
        public_enc_key=body.public_enc_key,
        public_sign_key=body.public_sign_key,
        priv_enc_by_kek=body.priv_enc_by_kek.model_dump(),
        priv_sign_by_kek=body.priv_sign_by_kek.model_dump(),
        vault_key_by_kek=body.vault_key_by_kek.model_dump(),
        priv_enc_by_recovery=body.priv_enc_by_recovery.model_dump(),
        priv_sign_by_recovery=body.priv_sign_by_recovery.model_dump(),
        vault_key_by_recovery=body.vault_key_by_recovery.model_dump(),
        totp_secret_enc=totp.encrypt_secret(settings, secret),
        password_score=body.password_score,
        settings={},
    )
    db.add(user)
    db.flush()
    _, token = sessions.create_challenge(db, user, "registration")
    audit.append(
        db, settings, visitor_actor(ctx, user.id), "user_registered",
        target_type="user", target_id=user.id,
    )  # fmt: skip
    db.commit()
    cookies.set_challenge(response, token, https=settings.https)
    return {"otpauth_uri": totp.provisioning_uri(secret, user.email)}


@router.post("/register/verify")
def register_verify(
    body: CodeIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    ch = sessions.load_challenge(db, request.cookies.get(sessions.CHALLENGE_COOKIE), "registration")
    user = db.get(User, ch.user_id) if ch else None
    if ch is None or user is None or user.status != "pending_2fa":
        raise Unauthorized(
            "Your sign-up step expired. Sign in to continue.", code="challenge_expired"
        )
    if not signin.check_totp(settings, user, body.code):
        ch.attempts += 1
        if ch.attempts >= sessions.MAX_CHALLENGE_ATTEMPTS:
            db.delete(ch)  # burned: start again by signing in (SDS 6.3)
        db.commit()
        raise _invalid_code()
    now = utcnow()
    user.status = "active"
    user.activated_at = now
    user.last_login_at = now
    user.recovery_confirmed = True
    db.delete(ch)
    codes = signin.issue_backup_codes(db, settings, user)
    actor = user_actor(ctx, user)
    audit.append(db, settings, actor, "totp_enabled", target_type="user", target_id=user.id)
    _start_session(db, settings, response, user, ctx)
    audit.append(
        db, settings, actor, "signin_success", target_type="user", target_id=user.id,
        details={"method": "registration"},
    )  # fmt: skip
    db.commit()
    return {"user": user_out(user), "vault": vault_out(user), "backup_codes": codes}


@router.post("/login")
def login(
    body: LoginIn,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    limiter.hit("login_ip", ctx.ip or "-")
    limiter.hit("login_email", body.email)
    user = _find_user(db, body.email)
    if user is None:
        passwords.dummy_verify()  # same cost as a real check (INV-12)
        audit.append(
            db, settings, visitor_actor(ctx), "signin_failed", details={"reason": "unknown_account"}
        )
        db.commit()
        raise _signin_failed()
    actor = visitor_actor(ctx, user.id)
    if sessions.is_locked(user):
        passwords.dummy_verify()
        audit.append(
            db, settings, actor, "signin_failed", target_type="user", target_id=user.id,
            details={"reason": "locked"},
        )  # fmt: skip
        db.commit()
        raise _signin_failed()
    if not passwords.verify_secret(user.auth_hash, b64u_decode(body.auth_key)):
        signin.record_failure(db, settings, user, actor, "bad_password")
        db.commit()
        raise _signin_failed()
    # Password proven. The failure counter is reset only after the second
    # factor too, so wrong TOTP codes keep counting toward the lockout.
    if user.status == "pending_2fa":
        _, token = sessions.create_challenge(db, user, "registration")
        db.commit()
        cookies.set_challenge(response, token, https=settings.https)
        secret = totp.decrypt_secret(settings, user.totp_secret_enc)
        return {"next": "register_totp", "otpauth_uri": totp.provisioning_uri(secret, user.email)}
    _, token = sessions.create_challenge(db, user, "login")
    db.commit()
    cookies.set_challenge(response, token, https=settings.https)
    return {"next": "totp"}


@router.post("/login/totp")
def login_totp(
    body: CodeOrBackup,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    ch = sessions.load_challenge(db, request.cookies.get(sessions.CHALLENGE_COOKIE), "login")
    user = db.get(User, ch.user_id) if ch else None
    if ch is None or user is None or user.status != "active":
        raise _signin_failed()
    limiter.hit("totp", user.id)
    actor = visitor_actor(ctx, user.id)
    if sessions.is_locked(user):
        db.delete(ch)
        db.commit()
        raise _signin_failed()
    method = signin.check_second_factor(db, settings, user, body.code, body.backup_code)
    if method is None:
        ch.attempts += 1
        locked = signin.record_failure(db, settings, user, actor, "bad_code")
        if locked or ch.attempts >= sessions.MAX_CHALLENGE_ATTEMPTS:
            db.delete(ch)
        db.commit()
        raise _signin_failed() if locked else _invalid_code()
    user.failed_attempts = 0
    user.last_login_at = utcnow()
    db.delete(ch)
    actor = user_actor(ctx, user)
    if method == "backup_code":
        audit.append(db, settings, actor, "backup_code_used", target_type="user", target_id=user.id)
    _start_session(db, settings, response, user, ctx)
    audit.append(
        db, settings, actor, "signin_success", target_type="user", target_id=user.id,
        details={"method": method},
    )  # fmt: skip
    db.commit()
    return {"user": user_out(user), "vault": vault_out(user)}


@router.post("/recover/start")
def recover_start(
    body: RecoverStartIn,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    limiter.hit("recover_ip", ctx.ip or "-")
    user = _find_user(db, body.email)
    ok = False
    if user is None or user.status != "active" or sessions.is_locked(user):
        passwords.dummy_verify()
    else:
        ok = passwords.verify_secret(user.recovery_auth_hash, b64u_decode(body.recovery_auth))
    if not ok or user is None:
        audit.append(
            db, settings, visitor_actor(ctx, user.id if user else None), "recovery_failed",
            target_type="user" if user else None, target_id=user.id if user else None,
        )  # fmt: skip
        if user is not None and user.status == "active" and not sessions.is_locked(user):
            signin.record_failure(db, settings, user, visitor_actor(ctx, user.id), "bad_recovery")
        db.commit()
        raise _signin_failed()
    _, token = sessions.create_challenge(db, user, "recover")
    db.commit()
    cookies.set_challenge(response, token, https=settings.https)
    return {"vault_recovery": vault_recovery_out(user)}


@router.post("/recover/complete")
def recover_complete(
    body: RecoverCompleteIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    ctx: RequestContext = Depends(request_context),
) -> dict[str, Any]:
    ch = sessions.load_challenge(db, request.cookies.get(sessions.CHALLENGE_COOKIE), "recover")
    user = db.get(User, ch.user_id) if ch else None
    if ch is None or user is None or user.status != "active" or sessions.is_locked(user):
        raise _signin_failed()
    method = signin.check_second_factor(db, settings, user, body.code, body.backup_code)
    if method is None:
        ch.attempts += 1
        locked = signin.record_failure(db, settings, user, visitor_actor(ctx, user.id), "bad_code")
        if locked or ch.attempts >= sessions.MAX_CHALLENGE_ATTEMPTS:
            db.delete(ch)
        db.commit()
        raise _signin_failed() if locked else _invalid_code()
    user.kdf_salt = body.salt
    user.kdf_iterations = body.iterations
    user.auth_hash = passwords.hash_secret(b64u_decode(body.auth_key))
    user.priv_enc_by_kek = body.priv_enc_by_kek.model_dump()
    user.priv_sign_by_kek = body.priv_sign_by_kek.model_dump()
    user.vault_key_by_kek = body.vault_key_by_kek.model_dump()
    user.password_score = body.password_score
    user.force_password_change = False
    user.failed_attempts = 0
    user.last_login_at = utcnow()
    db.delete(ch)
    sessions.revoke_all(db, user.id)  # every other device is signed out (FR-AUTH-10)
    actor = user_actor(ctx, user)
    if method == "backup_code":
        audit.append(db, settings, actor, "backup_code_used", target_type="user", target_id=user.id)
    _start_session(db, settings, response, user, ctx)
    audit.append(db, settings, actor, "account_recovered", target_type="user", target_id=user.id)
    db.commit()
    return {"user": user_out(user), "vault": vault_out(user)}


@router.get("/me")
def me(auth: Auth = Depends(current_auth_any)) -> dict[str, Any]:
    return {"user": user_out(auth.user), "vault": vault_out(auth.user)}


@router.post("/logout")
def logout(
    response: Response,
    auth: Auth = Depends(current_auth_any),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    row = db.merge(auth.session)
    sessions.revoke(db, row)
    audit.append(db, settings, auth.actor, "signout", target_type="session", target_id=row.id)
    db.commit()
    cookies.clear_session(response, https=settings.https)
    return {"ok": True}

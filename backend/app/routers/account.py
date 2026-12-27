"""Session and account management (SDS 9.2; FR-SEC-*, FR-AUTH-09, FR-KEY-04/07)."""

from __future__ import annotations

import csv
import io
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, current_auth, current_auth_any, get_app_settings
from app.errors import AppError, NotFound, Unauthorized
from app.models import Alert, AuditEntry, BackupCode, Challenge, SessionRow
from app.models.base import utcnow
from app.schemas.account import (
    CodeOnly,
    DeleteAccountIn,
    PasswordChangeIn,
    RecoveryKeyIn,
    SettingsIn,
    TotpResetStartIn,
)
from app.security import cookies
from app.services import audit, passwords, sessions, signin, totp
from app.services.encoding import b64u_decode
from app.services.ratelimit import limiter
from app.services.views import user_out, vault_out

router = APIRouter(prefix="/account", tags=["account"])


def _bad_code() -> AppError:
    return Unauthorized("The code or password is not correct.", code="invalid_code")


def _guard(auth: Auth) -> None:
    # A locked account gets no more guesses, even with a valid session (FR-AUTH-06).
    limiter.hit("account_verify", auth.user.id)
    if sessions.is_locked(auth.user):
        raise _bad_code()


def _require_code(db: Session, settings: Settings, auth: Auth, code: str) -> None:
    """Sensitive changes need a fresh TOTP code; failures count toward lockout."""
    _guard(auth)
    if not signin.check_totp(settings, auth.user, code):
        signin.record_failure(db, settings, auth.user, auth.actor, "bad_code")
        db.commit()
        raise _bad_code()


def _require_password(db: Session, settings: Settings, auth: Auth, auth_key: str) -> None:
    _guard(auth)
    if not passwords.verify_secret(auth.user.auth_hash, b64u_decode(auth_key)):
        signin.record_failure(db, settings, auth.user, auth.actor, "bad_password")
        db.commit()
        raise _bad_code()


# ---- sessions (FR-SEC-02, FR-AUTH-09) ----


@router.get("/sessions")
def list_sessions(auth: Auth = Depends(current_auth), db: Session = Depends(get_db)) -> list[Any]:
    now = utcnow()
    rows = db.scalars(
        select(SessionRow)
        .where(
            SessionRow.user_id == auth.user.id,
            SessionRow.revoked_at.is_(None),
            SessionRow.expires_at > now,
        )
        .order_by(SessionRow.last_seen_at.desc())
    ).all()
    return [
        {
            "id": r.id,
            "device": r.user_agent or "Unknown browser",
            "ip": r.ip,
            "created_at": r.created_at.isoformat(),
            "last_seen_at": r.last_seen_at.isoformat(),
            "current": r.id == auth.session.id,
        }
        for r in rows
        if now - r.last_seen_at < sessions.IDLE_TTL
    ]


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    row = db.get(SessionRow, session_id)
    if row is None or row.user_id != auth.user.id or row.revoked_at is not None:
        raise NotFound()
    sessions.revoke(db, row)
    audit.append(
        db, settings, auth.actor, "session_revoked", target_type="session", target_id=row.id
    )
    db.commit()
    return {"ok": True}


@router.post("/sessions/revoke-others")
def revoke_others(
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, int]:
    n = sessions.revoke_all(db, auth.user.id, except_id=auth.session.id)
    audit.append(
        db, settings, auth.actor, "session_revoked", target_type="user", target_id=auth.user.id,
        details={"count": n, "scope": "others"},
    )  # fmt: skip
    db.commit()
    return {"revoked": n}


# ---- password, recovery key, backup codes, authenticator ----


@router.post("/password")
def change_password(
    body: PasswordChangeIn,
    response: Response,
    auth: Auth = Depends(current_auth_any),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """FR-SEC-03 / FR-KEY-04: only the private-key blobs change; files are untouched."""
    if sessions.is_locked(auth.user):
        raise _bad_code()
    _require_password(db, settings, auth, body.auth_key)
    _require_code(db, settings, auth, body.code)
    u = auth.user
    u.kdf_salt = body.salt
    u.kdf_iterations = body.iterations
    u.auth_hash = passwords.hash_secret(b64u_decode(body.new_auth_key))
    u.priv_enc_by_kek = body.priv_enc_by_kek.model_dump()
    u.priv_sign_by_kek = body.priv_sign_by_kek.model_dump()
    u.vault_key_by_kek = body.vault_key_by_kek.model_dump()
    u.password_score = body.password_score
    u.force_password_change = False
    u.failed_attempts = 0
    # Rotate: end every session (including this one) and issue a fresh token.
    sessions.revoke_all(db, u.id)
    _, token = sessions.create_session(
        db, u, ip=auth.ctx.ip, user_agent=auth.ctx.user_agent, device_id=auth.ctx.device_id
    )
    audit.append(db, settings, auth.actor, "password_changed", target_type="user", target_id=u.id)
    db.commit()
    cookies.set_session(response, token, https=settings.https)
    return {"user": user_out(u), "vault": vault_out(u)}


@router.post("/recovery-key")
def regenerate_recovery_key(
    body: RecoveryKeyIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    """FR-KEY-07: the old recovery key stops working because its blobs are replaced."""
    _require_code(db, settings, auth, body.code)
    u = auth.user
    u.recovery_auth_hash = passwords.hash_secret(b64u_decode(body.recovery_auth))
    u.priv_enc_by_recovery = body.priv_enc_by_recovery.model_dump()
    u.priv_sign_by_recovery = body.priv_sign_by_recovery.model_dump()
    u.vault_key_by_recovery = body.vault_key_by_recovery.model_dump()
    u.recovery_confirmed = True
    audit.append(
        db, settings, auth.actor, "recovery_key_regenerated", target_type="user", target_id=u.id
    )
    db.commit()
    return {"ok": True}


@router.post("/backup-codes")
def regenerate_backup_codes(
    body: CodeOnly,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, list[str]]:
    _require_code(db, settings, auth, body.code)
    codes = signin.issue_backup_codes(db, settings, auth.user)
    audit.append(
        db, settings, auth.actor, "backup_codes_regenerated", target_type="user",
        target_id=auth.user.id,
    )  # fmt: skip
    db.commit()
    return {"backup_codes": codes}


@router.post("/totp/reset/start")
def totp_reset_start(
    body: TotpResetStartIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, str]:
    """FR-SEC-04: password + current code, then a code from the new secret. 2FA never turns off."""
    _require_password(db, settings, auth, body.auth_key)
    _require_code(db, settings, auth, body.code)
    secret = totp.new_secret()
    sessions.create_challenge(
        db, auth.user, "totp_reset", {"secret_enc": totp.encrypt_secret(settings, secret)}
    )
    db.commit()
    return {"otpauth_uri": totp.provisioning_uri(secret, auth.user.email)}


@router.post("/totp/reset/complete")
def totp_reset_complete(
    body: CodeOnly,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    ch = db.scalar(
        select(Challenge).where(Challenge.user_id == auth.user.id, Challenge.kind == "totp_reset")
    )
    if ch is None or utcnow() >= ch.expires_at:
        raise NotFound("Start the authenticator reset again.")
    new_secret = totp.decrypt_secret(settings, ch.data["secret_enc"])
    step = totp.verify_code(new_secret, body.code, 0)
    if step is None:
        ch.attempts += 1
        if ch.attempts >= sessions.MAX_CHALLENGE_ATTEMPTS:
            db.delete(ch)
        db.commit()
        raise _bad_code()
    auth.user.totp_secret_enc = ch.data["secret_enc"]
    auth.user.totp_last_step = step
    db.delete(ch)
    audit.append(db, settings, auth.actor, "totp_reset", target_type="user", target_id=auth.user.id)
    db.commit()
    return {"ok": True}


# ---- recent sign-ins and "this wasn't me" (FR-SEC-05) ----


@router.get("/signins")
def recent_signins(auth: Auth = Depends(current_auth), db: Session = Depends(get_db)) -> list[Any]:
    rows = db.scalars(
        select(AuditEntry)
        .where(
            AuditEntry.target_id == auth.user.id,
            AuditEntry.event.in_(["signin_success", "signin_failed", "new_device"]),
        )
        .order_by(AuditEntry.seq.desc())
        .limit(20)
    ).all()
    return [
        {
            "seq": e.seq,
            "ts": e.ts.isoformat(),
            "event": e.event,
            "ip": e.ip,
            "device": e.user_agent,
            "details": e.details,
        }
        for e in rows
    ]


@router.post("/signins/{seq}/not-me")
def disown_signin(
    seq: int,
    response: Response,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    e = db.get(AuditEntry, seq)
    if e is None or e.target_id != auth.user.id or e.event not in ("signin_success", "new_device"):
        raise NotFound()
    sessions.revoke_all(db, auth.user.id)
    auth.user.force_password_change = True
    audit.append(
        db, settings, auth.actor, "signin_disowned", target_type="user", target_id=auth.user.id,
        details={"seq": seq},
    )  # fmt: skip
    db.commit()
    cookies.clear_session(response, https=settings.https)
    return {"ok": True}


# ---- security score (FR-SEC-01) ----


@router.get("/security-score")
def security_score(auth: Auth = Depends(current_auth), db: Session = Depends(get_db)) -> Any:
    u = auth.user
    codes_left = len(
        db.scalars(
            select(BackupCode.id).where(BackupCode.user_id == u.id, BackupCode.used_at.is_(None))
        ).all()
    )
    unreviewed = len(
        db.scalars(
            select(Alert.id).where(
                Alert.user_id == u.id, Alert.kind == "new_signin", Alert.acknowledged_at.is_(None)
            )
        ).all()
    )
    items = [
        {"id": "totp", "label": "Two-factor authentication on", "ok": True, "weight": 25},
        {
            "id": "recovery",
            "label": "Recovery key saved",
            "ok": bool(u.recovery_confirmed),
            "weight": 25,
        },
        {
            "id": "password",
            "label": "Strong password at last change",
            "ok": u.password_score >= 3,
            "weight": 20,
        },
        {
            "id": "backup_codes",
            "label": f"Backup codes remaining ({codes_left} of 10)",
            "ok": codes_left >= 3,
            "weight": 15,
        },
        {
            "id": "alerts",
            "label": "No unreviewed new sign-ins"
            if not unreviewed
            else f"{unreviewed} new sign-in(s) to review",
            "ok": unreviewed == 0,
            "weight": 15,
        },
    ]
    score = sum(int(i["weight"]) for i in items if i["ok"])  # type: ignore[call-overload]
    return {"score": score, "items": items}


# ---- alerts ----


@router.get("/alerts")
def list_alerts(auth: Auth = Depends(current_auth), db: Session = Depends(get_db)) -> list[Any]:
    rows = db.scalars(
        select(Alert)
        .where(Alert.user_id == auth.user.id)
        .order_by(Alert.created_at.desc())
        .limit(50)
    ).all()
    return [
        {
            "id": a.id,
            "severity": a.severity,
            "kind": a.kind,
            "message": a.message,
            "created_at": a.created_at.isoformat(),
            "acknowledged": a.acknowledged_at is not None,
        }
        for a in rows
    ]


@router.post("/alerts/{alert_id}/ack")
def ack_alert(
    alert_id: str, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, bool]:
    a = db.get(Alert, alert_id)
    if a is None or a.user_id != auth.user.id:
        raise NotFound()
    a.acknowledged_at = a.acknowledged_at or utcnow()
    db.commit()
    return {"ok": True}


# ---- own activity (FR-AUD-05) ----


def _parse_date(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError as exc:
        raise AppError("Invalid date.", code="validation_error") from exc
    from datetime import UTC

    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def activity_rows(
    db: Session, user_id: str, event: str | None, start: str | None, end: str | None
) -> list[AuditEntry]:
    stmt = select(AuditEntry).where(
        (AuditEntry.actor_id == user_id) | (AuditEntry.target_id == user_id)
    )
    if event:
        stmt = stmt.where(AuditEntry.event == event)
    if (s := _parse_date(start)) is not None:
        stmt = stmt.where(AuditEntry.ts >= s)
    if (e := _parse_date(end)) is not None:
        stmt = stmt.where(AuditEntry.ts <= e)
    return list(db.scalars(stmt.order_by(AuditEntry.seq.desc()).limit(1000)).all())


def entry_out(e: AuditEntry) -> dict[str, Any]:
    return {
        "seq": e.seq,
        "ts": e.ts.isoformat(),
        "event": e.event,
        "actor_label": e.actor_label,
        "ip": e.ip,
        "device": e.user_agent,
        "target_type": e.target_type,
        "target_id": e.target_id,
        "details": e.details,
    }


def own_entry_out(e: AuditEntry, user_id: str) -> dict[str, Any]:
    """An entry as its subject sees it: another actor's IP and device stay hidden."""
    out = entry_out(e)
    if e.actor_id != user_id:
        out["ip"] = out["device"] = None
    return out


@router.get("/activity", response_model=None)
def activity(
    event: str | None = Query(default=None, max_length=40),
    from_: str | None = Query(default=None, alias="from", max_length=40),
    to: str | None = Query(default=None, max_length=40),
    format: str = Query(default="json", pattern="^(json|csv)$"),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
) -> Response | list[Any]:
    rows = [
        own_entry_out(e, auth.user.id) for e in activity_rows(db, auth.user.id, event, from_, to)
    ]
    if format == "json":
        return rows
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["seq", "time", "event", "ip", "device", "target_type", "target_id"])
    for r in rows:
        # Neutralise spreadsheet formulas in exported text (CSV injection).
        w.writerow(
            [
                str(v).lstrip("=+-@") if isinstance(v, str) else v
                for v in (
                    r["seq"], r["ts"], r["event"], r["ip"], r["device"],
                    r["target_type"], r["target_id"],
                )
            ]
        )  # fmt: skip
    return Response(
        buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="amanah-activity.csv"'},
    )


# ---- settings (WORKFLOW 6.9) ----


@router.get("/settings")
def get_settings_(auth: Auth = Depends(current_auth)) -> dict[str, Any]:
    return {"name": auth.user.name, **(auth.user.settings or {})}


@router.put("/settings")
def put_settings(
    body: SettingsIn, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, Any]:
    data = body.model_dump(exclude_none=True)
    if "name" in data:
        auth.user.name = " ".join(data.pop("name").split())
    auth.user.settings = {**(auth.user.settings or {}), **data}
    db.commit()
    return {"name": auth.user.name, **auth.user.settings}


# ---- privacy: export and crypto-shredding delete (FR-PRV-01, FR-PRV-02) ----


@router.get("/export")
def export_data(
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """Metadata as JSON; the browser adds the decrypted files and builds the ZIP."""
    from app.models import File, FileKey, FileVersion, Folder, ShareLink
    from app.routers.links import link_out

    uid = auth.user.id
    files = db.scalars(select(File).where(File.owner_id == uid)).all()
    out_files = []
    for f in files:
        versions = db.scalars(select(FileVersion).where(FileVersion.file_id == f.id)).all()
        out_files.append(
            {
                "id": f.id,
                "classification": f.classification,
                "folder_id": f.folder_id,
                "created_at": f.created_at.isoformat(),
                "deleted_at": f.deleted_at.isoformat() if f.deleted_at else None,
                "versions": [
                    {"id": v.id, "version_no": v.version_no, "size": v.blob_size} for v in versions
                ],
            }
        )
    given = db.scalars(
        select(FileKey).where(FileKey.granted_by == uid, FileKey.user_id != uid)
    ).all()
    received = db.scalars(
        select(FileKey).where(FileKey.user_id == uid, FileKey.role != "owner")
    ).all()
    data = {
        "format": "amanah-export/v1",
        "exported_at": utcnow().isoformat(),
        "profile": user_out(auth.user),
        "folders": [
            {"id": f.id, "parent_id": f.parent_id}
            for f in db.scalars(select(Folder).where(Folder.owner_id == uid))
        ],
        "files": out_files,
        "shares_given": [
            {"file_id": k.file_id, "recipient_id": k.user_id, "role": k.role} for k in given
        ],
        "shares_received": [
            {"file_id": k.file_id, "role": k.role, "granted_by": k.granted_by} for k in received
        ],
        "links": [
            link_out(li) for li in db.scalars(select(ShareLink).where(ShareLink.created_by == uid))
        ],
        "activity": [own_entry_out(e, uid) for e in activity_rows(db, uid, None, None, None)],
    }
    audit.append(db, settings, auth.actor, "data_exported", target_type="user", target_id=uid)
    db.commit()
    return data


@router.delete("")
def delete_account(
    body: DeleteAccountIn,
    response: Response,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    from app.models import User
    from app.services.files import remove_blobs
    from app.services.shred import shred_user

    _require_password(db, settings, auth, body.auth_key)
    _require_code(db, settings, auth, body.code)
    if auth.user.role == "admin":
        admins = db.scalars(select(User.id).where(User.role == "admin")).all()
        if len(admins) <= 1:
            raise AppError("The last admin cannot delete their account.", code="last_admin")
    paths = shred_user(db, settings, auth.user, auth.actor)
    db.commit()
    remove_blobs(settings, paths)
    cookies.clear_session(response, https=settings.https)
    return {"ok": True}

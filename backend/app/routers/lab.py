"""Attack Lab endpoints (SDS 10, FR-LAB-01). Admin + AMANAH_DEMO_MODE only; else 404.

Each endpoint changes only the seeded demo data and says what it did. The
frontend then performs the normal user action and shows the defence firing.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, get_app_settings, require_demo_admin
from app.errors import AppError, NotFound
from app.models import AuditEntry, File, FileVersion, User
from app.services import audit, demo, storage

router = APIRouter(prefix="/admin/lab", tags=["lab"])


def _state(settings: Settings) -> dict[str, Any]:
    state = demo.load_state(settings)
    if not state:
        raise AppError("Run `uv run amanah seed-demo` first.", code="no_demo_data")
    return state


def _lab_version(db: Session, state: dict[str, Any]) -> FileVersion:
    v = db.get(FileVersion, state["lab_version_id"])
    if v is None:
        raise AppError("Demo data is missing; run `amanah reset-demo`.", code="no_demo_data")
    return v


def _log(db: Session, settings: Settings, auth: Auth, action: str, **details: Any) -> None:
    audit.append(db, settings, auth.actor, "lab_action", details={"action": action, **details})


@router.get("/state")
def lab_state(
    auth: Auth = Depends(require_demo_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    state = _state(settings)
    v = _lab_version(db, state)
    return {
        "users": state["users"],
        "lab_file_id": state["lab_file_id"],
        "lab_version_id": state["lab_version_id"],
        "report_file_id": state["report_file_id"],
        "blob_tampered": v.blob_path != state["lab_blob_path"],
        "signature_forged": v.signature != state["lab_signature"],
        "audit_tampered_seq": state.get("audit_tampered_seq"),
    }


@router.post("/tamper-blob")
def tamper_blob(
    auth: Auth = Depends(require_demo_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """Flip one byte in a copy of the lab blob and point the demo version at it."""
    state = _state(settings)
    v = _lab_version(db, state)
    data = bytearray(storage.read_bytes(settings, state["lab_blob_path"]))
    offset = len(data) // 2
    data[offset] ^= 0x01
    copy = storage.write_bytes(settings, bytes(data))
    if v.blob_path != state["lab_blob_path"]:
        storage.delete(settings, v.blob_path)
    v.blob_path = copy.rel_path
    _log(db, settings, auth, "tamper_blob", offset=offset)
    db.commit()
    return {"file_id": v.file_id, "version_id": v.id, "offset": offset, "flipped_bit": 1}


@router.post("/forge-signature")
def forge_signature(
    auth: Auth = Depends(require_demo_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """Swap in a signature made with mallory's key (a malicious server or DB)."""
    state = _state(settings)
    v = _lab_version(db, state)
    v.signature = state["forged_signature"]
    _log(db, settings, auth, "forge_signature")
    db.commit()
    return {"file_id": v.file_id, "version_id": v.id, "signed_by": "mallory@amanah.test"}


@router.post("/tamper-audit")
def tamper_audit(
    auth: Auth = Depends(require_demo_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """Edit one audit entry's details directly (as a DB insider would)."""
    state = _state(settings)
    if state.get("audit_tampered_seq"):
        return {"seq": state["audit_tampered_seq"], "already": True}
    target = db.scalar(
        select(AuditEntry)
        .where(AuditEntry.event == "signin_success")
        .order_by(AuditEntry.seq.desc())
    ) or db.scalar(select(AuditEntry).order_by(AuditEntry.seq.desc()))
    if target is None:
        raise NotFound()
    state["audit_tampered_seq"] = target.seq
    state["audit_original_details"] = target.details
    state["audit_original_ip"] = target.ip
    target.ip = "203.0.113.66"  # documentation-range address
    target.details = {**(target.details or {}), "note": "edited by insider"}
    db.commit()
    demo.save_state(settings, state)
    return {"seq": target.seq, "changed": ["ip", "details"]}


@router.post("/restore")
def restore(
    auth: Auth = Depends(require_demo_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    """Undo the lab changes so the demo can be repeated."""
    state = _state(settings)
    v = _lab_version(db, state)
    if v.blob_path != state["lab_blob_path"]:
        storage.delete(settings, v.blob_path)
        v.blob_path = state["lab_blob_path"]
    v.signature = state["lab_signature"]
    seq = state.pop("audit_tampered_seq", None)
    if seq:
        e = db.get(AuditEntry, seq)
        if e is not None:
            e.details = state.pop("audit_original_details", {})
            e.ip = state.pop("audit_original_ip", None)
    db.commit()
    demo.save_state(settings, state)
    _log(db, settings, auth, "restore")
    db.commit()
    return {"ok": True}


def _short(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _short(v) for k, v in value.items()}
    if isinstance(value, str) and len(value) > 28:
        return value[:24] + "…"
    return value


TABLES = {
    "users": (
        User,
        ["email", "auth_hash", "public_enc_key", "priv_enc_by_kek", "totp_secret_enc"],
    ),
    "files": (File, ["id", "owner_id", "classification", "key_epoch", "created_at"]),
    "file_versions": (
        FileVersion,
        ["file_id", "meta_ct", "content_iv", "content_sha256", "signature", "blob_path"],
    ),
}


@router.get("/raw-rows")
def raw_rows(
    table: str = Query(pattern="^(users|files|file_versions)$"),
    auth: Auth = Depends(require_demo_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """The insider's view of the database: demo users only, values truncated."""
    model, cols = TABLES[table]
    demo_ids = list(_state(settings)["users"].values())
    stmt = select(model)
    if model is User:
        stmt = stmt.where(User.id.in_(demo_ids))
    elif model is File:
        stmt = stmt.where(File.owner_id.in_(demo_ids))
    else:
        stmt = stmt.join(File, File.id == FileVersion.file_id).where(File.owner_id.in_(demo_ids))
    rows = db.scalars(stmt.limit(8)).all()
    out = []
    for r in rows:
        row = {}
        for c in cols:
            val = getattr(r, c)
            row[c] = _short(val.isoformat() if hasattr(val, "isoformat") else val)
        out.append(row)
    return {"table": table, "columns": cols, "rows": out}

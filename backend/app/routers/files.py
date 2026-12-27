"""Files: upload, list, download, versions, rename, move, trash (SDS 9.4; FR-FILE-*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Form, Query, UploadFile
from fastapi import File as FormFile
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.deps import Auth, current_auth, get_app_settings
from app.errors import AppError, Conflict, NotFound
from app.models import (
    Alert,
    File,
    FileKey,
    FileVersion,
    RestrictedShare,
    ShareLink,
)
from app.models.base import utcnow
from app.routers.folders import own_folder
from app.schemas.files import (
    ClassificationIn,
    IntegrityIn,
    MoveIn,
    RenameIn,
    RotateMeta,
    UploadMeta,
    VersionMeta,
)
from app.services import audit, restricted, signatures, storage
from app.services import files as fs
from app.services.access import Action, consume_download, link_is_valid, require, share_is_valid
from app.services.encoding import b64u_decode

router = APIRouter(prefix="/files", tags=["files"])


def _file(db: Session, file_id: str) -> File | None:
    return db.get(File, file_id) if len(file_id) <= 36 else None


def _check_epoch(f: File, key_epoch: int) -> None:
    if key_epoch != f.key_epoch:
        raise Conflict("This file's key was rotated. Reload and try again.", code="stale_epoch")


def _my_key(db: Session, f: File, user_id: str) -> FileKey | None:
    return db.scalar(select(FileKey).where(FileKey.file_id == f.id, FileKey.user_id == user_id))


@router.get("")
def list_files(
    scope: str = Query(default="mine", pattern="^(mine|shared|trash)$"),
    folder_id: str | None = Query(default=None, max_length=36),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
) -> list[Any]:
    uid = auth.user.id
    if scope == "shared":
        keys = db.scalars(
            select(FileKey).where(FileKey.user_id == uid, FileKey.role != "owner")
        ).all()
        out = []
        for k in keys:
            f = db.get(File, k.file_id)
            # Same rule as the access service: only live, valid shares are listed.
            if f is None or f.deleted_at is not None or not share_is_valid(k, f):
                continue
            out.append(fs.file_row(db, f, auth.user, k))
        return out
    stmt = select(File).where(File.owner_id == uid)
    if scope == "trash":
        stmt = stmt.where(File.deleted_at.is_not(None))
    else:
        stmt = stmt.where(File.deleted_at.is_(None))
        if folder_id == "root":
            stmt = stmt.where(File.folder_id.is_(None))
        elif folder_id:
            stmt = stmt.where(File.folder_id == folder_id)
    files = db.scalars(stmt.order_by(File.updated_at.desc())).all()
    return [fs.file_row(db, f, auth.user, _my_key(db, f, uid)) for f in files]


@router.get("/usage")
def usage(
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, int]:
    return {"used": fs.used_bytes(db, auth.user.id), "quota": settings.quota_mb * 1024 * 1024}


@router.post("")
def upload(
    meta: str = Form(...),
    blob: UploadFile = FormFile(...),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    m = fs.parse_meta(UploadMeta, meta)
    own_folder(db, auth, m.folder_id)
    if db.get(File, m.file_id) is not None or db.get(FileVersion, m.version_id) is not None:
        raise Conflict("That id is already used.", code="duplicate_id")
    max_bytes = storage.max_ciphertext(settings.max_file_mb)
    stored, content_hash, meta_hash = fs.store_verified_blob(
        db, settings, auth.actor, blob=blob, file_id=m.file_id, version_id=m.version_id,
        signer=auth.user, meta_ct=m.meta_ct, signature=m.signature, max_bytes=max_bytes,
    )  # fmt: skip
    try:
        fs.check_quota(db, settings, auth.user.id, stored.size)
        now = utcnow()
        f = File(
            id=m.file_id,
            owner_id=auth.user.id,
            folder_id=m.folder_id,
            classification=m.classification,
            key_epoch=1,
            current_version_id=m.version_id,
            created_at=now,
            updated_at=now,
        )
        db.add(f)
        db.flush()
        db.add(
            FileVersion(
                id=m.version_id, file_id=f.id, version_no=1, uploader_id=auth.user.id,
                signer_id=auth.user.id, content_iv=m.content_iv, meta_iv=m.meta_iv,
                meta_ct=m.meta_ct, blob_path=stored.rel_path, blob_size=stored.size,
                content_sha256=content_hash, meta_sha256=meta_hash, signature=m.signature,
                created_at=now,
            )
        )  # fmt: skip
        own_key = FileKey(
            file_id=f.id, user_id=auth.user.id, key_epoch=1, wrapped_key=m.wrapped_key,
            role="owner", granted_by=auth.user.id,
        )  # fmt: skip
        db.add(own_key)
        audit.append(
            db, settings, auth.actor, "file_uploaded", target_type="file", target_id=f.id,
            details={"size": stored.size, "classification": f.classification},
        )  # fmt: skip
        db.commit()
    except BaseException:
        db.rollback()
        storage.delete(settings, stored.rel_path)
        raise
    return fs.file_row(db, f, auth.user, own_key)


@router.get("/{file_id}")
def details(
    file_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    f = _file(db, file_id)
    try:
        grant = require(db, auth.user, Action.READ_META, f, settings=settings, actor=auth.actor)
    finally:
        db.commit()  # keep a canary alert even when access is denied (FR-ADM-04)
    assert f is not None  # noqa: S101 - require() raised otherwise
    row = fs.file_row(db, f, auth.user, _my_key(db, f, auth.user.id))
    versions = db.scalars(
        select(FileVersion)
        .where(FileVersion.file_id == f.id)
        .order_by(FileVersion.version_no.desc())
    ).all()
    row["versions"] = [fs.version_out(v) for v in versions]
    row["signers"] = {v.signer_id: fs.person(db, v.signer_id) for v in versions if v.signer_id}
    if grant.kind == "owner":
        shares = db.scalars(
            select(FileKey).where(FileKey.file_id == f.id, FileKey.role != "owner")
        ).all()
        row["shares"] = [
            {
                "id": k.id,
                "recipient": fs.person(db, k.user_id),
                "role": k.role,
                "expires_at": k.expires_at.isoformat() if k.expires_at else None,
                "max_downloads": k.max_downloads,
                "downloads": k.downloads,
                "allow_reshare": k.allow_reshare,
                "valid": share_is_valid(k, f),
                "created_at": k.created_at.isoformat(),
            }
            for k in shares
        ]
        links = db.scalars(select(ShareLink).where(ShareLink.file_id == f.id)).all()
        row["links"] = [
            {
                "id": li.id,
                "expires_at": li.expires_at.isoformat(),
                "downloads": li.downloads,
                "max_downloads": li.max_downloads,
                "has_password": li.has_password,
                "one_time": li.one_time,
                "active": link_is_valid(li),
            }
            for li in links
        ]
        approvers = db.scalars(select(RestrictedShare).where(RestrictedShare.file_id == f.id)).all()
        row["approvers"] = [{"user": fs.person(db, a.approver_id), "x": a.x} for a in approvers]
    return row


@router.patch("/{file_id}")
def move(
    file_id: str,
    body: MoveIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    f = _file(db, file_id)
    require(db, auth.user, Action.MOVE, f)
    assert f is not None  # noqa: S101
    own_folder(db, auth, body.folder_id)
    f.folder_id = body.folder_id
    f.updated_at = utcnow()
    audit.append(db, settings, auth.actor, "file_moved", target_type="file", target_id=f.id)
    db.commit()
    return {"ok": True, "folder_id": f.folder_id}


@router.put("/{file_id}/meta")
def rename(
    file_id: str,
    body: RenameIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """New encrypted name for the current version, re-signed by the renamer (SDS 5.6)."""
    import hashlib

    f = _file(db, file_id)
    require(db, auth.user, Action.RENAME, f)
    assert f is not None  # noqa: S101
    _check_epoch(f, body.key_epoch)
    v = db.get(FileVersion, f.current_version_id)
    if v is None:
        raise NotFound()
    meta_digest = hashlib.sha256(b64u_decode(body.meta_ct)).digest()
    msg = signatures.manifest(f.id, v.id, auth.user.id, b64u_decode(v.content_sha256), meta_digest)
    if not signatures.verify(auth.user.public_sign_key, msg, body.signature):
        audit.append(
            db, settings, auth.actor, "bad_signature", target_type="file", target_id=f.id,
            details={"version_id": v.id, "op": "rename"},
        )  # fmt: skip
        db.commit()
        raise AppError("The signature did not verify.", code="bad_signature")
    from app.services.encoding import b64u_encode

    v.meta_iv, v.meta_ct, v.meta_sha256 = body.meta_iv, body.meta_ct, b64u_encode(meta_digest)
    v.signature, v.signer_id = body.signature, auth.user.id
    f.updated_at = utcnow()
    audit.append(db, settings, auth.actor, "file_renamed", target_type="file", target_id=f.id)
    db.commit()
    return fs.version_out(v)


@router.post("/{file_id}/versions")
def upload_version(
    file_id: str,
    meta: str = Form(...),
    blob: UploadFile = FormFile(...),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """FR-FILE-09: same file key, new IV, signed by the uploader."""
    f = _file(db, file_id)
    require(db, auth.user, Action.UPLOAD_VERSION, f)
    assert f is not None and f.owner_id is not None  # noqa: S101
    m = fs.parse_meta(VersionMeta, meta)
    _check_epoch(f, m.key_epoch)
    if db.get(FileVersion, m.version_id) is not None:
        raise Conflict("That id is already used.", code="duplicate_id")
    stored, content_hash, meta_hash = fs.store_verified_blob(
        db, settings, auth.actor, blob=blob, file_id=f.id, version_id=m.version_id,
        signer=auth.user, meta_ct=m.meta_ct, signature=m.signature,
        max_bytes=storage.max_ciphertext(settings.max_file_mb),
    )  # fmt: skip
    try:
        fs.check_quota(db, settings, f.owner_id, stored.size)  # counts against the owner
        n = db.scalar(select(func.max(FileVersion.version_no)).where(FileVersion.file_id == f.id))
        v = FileVersion(
            id=m.version_id, file_id=f.id, version_no=(n or 0) + 1, uploader_id=auth.user.id,
            signer_id=auth.user.id, content_iv=m.content_iv, meta_iv=m.meta_iv, meta_ct=m.meta_ct,
            blob_path=stored.rel_path, blob_size=stored.size, content_sha256=content_hash,
            meta_sha256=meta_hash, signature=m.signature,
        )  # fmt: skip
        db.add(v)
        f.current_version_id = v.id
        f.updated_at = utcnow()
        audit.append(
            db, settings, auth.actor, "version_uploaded", target_type="file", target_id=f.id,
            details={"version_no": v.version_no, "size": stored.size},
        )  # fmt: skip
        db.commit()
    except BaseException:
        db.rollback()
        storage.delete(settings, stored.rel_path)
        raise
    return fs.version_out(v)


@router.get("/{file_id}/versions/{version_id}/blob")
def download_blob(
    file_id: str,
    version_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> StreamingResponse:
    """Ciphertext only. The access check and the download counter share one transaction."""
    f = _file(db, file_id)
    try:
        grant = require(db, auth.user, Action.DOWNLOAD, f, settings=settings, actor=auth.actor)
    except NotFound:
        db.commit()  # keep a canary alert even when access is denied (FR-ADM-04)
        raise
    v = db.get(FileVersion, version_id) if len(version_id) <= 36 else None
    if v is None or f is None or v.file_id != f.id:
        db.commit()  # keep any canary alert
        raise NotFound()
    consume_download(grant)
    audit.append(
        db, settings, auth.actor, "file_downloaded", target_type="file", target_id=f.id,
        details={"version_no": v.version_no, "basis": grant.kind},
    )  # fmt: skip
    db.commit()
    return StreamingResponse(
        storage.iter_blob(settings, v.blob_path),
        media_type="application/octet-stream",
        headers={"Content-Length": str(v.blob_size)},
    )


@router.post("/{file_id}/integrity-failure")
def integrity_failure(
    file_id: str,
    body: IntegrityIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    """INV-06: the browser refused a file; record it and warn the owner."""
    f = _file(db, file_id)
    require(db, auth.user, Action.REPORT_INTEGRITY, f)
    assert f is not None  # noqa: S101
    audit.append(
        db, settings, auth.actor, "integrity_failure", target_type="file", target_id=f.id,
        details={"version_id": body.version_id, "reason": body.reason},
    )  # fmt: skip
    if f.owner_id:
        db.add(
            Alert(
                user_id=f.owner_id,
                severity="high",
                kind="integrity_failure",
                message="A download of one of your files failed its integrity check.",
                ref_id=f.id,
            )
        )
    db.commit()
    return {"ok": True}


@router.delete("/{file_id}")
def trash(
    file_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    f = _file(db, file_id)
    require(db, auth.user, Action.DELETE, f)
    assert f is not None  # noqa: S101
    f.deleted_at = utcnow()
    audit.append(db, settings, auth.actor, "file_trashed", target_type="file", target_id=f.id)
    db.commit()
    return {"ok": True}


@router.post("/{file_id}/restore")
def restore(
    file_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    f = _file(db, file_id)
    require(db, auth.user, Action.RESTORE, f)
    assert f is not None  # noqa: S101
    if f.deleted_at is None:
        raise NotFound()
    f.deleted_at = None
    audit.append(db, settings, auth.actor, "file_restored", target_type="file", target_id=f.id)
    db.commit()
    return {"ok": True}


@router.delete("/{file_id}/permanent")
def delete_permanent(
    file_id: str,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, bool]:
    """FR-FILE-10: destroys every wrapped key and the ciphertext."""
    f = _file(db, file_id)
    require(db, auth.user, Action.DELETE_PERMANENT, f)
    assert f is not None  # noqa: S101
    paths = fs.purge_file(db, settings, f)
    audit.append(db, settings, auth.actor, "file_deleted", target_type="file", target_id=file_id)
    db.commit()
    fs.remove_blobs(settings, paths)
    return {"ok": True}


@router.put("/{file_id}/classification")
def set_classification(
    file_id: str,
    body: ClassificationIn,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """FR-FILE-05 / FR-APR-01. Restricted needs 3 approvers holding Shamir shares."""
    f = _file(db, file_id)
    require(db, auth.user, Action.CLASSIFY, f)
    assert f is not None  # noqa: S101
    old = f.classification
    if body.classification == "restricted":
        restricted.check_approvers(db, f, body.approvers)
        restricted.require_rotation_done(db, f)
        assert body.approvers is not None  # noqa: S101
        restricted.set_approvers(db, f, body.approvers)
    else:
        if body.approvers:
            raise AppError("Approvers are only for Restricted files.", code="validation_error")
        if old == "restricted":
            db.execute(delete(RestrictedShare).where(RestrictedShare.file_id == f.id))
            restricted.close_open_requests(db, f)
    f.classification = body.classification
    f.updated_at = utcnow()
    audit.append(
        db, settings, auth.actor, "classification_changed", target_type="file", target_id=f.id,
        details={"from": old, "to": body.classification},
    )  # fmt: skip
    db.commit()
    return {"ok": True, "classification": f.classification}


@router.post("/{file_id}/rotate")
def rotate_key(
    file_id: str,
    meta: str = Form(...),
    blobs: list[UploadFile] = FormFile(...),
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    """SDS 5.9: every version re-encrypted under a new key, replaced atomically.

    Each blob part's filename is its version id. Old wrapped keys are deleted,
    links revoked and the key epoch bumped, so a revoked recipient's cached key
    no longer opens anything new.
    """
    f = _file(db, file_id)
    require(db, auth.user, Action.ROTATE, f)
    assert f is not None  # noqa: S101
    m = fs.parse_meta(RotateMeta, meta)
    if m.key_epoch != f.key_epoch:
        raise Conflict("The file changed meanwhile. Reload and try again.", code="stale_epoch")
    versions = {v.id: v for v in db.scalars(select(FileVersion).where(FileVersion.file_id == f.id))}
    by_id = {rv.version_id: rv for rv in m.versions}
    parts = {(b.filename or ""): b for b in blobs}
    if set(by_id) != set(versions) or set(parts) != set(versions):
        raise AppError("Send every version exactly once.", code="validation_error")
    old_keys = {k.user_id: k for k in db.scalars(select(FileKey).where(FileKey.file_id == f.id))}
    new_users = {k.user_id for k in m.wrapped_keys}
    if auth.user.id not in new_users or len(new_users) != len(m.wrapped_keys):
        raise AppError("Include your own wrapped key once.", code="validation_error")
    if not new_users <= set(old_keys):
        raise AppError("Rotation cannot add new recipients.", code="validation_error")
    if f.classification == "restricted":
        restricted.check_approvers(db, f, m.approver_shares)
        if new_users != {auth.user.id}:
            raise AppError(
                "Restricted files cannot have direct recipients.", code="validation_error"
            )
    elif m.approver_shares:
        raise AppError("Approver shares are only for Restricted files.", code="validation_error")

    stored: list[str] = []
    new_meta: dict[str, tuple[Any, str, str]] = {}
    try:
        for vid, rv in by_id.items():
            blob, content_hash, meta_hash = fs.store_verified_blob(
                db, settings, auth.actor, blob=parts[vid], file_id=f.id, version_id=vid,
                signer=auth.user, meta_ct=rv.meta_ct, signature=rv.signature,
                max_bytes=storage.max_ciphertext(settings.max_file_mb),
            )  # fmt: skip
            stored.append(blob.rel_path)
            new_meta[vid] = (blob, content_hash, meta_hash)
        old_paths = [v.blob_path for v in versions.values()]
        for vid, v in versions.items():
            rv = by_id[vid]
            blob, content_hash, meta_hash = new_meta[vid]
            v.content_iv, v.meta_iv, v.meta_ct = rv.content_iv, rv.meta_iv, rv.meta_ct
            v.blob_path, v.blob_size = blob.rel_path, blob.size
            v.content_sha256, v.meta_sha256 = content_hash, meta_hash
            v.signature, v.signer_id = rv.signature, auth.user.id
        f.key_epoch += 1
        for k in old_keys.values():
            db.delete(k)
        db.flush()
        for nk in m.wrapped_keys:
            old = old_keys[nk.user_id]
            db.add(
                FileKey(
                    file_id=f.id, user_id=nk.user_id, key_epoch=f.key_epoch,
                    wrapped_key=nk.wrapped_key, role=old.role, granted_by=old.granted_by,
                    allow_reshare=old.allow_reshare, expires_at=old.expires_at,
                    max_downloads=old.max_downloads, downloads=old.downloads,
                )
            )  # fmt: skip
        now = utcnow()
        for li in db.scalars(select(ShareLink).where(ShareLink.file_id == f.id)):
            li.revoked_at = li.revoked_at or now
        if f.classification == "restricted" and m.approver_shares:
            restricted.set_approvers(db, f, m.approver_shares)
            restricted.close_open_requests(db, f)
        f.updated_at = now
        audit.append(
            db, settings, auth.actor, "key_rotated", target_type="file", target_id=f.id,
            details={"epoch": f.key_epoch, "versions": len(versions), "kept": len(new_users) - 1},
        )  # fmt: skip
        db.commit()
    except BaseException:
        db.rollback()
        fs.remove_blobs(settings, stored)
        raise
    fs.remove_blobs(settings, old_paths)
    return {"ok": True, "key_epoch": f.key_epoch}

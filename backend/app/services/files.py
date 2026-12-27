"""File helpers shared by routers: serialisation, quota, upload checks, purge."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from fastapi import UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import AppError, TooLarge
from app.models import File, FileKey, FileVersion, ShareLink, User
from app.models.base import utcnow
from app.services import audit, signatures, storage
from app.services.audit import Actor
from app.services.encoding import b64u_decode, b64u_encode


def version_out(v: FileVersion) -> dict[str, Any]:
    return {
        "id": v.id,
        "version_no": v.version_no,
        "uploader_id": v.uploader_id,
        "signer_id": v.signer_id,
        "content_iv": v.content_iv,
        "meta_iv": v.meta_iv,
        "meta_ct": v.meta_ct,
        "content_sha256": v.content_sha256,
        "meta_sha256": v.meta_sha256,
        "signature": v.signature,
        "blob_size": v.blob_size,
        "created_at": v.created_at.isoformat(),
    }


def person(db: Session, user_id: str | None) -> dict[str, Any] | None:
    if user_id is None:
        return None
    u = db.get(User, user_id)
    if u is None:
        return {"id": user_id, "name": "Deleted user", "email": None}
    return {"id": u.id, "name": u.name, "email": u.email}


def file_row(db: Session, f: File, viewer: User, my_key: FileKey | None) -> dict[str, Any]:
    v = db.get(FileVersion, f.current_version_id) if f.current_version_id else None
    is_owner = f.owner_id == viewer.id
    shares = db.scalar(
        select(func.count())
        .select_from(FileKey)
        .where(FileKey.file_id == f.id, FileKey.role != "owner")
    )
    links = db.scalar(
        select(func.count())
        .select_from(ShareLink)
        .where(
            ShareLink.file_id == f.id,
            ShareLink.revoked_at.is_(None),
            ShareLink.expires_at > utcnow(),
        )
    )
    row: dict[str, Any] = {
        "id": f.id,
        "owner": person(db, f.owner_id),
        "folder_id": f.folder_id if is_owner else None,
        "classification": f.classification,
        "key_epoch": f.key_epoch,
        "is_canary": f.is_canary if is_owner else False,
        "created_at": f.created_at.isoformat(),
        "updated_at": f.updated_at.isoformat(),
        "deleted_at": f.deleted_at.isoformat() if f.deleted_at else None,
        "my_role": "owner" if is_owner else (my_key.role if my_key else None),
        "my_wrapped_key": my_key.wrapped_key if my_key else None,
        "share_count": shares or 0,
        "link_count": links or 0,
        "current_version": version_out(v) if v else None,
    }
    if my_key is not None and not is_owner:
        row["share"] = {
            "id": my_key.id,
            "expires_at": my_key.expires_at.isoformat() if my_key.expires_at else None,
            "max_downloads": my_key.max_downloads,
            "downloads": my_key.downloads,
            "allow_reshare": my_key.allow_reshare,
            "granted_by": person(db, my_key.granted_by),
        }
    return row


def used_bytes(db: Session, owner_id: str) -> int:
    total = db.scalar(
        select(func.coalesce(func.sum(FileVersion.blob_size), 0))
        .join(File, File.id == FileVersion.file_id)
        .where(File.owner_id == owner_id)
    )
    return int(total or 0)


def parse_meta[T](model: type[T], raw: str) -> T:
    if len(raw) > 64 * 1024:
        raise AppError("Upload metadata too large.", code="validation_error")
    try:
        json.loads(raw)
        return model.model_validate_json(raw)  # type: ignore[attr-defined, no-any-return]
    except ValueError as exc:
        raise AppError("Invalid upload metadata.", code="validation_error") from exc


def store_verified_blob(
    db: Session,
    settings: Settings,
    actor: Actor,
    *,
    blob: UploadFile,
    file_id: str,
    version_id: str,
    signer: User | None,
    meta_ct: str,
    signature: str | None,
    max_bytes: int,
) -> tuple[storage.StoredBlob, str, str]:
    """Stream the ciphertext to disk, hash it, and verify the uploader's signature.

    Returns (blob, content_sha256_b64u, meta_sha256_b64u). On a bad signature
    the blob is deleted, the attempt audited, and 400 bad_signature raised.
    """
    stored = storage.write_stream(settings, blob.file, max_bytes)
    meta_digest = hashlib.sha256(b64u_decode(meta_ct)).digest()
    meta_hash = b64u_encode(meta_digest)
    content_hash = b64u_encode(stored.sha256)
    if signer is not None:
        msg = signatures.manifest(file_id, version_id, signer.id, stored.sha256, meta_digest)
        if signature is None or not signatures.verify(signer.public_sign_key, msg, signature):
            storage.delete(settings, stored.rel_path)
            audit.append(
                db, settings, actor, "bad_signature", target_type="file", target_id=file_id,
                details={"version_id": version_id},
            )  # fmt: skip
            db.commit()
            raise AppError(
                "The upload signature did not verify. The file was not saved.", code="bad_signature"
            )
    return stored, content_hash, meta_hash


def check_quota(db: Session, settings: Settings, owner_id: str, extra: int) -> None:
    if used_bytes(db, owner_id) + extra > settings.quota_mb * 1024 * 1024:
        raise TooLarge("Your storage quota is full. Delete files from Trash to free space.")


def purge_file(db: Session, settings: Settings, f: File) -> list[str]:
    """Delete a file (versions, wrapped keys and links cascade). Returns blob paths."""
    paths = list(db.scalars(select(FileVersion.blob_path).where(FileVersion.file_id == f.id)))
    db.delete(f)
    return paths


def remove_blobs(settings: Settings, paths: list[str]) -> None:
    for p in paths:
        storage.delete(settings, p)

"""Encrypted folders (SDS 9.4, FR-FILE-06). Names are AES-GCM under the vault key."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import Auth, current_auth
from app.errors import AppError, Conflict, NotFound
from app.models import File, Folder
from app.schemas.files import FolderIn, FolderPatch

router = APIRouter(prefix="/folders", tags=["folders"])


def _out(f: Folder) -> dict[str, Any]:
    return {
        "id": f.id,
        "parent_id": f.parent_id,
        "name_ct": f.name_ct,
        "created_at": f.created_at.isoformat(),
    }


def own_folder(db: Session, auth: Auth, folder_id: str | None) -> Folder | None:
    if folder_id is None:
        return None
    f = db.get(Folder, folder_id)
    if f is None or f.owner_id != auth.user.id:
        raise NotFound()
    return f


@router.get("")
def list_folders(auth: Auth = Depends(current_auth), db: Session = Depends(get_db)) -> list[Any]:
    rows = db.scalars(select(Folder).where(Folder.owner_id == auth.user.id)).all()
    return [_out(f) for f in rows]


@router.post("")
def create_folder(
    body: FolderIn, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, Any]:
    own_folder(db, auth, body.parent_id)
    if db.get(Folder, body.id) is not None:
        raise Conflict("Folder id already used.", code="duplicate_id")
    f = Folder(
        id=body.id,
        owner_id=auth.user.id,
        parent_id=body.parent_id,
        name_ct=body.name_ct.model_dump(),
    )
    db.add(f)
    db.commit()
    return _out(f)


@router.patch("/{folder_id}")
def update_folder(
    folder_id: str,
    body: FolderPatch,
    auth: Auth = Depends(current_auth),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    f = own_folder(db, auth, folder_id)
    assert f is not None  # noqa: S101 - own_folder raises for None ids
    if body.name_ct is not None:
        f.name_ct = body.name_ct.model_dump()
    if body.move_to_root:
        f.parent_id = None
    elif body.parent_id is not None:
        parent = own_folder(db, auth, body.parent_id)
        # Refuse cycles: the new parent may not be this folder or below it.
        node = parent
        while node is not None:
            if node.id == f.id:
                raise AppError("A folder cannot be moved inside itself.", code="folder_cycle")
            node = db.get(Folder, node.parent_id) if node.parent_id else None
        f.parent_id = body.parent_id
    db.commit()
    return _out(f)


@router.delete("/{folder_id}")
def delete_folder(
    folder_id: str, auth: Auth = Depends(current_auth), db: Session = Depends(get_db)
) -> dict[str, bool]:
    f = own_folder(db, auth, folder_id)
    assert f is not None  # noqa: S101
    has_child = db.scalar(select(Folder.id).where(Folder.parent_id == f.id).limit(1))
    has_file = db.scalar(
        select(File.id).where(File.folder_id == f.id, File.deleted_at.is_(None)).limit(1)
    )
    if has_child or has_file:
        raise Conflict("Only empty folders can be deleted.", code="folder_not_empty")
    db.delete(f)
    db.commit()
    return {"ok": True}

"""Crypto-shredding account deletion (SDS 8, FR-PRV-02, AC-09).

Deleting the wrapped keys and the encrypted private keys makes every copy of
the user's ciphertext undecryptable at once, including copies in backups.
"""

from __future__ import annotations

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import (
    AccessRequest,
    Alert,
    ApprovalVote,
    BackupCode,
    Challenge,
    File,
    FileKey,
    Folder,
    KnownDevice,
    RestrictedShare,
    SessionRow,
    ShareLink,
    User,
)
from app.services import audit
from app.services.audit import Actor
from app.services.files import purge_file


def shred_user(db: Session, settings: Settings, user: User, actor: Actor) -> list[str]:
    """Delete everything that could decrypt the user's data. Caller commits, then removes blobs."""
    uid = user.id
    paths: list[str] = []
    for f in db.scalars(select(File).where(File.owner_id == uid)).all():
        paths += purge_file(db, settings, f)
    db.flush()
    for model, col in (
        (FileKey, FileKey.user_id),
        (RestrictedShare, RestrictedShare.approver_id),
        (ApprovalVote, ApprovalVote.approver_id),
        (AccessRequest, AccessRequest.requester_id),
        (ShareLink, ShareLink.created_by),
        (SessionRow, SessionRow.user_id),
        (BackupCode, BackupCode.user_id),
        (Challenge, Challenge.user_id),
        (KnownDevice, KnownDevice.user_id),
        (Alert, Alert.user_id),
        (Folder, Folder.owner_id),
    ):
        db.execute(delete(model).where(col == uid))
    # Overwrite the key material before deleting the row; with PRAGMA
    # secure_delete (app/db.py) the freed pages are zeroed as well.
    empty = {"iv": "", "ct": ""}
    user.priv_enc_by_kek = user.priv_sign_by_kek = user.vault_key_by_kek = empty
    user.priv_enc_by_recovery = user.priv_sign_by_recovery = user.vault_key_by_recovery = empty
    user.totp_secret_enc = user.auth_hash = user.recovery_auth_hash = ""
    db.flush()
    db.delete(user)
    audit.append(db, settings, actor, "account_deleted", target_type="user", target_id=uid)
    return paths

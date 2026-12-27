from __future__ import annotations

import pytest
from sqlalchemy import or_, select

from app.models import (
    AuditEntry,
    BackupCode,
    File,
    FileKey,
    KnownDevice,
    SessionRow,
    ShareLink,
    User,
)
from tests.helpers import Clock, auth_key_b64, make_user, register, share_with, upload


@pytest.mark.covers("FR-PRV-01")
def test_export(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    upload(s)
    data = s.client.get("/api/account/export").json()
    assert data["format"] == "amanah-export/v1" and data["profile"]["email"] == "alice@amanah.test"
    assert len(data["files"]) == 1 and data["activity"]
    assert "auth_hash" not in str(data) and "totp" not in str(data["profile"])


@pytest.mark.covers("FR-PRV-02", "T-PRV", "AC-09", "UC-13")
def test_crypto_shred(app, settings, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    alice = register(new_client(), make_user("alice"), clock)
    bob = register(new_client(), make_user("bob"), clock)
    row, ef = upload(alice)
    share_with(alice, row["id"], ef, bob)
    bob_row, bob_ef = upload(bob)
    share_with(bob, bob_row["id"], bob_ef, alice)  # a key addressed to alice
    bad = alice.client.request(
        "DELETE", "/api/account", json={"auth_key": "A" * 43, "code": alice.code()}
    )
    assert bad.status_code == 401
    r = alice.client.request(
        "DELETE", "/api/account", json={"auth_key": auth_key_b64(alice.user), "code": alice.code()}
    )
    assert r.status_code == 200
    uid = alice.user.id
    with app.state.sessionmaker() as db:
        assert db.get(User, uid) is None
        assert (
            db.scalars(
                select(FileKey).where(or_(FileKey.user_id == uid, FileKey.file_id == row["id"]))
            ).all()
            == []
        )
        assert db.get(File, row["id"]) is None
        for model, col in ((SessionRow, SessionRow.user_id), (BackupCode, BackupCode.user_id),
                           (KnownDevice, KnownDevice.user_id), (ShareLink, ShareLink.created_by)):  # fmt: skip
            assert db.scalars(select(model).where(col == uid)).all() == []
        # Only the audit log still mentions the id, and without personal data.
        last = db.scalar(select(AuditEntry).where(AuditEntry.event == "account_deleted"))
        assert last.target_id == uid and "alice" not in str(last.details)
        assert db.get(File, bob_row["id"]) is not None  # others' files untouched
    assert bob.client.get("/api/files").json()[0]["id"] == bob_row["id"]
    assert alice.client.get("/api/auth/me").status_code == 401

"""Regression tests for issues found in the backend security review."""

from __future__ import annotations

import json
import threading
import time
import uuid

import pytest
from sqlalchemy import select

from app import democrypto as dc
from app.models import Alert, AuditEntry, User
from app.services import audit
from app.services.audit import SYSTEM
from tests.helpers import Clock, auth_key_b64, make_user, register, share_with, upload


@pytest.mark.covers("FR-AUTH-06")
def test_locked_account_gets_no_more_code_guesses(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    for _ in range(5):
        assert (
            s.client.post("/api/account/backup-codes", json={"code": "000000"}).status_code == 401
        )
    with app.state.sessionmaker() as db:
        assert db.get(User, s.user.id).locked_until is not None
    # Even the right code is refused while locked.
    assert s.client.post("/api/account/backup-codes", json={"code": s.code()}).status_code == 401
    r = s.client.post(
        "/api/account/totp/reset/start", json={"auth_key": auth_key_b64(s.user), "code": s.code()}
    )
    assert r.status_code == 401


@pytest.mark.covers("FR-ADM-04")
def test_canary_probe_by_outsider_is_recorded(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    admin = register(new_client(), make_user("admin"), clock)
    mallory = register(new_client(), make_user("mallory"), clock)
    with app.state.sessionmaker() as db:
        db.get(User, admin.user.id).role = "admin"
        db.commit()
    ef = dc.encrypt_file(b"decoy", "x", "t", str(uuid.uuid4()), str(uuid.uuid4()))
    meta = dc.upload_meta(admin.user, ef)
    admin.client.post(
        "/api/admin/canaries", data={"meta": json.dumps(meta)}, files={"blob": ("b", ef.content_ct)}
    )
    assert mallory.client.get(f"/api/files/{ef.file_id}").status_code == 404
    assert (
        mallory.client.get(f"/api/files/{ef.file_id}/versions/{ef.version_id}/blob").status_code
        == 404
    )
    alerts = admin.client.get("/api/admin/alerts").json()
    assert len([a for a in alerts if a["kind"] == "canary"]) == 2


@pytest.mark.covers("INV-06")
def test_integrity_report_after_last_download(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    alice = register(new_client(), make_user("alice"), clock)
    bob = register(new_client(), make_user("bob"), clock)
    carol = register(new_client(), make_user("carol"), clock)
    row, ef = upload(alice)
    share_with(alice, row["id"], ef, bob, max_downloads=1)
    v = row["current_version"]
    assert bob.client.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").status_code == 200
    body = {"version_id": v["id"], "reason": "signature_invalid"}
    assert (
        bob.client.post(f"/api/files/{row['id']}/integrity-failure", json=body).status_code == 200
    )
    assert (
        carol.client.post(f"/api/files/{row['id']}/integrity-failure", json=body).status_code == 404
    )
    assert any(
        a["kind"] == "integrity_failure" for a in alice.client.get("/api/account/alerts").json()
    )


@pytest.mark.covers("INV-09", "D-19")
def test_no_lock_inversion_between_sqlite_and_audit(app, settings) -> None:  # type: ignore[no-untyped-def]
    factory = app.state.sessionmaker
    started, out = threading.Event(), {}

    def flush_then_audit() -> None:
        with factory() as db:
            db.add(Alert(user_id=None, severity="info", kind="x", message="b"))
            db.flush()
            started.set()
            time.sleep(0.3)
            audit.append(db, settings, SYSTEM, "lab_action", details={"r": "b"})
            db.commit()
            out["b"] = "ok"

    def audit_only() -> None:
        started.wait()
        with factory() as db:
            audit.append(db, settings, SYSTEM, "lab_action", details={"r": "a"})
            db.commit()
            out["a"] = "ok"

    ts = [threading.Thread(target=f) for f in (flush_then_audit, audit_only)]
    for t in ts:
        t.start()
    for t in ts:
        t.join(30)
    assert out == {"a": "ok", "b": "ok"}
    with factory() as db:
        assert audit.verify(db, settings).ok


@pytest.mark.covers("FR-PRV-02", "AC-09")
def test_shredded_keys_leave_no_residue_in_db_file(app, settings, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    alice = register(new_client(), make_user("alice"), clock)
    row, _ = upload(alice)
    ct = alice.client.get("/api/auth/me").json()["vault"]["priv_enc_by_kek"]["ct"]
    r = alice.client.request(
        "DELETE", "/api/account", json={"auth_key": auth_key_b64(alice.user), "code": alice.code()}
    )
    assert r.status_code == 200
    app.state.engine.dispose()
    raw = b"".join(
        p.read_bytes()
        for p in (settings.db_path, settings.db_path.with_name("amanah.db-wal"))
        if p.exists()
    )
    assert ct[:40].encode() not in raw and row["my_wrapped_key"][:40].encode() not in raw
    with app.state.sessionmaker() as db:
        assert (
            db.scalar(select(AuditEntry).where(AuditEntry.event == "account_deleted")) is not None
        )


@pytest.mark.covers("FR-SHR-07", "FR-FILE-09")
def test_stale_epoch_version_refused(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    alice = register(new_client(), make_user("alice"), clock)
    row, ef = upload(alice)
    with app.state.sessionmaker() as db:
        from app.models import File

        db.get(File, row["id"]).key_epoch = 2  # as after a rotation
        db.commit()
    ef2 = dc.encrypt_file(b"v2", "n", "t", row["id"], str(uuid.uuid4()), file_key=ef.file_key)
    m = dc.upload_meta(alice.user, ef2)
    vmeta = {
        "key_epoch": 1,
        **{k: m[k] for k in ("version_id", "content_iv", "meta_iv", "meta_ct", "signature")},
    }
    r = alice.client.post(
        f"/api/files/{row['id']}/versions",
        data={"meta": json.dumps(vmeta)},
        files={"blob": ("b", ef2.content_ct)},
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "stale_epoch"

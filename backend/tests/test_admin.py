from __future__ import annotations

import pytest
from sqlalchemy import select

from app.models import User
from tests.helpers import Clock, make_user, register, upload


@pytest.fixture
def pair(app, new_client, clock: Clock):  # type: ignore[no-untyped-def]
    admin = register(new_client(), make_user("admin"), clock)
    alice = register(new_client(), make_user("alice"), clock)
    with app.state.sessionmaker() as db:
        db.get(User, admin.user.id).role = "admin"
        db.commit()
    return admin, alice


@pytest.mark.covers("FR-ADM-01", "FR-ADM-03", "FR-AUD-04")
def test_admin_dashboard_and_audit(pair) -> None:  # type: ignore[no-untyped-def]
    admin, alice = pair
    upload(alice)
    st = admin.client.get("/api/admin/stats").json()
    assert st["users"] == 2 and st["files"] == 1 and len(st["signins_7d"]) == 7
    log = admin.client.get("/api/admin/audit?event=file_uploaded").json()
    assert log["total"] == 1 and log["entries"][0]["event"] == "file_uploaded"
    v = admin.client.post("/api/admin/audit/verify").json()
    assert v["ok"] and v["checked"] > 0


@pytest.mark.covers("FR-ADM-02", "INV-05")
def test_non_admin_gets_404(pair) -> None:  # type: ignore[no-untyped-def]
    _, alice = pair
    for path in ("/api/admin/stats", "/api/admin/users", "/api/admin/audit", "/api/admin/alerts"):
        assert alice.client.get(path).status_code == 404
    assert alice.client.post("/api/admin/audit/verify").status_code == 404


@pytest.mark.covers("FR-ADM-02")
def test_user_management(app, pair, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    admin, alice = pair
    users = admin.client.get("/api/admin/users").json()
    assert {u["email"] for u in users} == {"admin@amanah.test", "alice@amanah.test"}
    assert all("auth_hash" not in u for u in users)
    aid = alice.user.id
    assert admin.client.patch(f"/api/admin/users/{aid}", json={"locked": True}).status_code == 200
    assert alice.client.get("/api/auth/me").status_code == 401  # signed out by the lock
    assert admin.client.patch(f"/api/admin/users/{aid}", json={"locked": False}).status_code == 200
    assert (
        admin.client.patch(f"/api/admin/users/{admin.user.id}", json={"role": "user"}).status_code
        == 400
    )
    assert (
        admin.client.patch(f"/api/admin/users/{aid}", json={"role": "admin"}).json()["role"]
        == "admin"
    )
    assert admin.client.delete(f"/api/admin/users/{admin.user.id}").status_code == 400


@pytest.mark.covers("FR-ADM-05", "INV-10")
def test_admin_sees_metadata_only(pair) -> None:  # type: ignore[no-untyped-def]
    admin, alice = pair
    row, _ = upload(alice)
    files = admin.client.get(f"/api/admin/users/{alice.user.id}/files").json()
    assert files[0]["name"] == "Encrypted"
    text = str(files)
    assert row["current_version"]["meta_ct"] not in text and row["my_wrapped_key"] not in text


@pytest.mark.covers("FR-ADM-02", "FR-PRV-02")
def test_admin_delete_user_shreds(app, settings, pair) -> None:  # type: ignore[no-untyped-def]
    admin, alice = pair
    upload(alice)
    assert admin.client.delete(f"/api/admin/users/{alice.user.id}").status_code == 200
    with app.state.sessionmaker() as db:
        assert db.scalar(select(User).where(User.id == alice.user.id)) is None
    assert not any(settings.blob_dir.rglob("*.bin"))


@pytest.mark.covers("FR-ADM-04")
def test_canary_alerts_on_access(app, pair, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    import json
    import uuid

    from app import democrypto as dc
    from tests.helpers import share_with

    admin, alice = pair
    ef = dc.encrypt_file(b"decoy", "passwords.xlsx", "x", str(uuid.uuid4()), str(uuid.uuid4()))
    meta = dc.upload_meta(admin.user, ef)
    r = admin.client.post(
        "/api/admin/canaries", data={"meta": json.dumps(meta)}, files={"blob": ("b", ef.content_ct)}
    )
    assert r.status_code == 200
    # Admin's own access does not trip it; a share recipient's does.
    assert share_with(admin, ef.file_id, ef, alice).status_code == 200
    assert admin.client.get("/api/admin/alerts").json() == []
    assert alice.client.get(f"/api/files/{ef.file_id}").status_code == 200
    alerts = admin.client.get("/api/admin/alerts").json()
    assert alerts and alerts[0]["kind"] == "canary" and alerts[0]["severity"] == "high"

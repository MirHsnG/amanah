"""Attack Lab endpoints and the demo seed (SDS 10, FR-LAB-01, T-FMT)."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import democrypto as dc
from app.models import User
from app.services import audit, demo, signatures
from app.services.encoding import b64u_decode
from tests.conftest import make_settings
from tests.helpers import Clock, make_user, register


@pytest.fixture
def demo_app(tmp_path):  # type: ignore[no-untyped-def]
    from app.main import create_app

    settings = make_settings(tmp_path, demo_mode=True)
    app = create_app(settings, run_jobs=False)
    with app.state.sessionmaker() as db:
        demo.seed(db, settings)
    return app, settings


@pytest.mark.covers("FR-LAB-01", "INV-15", "T-FMT", "AC-10")
def test_seed_and_lab(demo_app, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    app, settings = demo_app
    with app.state.sessionmaker() as db:
        emails = {u.email for u in db.scalars(select(User))}
        assert emails and all(e.endswith("@amanah.test") for e in emails)
        assert all(u.status == "active" for u in db.scalars(select(User)))
        assert audit.verify(db, settings).ok
    creds = demo.creds_path(settings).read_text()
    assert "alice@amanah.test" in creds
    state = demo.load_state(settings)
    with TestClient(app) as c:
        admin = register(c, make_user("labadmin"), clock)
        with app.state.sessionmaker() as db:
            db.get(User, admin.user.id).role = "admin"
            db.commit()
        # T-FMT: the seeded lab file satisfies the server's own manifest check.
        with app.state.sessionmaker() as db:
            from app.models import FileVersion

            v = db.get(FileVersion, state["lab_version_id"])
            alice = db.get(User, state["users"]["alice"])
            blob = (settings.blob_dir / v.blob_path).read_bytes()
            msg = dc.manifest(v.file_id, v.id, alice.id, blob, b64u_decode(v.meta_ct))
            assert signatures.verify(alice.public_sign_key, msg, v.signature)
            assert len(b64u_decode(db.get(User, alice.id).public_enc_key)) > 300
        assert c.get("/api/admin/lab/state").json()["blob_tampered"] is False
        t = c.post("/api/admin/lab/tamper-blob").json()
        with app.state.sessionmaker() as db:
            v = db.get(FileVersion, state["lab_version_id"])
            assert (settings.blob_dir / v.blob_path).read_bytes() != blob
        c.post("/api/admin/lab/forge-signature")
        with app.state.sessionmaker() as db:
            v = db.get(FileVersion, state["lab_version_id"])
            msg = dc.manifest(v.file_id, v.id, alice.id, blob, b64u_decode(v.meta_ct))
            assert not signatures.verify(alice.public_sign_key, msg, v.signature)
        seq = c.post("/api/admin/lab/tamper-audit").json()["seq"]
        assert c.post("/api/admin/audit/verify").json()["first_bad_seq"] == seq
        rows = c.get("/api/admin/lab/raw-rows?table=file_versions").json()
        assert rows["rows"] and "Lab-Target" not in json.dumps(rows)
        assert c.post("/api/admin/lab/restore").status_code == 200
        assert c.post("/api/admin/audit/verify").json()["ok"] is True
        st = c.get("/api/admin/lab/state").json()
        assert not st["blob_tampered"] and not st["signature_forged"] and t["offset"] >= 0


@pytest.mark.covers("FR-LAB-01", "INV-10")
def test_lab_hidden_without_demo_mode(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("admin"), clock)
    with app.state.sessionmaker() as db:
        db.get(User, s.user.id).role = "admin"
        db.commit()
    assert s.client.post("/api/admin/lab/tamper-blob").status_code == 404
    assert s.client.get("/api/admin/lab/raw-rows?table=users").status_code == 404

from __future__ import annotations

import json
import uuid

import pytest
from sqlalchemy import select

from app import democrypto as dc
from app.models import AuditEntry, FileVersion
from app.services import signatures
from app.services.encoding import b64u_decode, b64u_encode
from tests.helpers import Clock, make_user, register, upload


def _db(app):  # type: ignore[no-untyped-def]
    return app.state.sessionmaker()


@pytest.fixture
def alice(new_client, clock: Clock):  # type: ignore[no-untyped-def]
    return register(new_client(), make_user("alice"), clock)


@pytest.mark.covers("FR-FILE-01", "FR-FILE-02", "INV-01", "INV-02", "AC-01")
def test_upload_stores_only_ciphertext(app, settings, alice) -> None:  # type: ignore[no-untyped-def]
    secret_text = b"TOP SECRET quarterly numbers"
    row, ef = upload(alice, secret_text, "salaries-2026.xlsx")
    assert row["my_role"] == "owner" and row["current_version"]["version_no"] == 1
    with _db(app) as db:
        v = db.scalar(select(FileVersion))
        blob = (settings.blob_dir / v.blob_path).read_bytes()
    assert secret_text not in blob and blob == ef.content_ct
    # Nothing readable in the whole database file either.
    raw_db = settings.db_path.read_bytes() + (settings.data_dir / "amanah.db-wal").read_bytes()
    assert b"salaries-2026" not in raw_db and secret_text not in raw_db
    # Blob names are random, not derived from ids.
    assert row["id"] not in v.blob_path


@pytest.mark.covers("FR-FILE-02", "INV-06")
def test_upload_with_bad_signature_rejected(app, settings, alice) -> None:  # type: ignore[no-untyped-def]
    ef = dc.encrypt_file(b"data", "a.txt", "text/plain", str(uuid.uuid4()), str(uuid.uuid4()))
    meta = dc.upload_meta(alice.user, ef)
    tampered = bytearray(ef.content_ct)
    tampered[0] ^= 1  # ciphertext changed after signing
    r = alice.client.post(
        "/api/files", data={"meta": json.dumps(meta)}, files={"blob": ("b", bytes(tampered))}
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "bad_signature"
    # Signature by someone else's key, or claiming another signer, also fails.
    other = make_user("mallory")
    meta2 = dict(meta)
    meta2["signature"] = b64u_encode(
        dc.sign_raw(
            other.sign,
            dc.manifest(ef.file_id, ef.version_id, alice.user.id, ef.content_ct, ef.meta_ct),
        )
    )
    r = alice.client.post(
        "/api/files", data={"meta": json.dumps(meta2)}, files={"blob": ("b", ef.content_ct)}
    )
    assert r.status_code == 400
    with _db(app) as db:
        assert db.scalar(select(FileVersion)) is None
        assert "bad_signature" in {e.event for e in db.scalars(select(AuditEntry))}
    assert not any(settings.blob_dir.rglob("*.bin"))


@pytest.mark.covers("FR-FILE-01")
def test_upload_validation(alice) -> None:  # type: ignore[no-untyped-def]
    ef = dc.encrypt_file(b"x", "a.txt", "text/plain", str(uuid.uuid4()), str(uuid.uuid4()))
    meta = dc.upload_meta(alice.user, ef)
    for bad in (
        {**meta, "wrapped_key": b64u_encode(b"short")},
        {**meta, "file_id": "not-a-uuid"},
        {**meta, "classification": "restricted"},
        {**meta, "owner_id": "x"},
    ):
        r = alice.client.post(
            "/api/files", data={"meta": json.dumps(bad)}, files={"blob": ("b", ef.content_ct)}
        )
        assert r.status_code == 400, bad
    upload(alice)
    row, _ = upload(alice)
    dup = dc.upload_meta(alice.user, dc.encrypt_file(b"y", "b", "t", row["id"], str(uuid.uuid4())))
    r = alice.client.post(
        "/api/files", data={"meta": json.dumps(dup)}, files={"blob": ("b", b"zz")}
    )
    assert r.status_code in (400, 409)


@pytest.mark.covers("FR-FILE-01")
def test_size_cap_and_quota(tmp_path, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    from fastapi.testclient import TestClient

    from app.main import create_app
    from tests.conftest import make_settings

    app = create_app(make_settings(tmp_path, max_file_mb=1, quota_mb=1), run_jobs=False)
    with TestClient(app) as c:
        s = register(c, make_user("alice"), clock)
        ef = dc.encrypt_file(
            b"\0" * (1024 * 1024 + 10), "big", "t", str(uuid.uuid4()), str(uuid.uuid4())
        )
        meta = dc.upload_meta(s.user, ef)
        r = c.post(
            "/api/files", data={"meta": json.dumps(meta)}, files={"blob": ("b", ef.content_ct)}
        )
        assert r.status_code == 413
        upload(s, b"\0" * 700_000)
        ef = dc.encrypt_file(b"\0" * 700_000, "x", "t", str(uuid.uuid4()), str(uuid.uuid4()))
        meta = dc.upload_meta(s.user, ef)
        r = c.post(
            "/api/files", data={"meta": json.dumps(meta)}, files={"blob": ("b", ef.content_ct)}
        )
        assert r.status_code == 413 and "quota" in r.json()["error"]["message"]


@pytest.mark.covers("FR-FILE-07", "UC-05")
def test_owner_download_roundtrip(alice) -> None:  # type: ignore[no-untyped-def]
    row, _ = upload(alice, b"round trip", "a.txt")
    v = row["current_version"]
    blob = alice.client.get(f"/api/files/{row['id']}/versions/{v['id']}/blob")
    assert blob.status_code == 200 and blob.headers["cache-control"] == "no-store"
    key = dc.unwrap(alice.user.enc, b64u_decode(row["my_wrapped_key"]))
    pt = dc.gcm_decrypt(
        key, b64u_decode(v["content_iv"]), blob.content, f"amanah/v1/file/{row['id']}/{v['id']}"
    )
    assert pt == b"round trip"
    meta = json.loads(
        dc.gcm_decrypt(
            key,
            b64u_decode(v["meta_iv"]),
            b64u_decode(v["meta_ct"]),
            f"amanah/v1/meta/{row['id']}/{v['id']}",
        )
    )
    assert meta["name"] == "a.txt"
    # Browser-side signature check (SDS 5.6) passes on untouched data.
    msg = dc.manifest(row["id"], v["id"], alice.user.id, blob.content, b64u_decode(v["meta_ct"]))
    assert signatures.verify(b64u_encode(alice.user.spki_sign), msg, v["signature"])


@pytest.mark.covers("FR-FILE-06")
def test_folders_and_move(alice) -> None:  # type: ignore[no-untyped-def]
    c = alice.client
    fid = str(uuid.uuid4())
    name_ct = dc.blob(alice.user.vault_key, b"Projects", f"amanah/v1/folder/{fid}")
    assert c.post("/api/folders", json={"id": fid, "name_ct": name_ct}).status_code == 200
    sub = str(uuid.uuid4())
    c.post("/api/folders", json={"id": sub, "parent_id": fid, "name_ct": name_ct})
    assert c.patch(f"/api/folders/{fid}", json={"parent_id": sub}).status_code == 400  # cycle
    row, _ = upload(alice, folder_id=fid)
    assert [r["id"] for r in c.get(f"/api/files?folder_id={fid}").json()] == [row["id"]]
    assert c.delete(f"/api/folders/{fid}").status_code == 409  # not empty
    assert c.patch(f"/api/files/{row['id']}", json={"folder_id": None}).status_code == 200
    assert c.get(f"/api/files?folder_id={fid}").json() == []
    assert b"Projects" not in json.dumps(c.get("/api/folders").json()).encode()


@pytest.mark.covers("FR-FILE-06")
def test_rename_resigned(alice) -> None:  # type: ignore[no-untyped-def]
    row, ef = upload(alice, b"data", "old.txt")
    v = row["current_version"]
    meta = json.dumps({"name": "new.txt", "type": "text/plain", "size": 4}).encode()
    miv, mct = dc.gcm_encrypt(ef.file_key, meta, f"amanah/v1/meta/{row['id']}/{v['id']}")
    sig = dc.sign_raw(
        alice.user.sign, dc.manifest(row["id"], v["id"], alice.user.id, ef.content_ct, mct)
    )
    body = {
        "key_epoch": 1,
        "meta_iv": b64u_encode(miv),
        "meta_ct": b64u_encode(mct),
        "signature": b64u_encode(sig),
    }
    assert (
        alice.client.put(
            f"/api/files/{row['id']}/meta", json={**body, "signature": b64u_encode(b"\0" * 64)}
        ).status_code
        == 400
    )
    assert alice.client.put(f"/api/files/{row['id']}/meta", json=body).status_code == 200


@pytest.mark.covers("FR-FILE-10")
def test_trash_restore_permanent(app, settings, alice) -> None:  # type: ignore[no-untyped-def]
    row, _ = upload(alice)
    c = alice.client
    v = row["current_version"]
    assert c.delete(f"/api/files/{row['id']}").status_code == 200
    assert [r["id"] for r in c.get("/api/files?scope=trash").json()] == [row["id"]]
    assert c.get("/api/files").json() == []
    assert c.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").status_code == 404
    assert c.post(f"/api/files/{row['id']}/restore").status_code == 200
    assert len(c.get("/api/files").json()) == 1
    assert c.delete(f"/api/files/{row['id']}/permanent").status_code == 200
    assert c.get(f"/api/files/{row['id']}").status_code == 404
    assert not any(settings.blob_dir.rglob("*.bin"))


@pytest.mark.covers("FR-FILE-09", "FR-FILE-11")
def test_versions_and_details(alice) -> None:  # type: ignore[no-untyped-def]
    row, ef = upload(alice, b"v1", "doc.txt")
    vid = str(uuid.uuid4())
    ef2 = dc.encrypt_file(
        b"v2 content", "doc.txt", "text/plain", row["id"], vid, file_key=ef.file_key
    )
    meta = dc.upload_meta(alice.user, ef2)
    vmeta = {
        "key_epoch": 1,
        **{k: meta[k] for k in ("version_id", "content_iv", "meta_iv", "meta_ct", "signature")},
    }
    r = alice.client.post(
        f"/api/files/{row['id']}/versions",
        data={"meta": json.dumps(vmeta)},
        files={"blob": ("b", ef2.content_ct)},
    )
    assert r.status_code == 200 and r.json()["version_no"] == 2
    d = alice.client.get(f"/api/files/{row['id']}").json()
    assert [v["version_no"] for v in d["versions"]] == [2, 1]
    assert d["current_version"]["id"] == vid and d["shares"] == [] and d["links"] == []

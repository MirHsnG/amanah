from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app import democrypto as dc
from app.models import ShareLink
from app.services.encoding import b64u_decode, b64u_encode
from tests.helpers import Clock, csrf_client, make_user, register, share_with, upload


@pytest.fixture
def trio(new_client, clock: Clock):  # type: ignore[no-untyped-def]
    return tuple(register(new_client(), make_user(n), clock) for n in ("alice", "bob", "carol"))


def _iso(**delta: float) -> str:
    return (datetime.now(UTC) + timedelta(**delta)).isoformat()


def _blob(s, row):  # type: ignore[no-untyped-def]
    v = row["current_version"]
    return s.client.get(f"/api/files/{row['id']}/versions/{v['id']}/blob")


@pytest.mark.covers("FR-SHR-01", "FR-SHR-02", "FR-SHR-08", "AC-02")
def test_share_and_recipient_decrypts(trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, _ = trio
    row, ef = upload(alice, b"for bob", "note.txt")
    assert _blob(bob, row).status_code == 404  # not shared yet
    r = share_with(alice, row["id"], ef, bob)
    assert r.status_code == 200 and r.json()["role"] == "viewer"
    shared = bob.client.get("/api/files?scope=shared").json()
    assert [f["id"] for f in shared] == [row["id"]] and shared[0]["my_role"] == "viewer"
    key = dc.unwrap(bob.user.enc, b64u_decode(shared[0]["my_wrapped_key"]))
    blob = _blob(bob, row)
    v = row["current_version"]
    assert (
        dc.gcm_decrypt(
            key, b64u_decode(v["content_iv"]), blob.content, f"amanah/v1/file/{row['id']}/{v['id']}"
        )
        == b"for bob"
    )
    # Owner-only details are hidden from recipients.
    d = bob.client.get(f"/api/files/{row['id']}").json()
    assert "shares" not in d and "links" not in d


@pytest.mark.covers("FR-SHR-02")
def test_share_validation(trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, _ = trio
    row, ef = upload(alice)
    bad = {"recipient_id": bob.user.id, "role": "viewer", "wrapped_key": b64u_encode(b"x" * 100)}
    assert alice.client.post(f"/api/files/{row['id']}/shares", json=bad).status_code == 400
    assert share_with(alice, row["id"], ef, alice).status_code == 400  # self
    assert share_with(alice, row["id"], ef, bob, role="owner").status_code == 400
    assert share_with(alice, row["id"], ef, bob).status_code == 200
    assert share_with(alice, row["id"], ef, bob).status_code == 409  # duplicate


@pytest.mark.covers("FR-SHR-04", "INV-03")
def test_share_download_limit_and_expiry(app, trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, carol = trio
    row, ef = upload(alice)
    share_with(alice, row["id"], ef, bob, max_downloads=1)
    assert _blob(bob, row).status_code == 200
    assert _blob(bob, row).status_code == 404  # exhausted
    assert bob.client.get("/api/files?scope=shared").json() == []
    r = share_with(alice, row["id"], ef, carol, expires_at=_iso(hours=1))
    assert _blob(carol, row).status_code == 200
    from app.models import FileKey

    with app.state.sessionmaker() as db:
        k = db.get(FileKey, r.json()["id"])
        k.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert _blob(carol, row).status_code == 404
    assert share_with(alice, row["id"], ef, carol, expires_at=_iso(hours=-1)).status_code in (
        400,
        409,
    )


@pytest.mark.covers("FR-SHR-06", "AC-08", "FR-SHR-07")
def test_revoke_and_role_change(trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, _ = trio
    row, ef = upload(alice, classification="confidential")
    share = share_with(alice, row["id"], ef, bob).json()
    vid = str(uuid.uuid4())
    ef2 = dc.encrypt_file(b"v2", "n", "t", row["id"], vid, file_key=ef.file_key)
    m = dc.upload_meta(bob.user, ef2)
    vmeta = json.dumps(
        {
            "key_epoch": 1,
            **{k: m[k] for k in ("version_id", "content_iv", "meta_iv", "meta_ct", "signature")},
        }
    )

    def post():
        return bob.client.post(
            f"/api/files/{row['id']}/versions",
            data={"meta": vmeta},
            files={"blob": ("b", ef2.content_ct)},
        )

    assert post().status_code == 404  # viewer cannot upload versions
    assert (
        bob.client.patch(f"/api/shares/{share['id']}", json={"role": "editor"}).status_code == 404
    )  # not owner
    assert (
        alice.client.patch(f"/api/shares/{share['id']}", json={"role": "editor"}).status_code == 200
    )
    assert post().status_code == 200  # editor can (FR-FILE-09)
    r = alice.client.delete(f"/api/shares/{share['id']}")
    assert r.status_code == 200 and r.json()["rotate_suggested"] is True
    assert _blob(bob, row).status_code == 404
    assert alice.client.get(f"/api/files/{row['id']}/shares").json() == []


@pytest.mark.covers("FR-SHR-05")
def test_reshare_only_when_allowed(trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, carol = trio
    row, ef = upload(alice)
    share = share_with(alice, row["id"], ef, bob).json()
    assert share_with(bob, row["id"], ef, carol).status_code == 404
    alice.client.patch(f"/api/shares/{share['id']}", json={"allow_reshare": True})
    r = share_with(bob, row["id"], ef, carol, role="editor", allow_reshare=True)
    assert r.status_code == 200
    assert r.json()["role"] == "viewer" and r.json()["allow_reshare"] is False  # capped
    link = dc.link_secrets(ef.file_key, row["id"])[1]
    assert (
        bob.client.post(
            f"/api/files/{row['id']}/links", json={**link, "expires_at": _iso(days=1)}
        ).status_code
        == 404
    )


@pytest.mark.covers("FR-SHR-06")
def test_recipient_can_remove_from_own_list(trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, carol = trio
    row, ef = upload(alice)
    share = share_with(alice, row["id"], ef, bob).json()
    assert carol.client.delete(f"/api/shares/{share['id']}").status_code == 404
    assert bob.client.delete(f"/api/shares/{share['id']}").status_code == 200
    assert bob.client.get("/api/files?scope=shared").json() == []


# ---------------- links ----------------


def _make_link(s, row, ef, password=None, **kw):  # type: ignore[no-untyped-def]
    secret, body, token = dc.link_secrets(ef.file_key, row["id"], password)
    body = {**body, "expires_at": kw.pop("expires_at", _iso(days=1)), **kw}
    r = s.client.post(f"/api/files/{row['id']}/links", json=body)
    return r, secret, token


@pytest.mark.covers("FR-LNK-01", "FR-LNK-02", "FR-LNK-03", "UC-09")
def test_link_open_and_download_as_visitor(app, new_client, trio) -> None:  # type: ignore[no-untyped-def]
    alice = trio[0]
    row, ef = upload(alice, b"link content", "a.txt")
    r, secret, token = _make_link(alice, row, ef)
    assert r.status_code == 200
    link_id = r.json()["id"]
    assert len(b64u_decode(link_id)) == 16
    visitor = new_client()  # no session, no CSRF cookie
    info = visitor.get(f"/api/public/links/{link_id}/info").json()
    assert info["has_password"] is False and info["kind"] == "link" and info["link_salt"] is None
    o = visitor.post(f"/api/public/links/{link_id}/open", json={"access_token": token})
    assert o.status_code == 200
    data = o.json()
    assert data["signer"]["id"] == alice.user.id and data["kind"] == "link"
    link_key = dc.hkdf(secret, "amanah/v1/link-key")
    fk = dc.gcm_decrypt(
        link_key,
        b64u_decode(data["wrap_iv"]),
        b64u_decode(data["wrapped_key"]),
        f"amanah/v1/link/{row['id']}",
    )
    d = visitor.post(f"/api/public/links/{link_id}/download", json={"access_token": token})
    assert (
        dc.gcm_decrypt(
            fk,
            b64u_decode(data["content_iv"]),
            d.content,
            f"amanah/v1/file/{row['id']}/{data['version_id']}",
        )
        == b"link content"
    )
    # The secret and token never reach storage.
    with app.state.sessionmaker() as db:
        li = db.get(ShareLink, link_id)
        assert token not in str(li.__dict__) and b64u_encode(secret) not in str(li.__dict__)


@pytest.mark.covers("FR-LNK-05", "INV-11")
def test_link_failures_identical(new_client, trio) -> None:  # type: ignore[no-untyped-def]
    alice = trio[0]
    row, ef = upload(alice)
    r, _, token = _make_link(alice, row, ef)
    link_id = r.json()["id"]
    v = new_client()
    wrong = v.post(
        f"/api/public/links/{link_id}/open", json={"access_token": b64u_encode(b"\0" * 32)}
    )
    unknown = v.post(
        f"/api/public/links/{b64u_encode(b'x' * 16)}/open", json={"access_token": token}
    )
    alice.client.delete(f"/api/links/{link_id}")
    revoked = v.post(f"/api/public/links/{link_id}/open", json={"access_token": token})
    assert wrong.status_code == unknown.status_code == revoked.status_code == 404
    assert wrong.json() == unknown.json() == revoked.json()


@pytest.mark.covers("FR-LNK-01", "AC-08")
def test_one_time_password_and_expiry(app, new_client, trio) -> None:  # type: ignore[no-untyped-def]
    alice = trio[0]
    row, ef = upload(alice)
    r, _, token = _make_link(alice, row, ef, one_time=True)
    lid = r.json()["id"]
    v = new_client()
    assert (
        v.post(f"/api/public/links/{lid}/download", json={"access_token": token}).status_code == 200
    )
    assert (
        v.post(f"/api/public/links/{lid}/download", json={"access_token": token}).status_code == 404
    )
    r, _, token = _make_link(alice, row, ef, password="hunter2 long")
    lid = r.json()["id"]
    info = v.get(f"/api/public/links/{lid}/info").json()
    assert info["has_password"] and info["link_salt"]
    nopw = dc.hkdf(b"\0" * 32, "amanah/v1/link-access")
    assert (
        v.post(
            f"/api/public/links/{lid}/open", json={"access_token": b64u_encode(nopw)}
        ).status_code
        == 404
    )
    assert v.post(f"/api/public/links/{lid}/open", json={"access_token": token}).status_code == 200
    with app.state.sessionmaker() as db:
        db.get(ShareLink, lid).expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert v.post(f"/api/public/links/{lid}/open", json={"access_token": token}).status_code == 404
    # Expiry bounds (FR-LNK-01): required, ≤ 30 days.
    assert _make_link(alice, row, ef, expires_at=_iso(days=31))[0].status_code == 400
    assert _make_link(alice, row, ef, expires_at=_iso(hours=-1))[0].status_code == 400


@pytest.mark.covers("FR-LNK-04")
def test_list_extend_revoke_links(trio) -> None:  # type: ignore[no-untyped-def]
    alice, bob, _ = trio
    row, ef = upload(alice)
    lid = _make_link(alice, row, ef)[0].json()["id"]
    assert [x["id"] for x in alice.client.get("/api/links").json()] == [lid]
    assert (
        bob.client.patch(f"/api/links/{lid}", json={"expires_at": _iso(days=5)}).status_code == 404
    )
    assert (
        alice.client.patch(f"/api/links/{lid}", json={"expires_at": _iso(days=5)}).status_code
        == 200
    )
    assert alice.client.delete(f"/api/links/{lid}").status_code == 200
    assert alice.client.get("/api/links").json()[0]["status"] == "revoked"


@pytest.mark.covers("FR-LNK-05")
def test_link_guessing_rate_limited(new_client) -> None:  # type: ignore[no-untyped-def]
    v = new_client()
    import os

    codes = [
        v.post(
            f"/api/public/links/{b64u_encode(os.urandom(16))}/open",
            json={"access_token": b64u_encode(os.urandom(32))},
        ).status_code
        for _ in range(35)
    ]
    assert set(codes[:30]) == {404} and 429 in codes[30:]


@pytest.mark.covers("FR-LNK-06", "UC-10")
def test_quick_share(app, new_client) -> None:  # type: ignore[no-untyped-def]
    v = csrf_client(new_client())
    fid, vid = str(uuid.uuid4()), str(uuid.uuid4())
    ef = dc.encrypt_file(b"anon file", "pic.png", "image/png", fid, vid)
    token, ahash = dc.quick_access(ef.file_key)
    meta = {
        "file_id": fid, "version_id": vid, "content_iv": b64u_encode(ef.content_iv),
        "meta_iv": b64u_encode(ef.meta_iv), "meta_ct": b64u_encode(ef.meta_ct),
        "access_hash": ahash, "expires_in_hours": 24, "max_downloads": 2,
    }  # fmt: skip
    r = v.post(
        "/api/public/quick", data={"meta": json.dumps(meta)}, files={"blob": ("b", ef.content_ct)}
    )
    assert r.status_code == 200, r.text
    lid = r.json()["id"]
    o = v.post(f"/api/public/links/{lid}/open", json={"access_token": token}).json()
    assert o["kind"] == "quick" and o["signer"] is None and o["wrapped_key"] is None
    for expected in (200, 200, 404):
        assert (
            v.post(f"/api/public/links/{lid}/download", json={"access_token": token}).status_code
            == expected
        )
    for bad in ({**meta, "expires_in_hours": 169}, {**meta, "max_downloads": 11}):
        assert (
            v.post(
                "/api/public/quick", data={"meta": json.dumps(bad)}, files={"blob": ("b", b"x")}
            ).status_code
            == 400
        )
    # 5 uploads per hour per IP: 3 used above.
    statuses = []
    for _ in range(4):
        m = {**meta, "file_id": str(uuid.uuid4()), "version_id": str(uuid.uuid4())}
        statuses.append(
            v.post(
                "/api/public/quick", data={"meta": json.dumps(m)}, files={"blob": ("b", b"x" * 20)}
            ).status_code
        )
    assert statuses[-1] == 429


@pytest.mark.covers("FR-PRV-05")
def test_cleanup_purges_quick_and_trash(app, settings, new_client, trio) -> None:  # type: ignore[no-untyped-def]
    from app.models import File
    from app.services import cleanup

    alice = trio[0]
    row, _ = upload(alice)
    alice.client.delete(f"/api/files/{row['id']}")
    with app.state.sessionmaker() as db:
        db.get(File, row["id"]).deleted_at = datetime.now(UTC) - timedelta(days=31)
        db.commit()
        counts = cleanup.run_once(db, settings)
        assert counts["trash"] == 1 and db.get(File, row["id"]) is None
        assert db.scalars(select(ShareLink)).all() == []
    assert not any(settings.blob_dir.rglob("*.bin"))

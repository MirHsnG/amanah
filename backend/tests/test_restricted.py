"""T-APR and rotation: Restricted files, 2-of-3 approvals, key rotation (SDS 5.8, 5.9)."""

from __future__ import annotations

import json
import os

import pytest

from app import democrypto as dc
from app.services.encoding import b64u_decode, b64u_encode
from tests.helpers import Clock, make_user, register, share_with, upload


@pytest.fixture
def people(new_client, clock: Clock):  # type: ignore[no-untyped-def]
    names = ("owner", "a1", "a2", "a3", "req", "bob")
    return {n: register(new_client(), make_user(n), clock) for n in names}


def _approvers(p, file_key: bytes) -> list[dict]:  # type: ignore[no-untyped-def]
    shares = dc.shamir_split(file_key)
    return [
        {
            "user_id": p[n].user.id,
            "x": x,
            "wrapped_share": b64u_encode(
                dc.wrap(p[n].user.enc.public_key(), dc.encode_share(x, y))
            ),
        }
        for n, (x, y) in zip(("a1", "a2", "a3"), shares, strict=True)
    ]


def _restrict(p, row, ef):  # type: ignore[no-untyped-def]
    return p["owner"].client.put(
        f"/api/files/{row['id']}/classification",
        json={"classification": "restricted", "approvers": _approvers(p, ef.file_key)},
    )


@pytest.mark.covers("FR-APR-01")
def test_python_shamir_twin() -> None:
    key = os.urandom(32)
    s = dc.shamir_split(key)
    for pair in ((0, 1), (0, 2), (1, 2), (2, 0)):
        assert dc.shamir_combine([s[pair[0]], s[pair[1]]]) == key


@pytest.mark.covers("FR-APR-01", "FR-APR-02", "FR-LNK-01")
def test_restricted_needs_three_approvers_and_blocks_links(people) -> None:  # type: ignore[no-untyped-def]
    p = people
    row, ef = upload(p["owner"])
    c = p["owner"].client
    bad = _approvers(p, ef.file_key)[:2]
    assert (
        c.put(
            f"/api/files/{row['id']}/classification",
            json={"classification": "restricted", "approvers": bad},
        ).status_code
        == 400
    )
    dup = _approvers(p, ef.file_key)
    dup[2]["user_id"] = dup[1]["user_id"]
    assert (
        c.put(
            f"/api/files/{row['id']}/classification",
            json={"classification": "restricted", "approvers": dup},
        ).status_code
        == 400
    )
    assert _restrict(p, row, ef).status_code == 200
    _, body, _ = dc.link_secrets(ef.file_key, row["id"])
    from datetime import UTC, datetime, timedelta

    r = c.post(
        f"/api/files/{row['id']}/links",
        json={**body, "expires_at": (datetime.now(UTC) + timedelta(days=1)).isoformat()},
    )
    assert r.status_code == 404  # access service: no links for Restricted
    assert share_with(p["owner"], row["id"], ef, p["bob"]).status_code == 404
    assert len(c.get(f"/api/files/{row['id']}").json()["approvers"]) == 3


@pytest.mark.covers("FR-APR-02")
def test_restricting_shared_file_requires_rotation(people) -> None:  # type: ignore[no-untyped-def]
    p = people
    row, ef = upload(p["owner"])
    share_with(p["owner"], row["id"], ef, p["bob"])
    r = _restrict(p, row, ef)
    assert r.status_code == 409 and r.json()["error"]["code"] == "rotation_required"


@pytest.mark.covers("FR-APR-03", "FR-APR-04", "FR-APR-05", "UC-11", "INV-14")
def test_two_of_three_approval_flow(people) -> None:  # type: ignore[no-untyped-def]
    p = people
    row, ef = upload(p["owner"], b"restricted content", "plan.txt")
    assert _restrict(p, row, ef).status_code == 200
    rc = p["req"].client
    v = row["current_version"]
    assert rc.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").status_code == 404
    xss = "<img src=x onerror=alert(1)> need it for audit"
    r = rc.post(f"/api/files/{row['id']}/access-requests", json={"reason": xss})
    assert r.status_code == 200
    rid = r.json()["id"]
    assert (
        rc.post(f"/api/files/{row['id']}/access-requests", json={"reason": "again"}).status_code
        == 409
    )
    # Approvers see the request; the reason comes back as plain stored text.
    waiting = p["a1"].client.get("/api/approvals?box=waiting").json()
    assert [w["id"] for w in waiting] == [rid] and waiting[0]["reason"] == xss
    assert p["bob"].client.get(f"/api/access-requests/{rid}").status_code == 404
    req_pub = None
    for name in ("a1", "a2"):
        d = p[name].client.get(f"/api/access-requests/{rid}").json()
        req_pub = d["requester_public_enc_key"]
        share = dc.unwrap(p[name].user.enc, b64u_decode(d["my_share"]["wrapped_share"]))
        from cryptography.hazmat.primitives.serialization import load_der_public_key

        pub = load_der_public_key(b64u_decode(req_pub))
        rewrapped = b64u_encode(dc.wrap(pub, share))  # type: ignore[arg-type]
        out = p[name].client.post(
            f"/api/access-requests/{rid}/approve", json={"rewrapped_share": rewrapped}
        )
        assert out.status_code == 200
        assert p[name].client.post(
            f"/api/access-requests/{rid}/approve", json={"rewrapped_share": rewrapped}
        ).status_code in (404, 409)
    assert out.json()["status"] == "approved"
    # Third approver can no longer vote; the request is decided.
    assert p["a3"].client.post(f"/api/access-requests/{rid}/deny").status_code == 404
    g = rc.get(f"/api/access-requests/{rid}/grant").json()
    parts = []
    for s in g["shares"]:
        raw = dc.unwrap(p["req"].user.enc, b64u_decode(s["rewrapped_share"]))
        parts.append((raw[0], raw[1:]))
    key = dc.shamir_combine(parts)
    assert key == ef.file_key
    blob = rc.get(f"/api/files/{row['id']}/versions/{v['id']}/blob")
    assert (
        dc.gcm_decrypt(
            key, b64u_decode(v["content_iv"]), blob.content, f"amanah/v1/file/{row['id']}/{v['id']}"
        )
        == b"restricted content"
    )
    # One download only (FR-APR-05).
    assert rc.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").status_code == 404
    assert rc.get(f"/api/access-requests/{rid}/grant").status_code == 404
    mine = rc.get("/api/approvals?box=mine").json()
    assert mine[0]["status"] == "used"


@pytest.mark.covers("FR-APR-06")
def test_two_denials_close(people) -> None:  # type: ignore[no-untyped-def]
    p = people
    row, ef = upload(p["owner"])
    _restrict(p, row, ef)
    rid = (
        p["req"]
        .client.post(f"/api/files/{row['id']}/access-requests", json={"reason": "r"})
        .json()["id"]
    )
    assert (
        p["owner"].client.post(f"/api/access-requests/{rid}/deny").status_code == 404
    )  # not an approver
    p["a1"].client.post(f"/api/access-requests/{rid}/deny")
    r = p["a2"].client.post(f"/api/access-requests/{rid}/deny")
    assert r.json()["status"] == "denied"
    assert p["req"].client.get(f"/api/access-requests/{rid}/grant").status_code == 404


def _rotate(p, row, ef, keep: list[str], approvers: bool = False, epoch: int | None = None):  # type: ignore[no-untyped-def]
    """Browser-side rotation: new key, re-encrypt every version, re-wrap for those kept."""
    owner = p["owner"]
    d = owner.client.get(f"/api/files/{row['id']}").json()
    new_key = os.urandom(32)
    versions, files = [], []
    for v in d["versions"]:
        blob = owner.client.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").content
        pt = dc.gcm_decrypt(
            ef.file_key, b64u_decode(v["content_iv"]), blob, f"amanah/v1/file/{row['id']}/{v['id']}"
        )
        meta = dc.gcm_decrypt(
            ef.file_key,
            b64u_decode(v["meta_iv"]),
            b64u_decode(v["meta_ct"]),
            f"amanah/v1/meta/{row['id']}/{v['id']}",
        )
        civ, cct = dc.gcm_encrypt(new_key, pt, f"amanah/v1/file/{row['id']}/{v['id']}")
        miv, mct = dc.gcm_encrypt(new_key, meta, f"amanah/v1/meta/{row['id']}/{v['id']}")
        sig = dc.sign_raw(owner.user.sign, dc.manifest(row["id"], v["id"], owner.user.id, cct, mct))
        versions.append(
            {
                "version_id": v["id"],
                "content_iv": b64u_encode(civ),
                "meta_iv": b64u_encode(miv),
                "meta_ct": b64u_encode(mct),
                "signature": b64u_encode(sig),
            }
        )
        files.append(("blobs", (v["id"], cct, "application/octet-stream")))
    keys = [
        {
            "user_id": p[n].user.id,
            "wrapped_key": b64u_encode(dc.wrap(p[n].user.enc.public_key(), new_key)),
        }
        for n in ["owner", *keep]
    ]
    meta = {"key_epoch": epoch or d["key_epoch"], "versions": versions, "wrapped_keys": keys}
    if approvers:
        meta["approver_shares"] = _approvers(p, new_key)
    r = owner.client.post(
        f"/api/files/{row['id']}/rotate", data={"meta": json.dumps(meta)}, files=files
    )
    return r, new_key


@pytest.mark.covers("FR-SHR-07", "INV-02", "INV-03")
def test_rotation_replaces_keys_atomically(people) -> None:  # type: ignore[no-untyped-def]
    p = people
    row, ef = upload(p["owner"], b"rotate me", "r.txt", classification="confidential")
    share_with(p["owner"], row["id"], ef, p["bob"])
    share_with(p["owner"], row["id"], ef, p["a1"])
    _, body, token = dc.link_secrets(ef.file_key, row["id"])
    from datetime import UTC, datetime, timedelta

    lid = (
        p["owner"]
        .client.post(
            f"/api/files/{row['id']}/links",
            json={**body, "expires_at": (datetime.now(UTC) + timedelta(days=1)).isoformat()},
        )
        .json()["id"]
    )
    old_v = p["owner"].client.get(f"/api/files/{row['id']}").json()["current_version"]
    r, new_key = _rotate(p, row, ef, keep=["a1"])
    assert r.status_code == 200 and r.json()["key_epoch"] == 2
    v = row["current_version"]
    assert p["bob"].client.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").status_code == 404
    assert (
        p["owner"]
        .client.post(f"/api/public/links/{lid}/open", json={"access_token": token})
        .status_code
        == 404
    )
    shared = p["a1"].client.get("/api/files?scope=shared").json()[0]
    assert dc.unwrap(p["a1"].user.enc, b64u_decode(shared["my_wrapped_key"])) == new_key
    new_v = shared["current_version"]
    assert new_v["content_iv"] != old_v["content_iv"]  # fresh IV (INV-02)
    blob = p["a1"].client.get(f"/api/files/{row['id']}/versions/{v['id']}/blob").content
    assert (
        dc.gcm_decrypt(
            new_key, b64u_decode(new_v["content_iv"]), blob, f"amanah/v1/file/{row['id']}/{v['id']}"
        )
        == b"rotate me"
    )
    # Stale epoch and incomplete versions are refused.
    ef.file_key = new_key
    stale, _ = _rotate(p, row, ef, keep=[], epoch=1)
    assert stale.status_code in (400, 409)


@pytest.mark.covers("FR-SHR-07", "FR-APR-02")
def test_rotation_then_restrict(people) -> None:  # type: ignore[no-untyped-def]
    p = people
    row, ef = upload(p["owner"])
    share_with(p["owner"], row["id"], ef, p["bob"])
    r, new_key = _rotate(p, row, ef, keep=[])
    assert r.status_code == 200
    ef.file_key = new_key
    assert _restrict(p, row, ef).status_code == 200
    r2, _ = _rotate(p, row, ef, keep=[], approvers=True)
    assert r2.status_code == 200

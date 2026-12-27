"""T-ACC: every row of the SDS 7 access table, and the negatives."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.errors import NotFound
from app.models import AccessRequest, File, FileKey, RestrictedShare, ShareLink, User
from app.services.access import Action, consume_download, require
from tests.helpers import Clock, make_user, register, share_with, upload

ALL = list(Action)


@pytest.fixture
def world(app, new_client, clock: Clock):  # type: ignore[no-untyped-def]
    names = ("owner", "viewer", "editor", "stranger", "admin")
    s = {n: register(new_client(), make_user(n), clock) for n in names}
    with app.state.sessionmaker() as db:
        db.get(User, s["admin"].user.id).role = "admin"
        db.commit()
    row, ef = upload(s["owner"])
    share_with(s["owner"], row["id"], ef, s["viewer"])
    share_with(s["owner"], row["id"], ef, s["editor"], role="editor")
    return s, row, ef


def _allowed(db, user_id, action, file_id) -> bool:  # type: ignore[no-untyped-def]
    try:
        require(db, db.get(User, user_id), action, db.get(File, file_id))
        return True
    except NotFound:
        return False


EXPECTED = {
    "owner": set(ALL) - {Action.REQUEST_ACCESS, Action.APPROVE},
    "viewer": {Action.READ_META, Action.DOWNLOAD, Action.REPORT_INTEGRITY},
    "editor": {Action.READ_META, Action.DOWNLOAD, Action.UPLOAD_VERSION, Action.REPORT_INTEGRITY},
    "stranger": set(),
    "admin": set(),  # INV-10: the admin role grants nothing
}


@pytest.mark.covers("INV-03", "INV-05", "INV-10", "AC-07")
@pytest.mark.parametrize("who", list(EXPECTED))
def test_access_matrix(app, world, who) -> None:  # type: ignore[no-untyped-def]
    s, row, _ = world
    with app.state.sessionmaker() as db:
        got = {a for a in ALL if _allowed(db, s[who].user.id, a, row["id"])}
    assert got == EXPECTED[who]


@pytest.mark.covers("INV-11")
def test_unknown_file_and_anonymous_denied(app, world) -> None:  # type: ignore[no-untyped-def]
    s, row, _ = world
    with app.state.sessionmaker() as db:
        for a in ALL:
            with pytest.raises(NotFound):
                require(db, db.get(User, s["owner"].user.id), a, None)
            with pytest.raises(NotFound):
                require(db, None, a, db.get(File, row["id"]))


@pytest.mark.covers("FR-SHR-05")
def test_reshare_flag_grants_share_only(app, world) -> None:  # type: ignore[no-untyped-def]
    s, row, _ = world
    with app.state.sessionmaker() as db:
        k = db.scalar(select(FileKey).where(FileKey.user_id == s["viewer"].user.id))
        k.allow_reshare = True
        db.commit()
        assert _allowed(db, s["viewer"].user.id, Action.SHARE, row["id"])
        assert not _allowed(db, s["viewer"].user.id, Action.CREATE_LINK, row["id"])


@pytest.mark.covers("FR-FILE-10")
def test_trash_only_owner_restore(app, world) -> None:  # type: ignore[no-untyped-def]
    s, row, _ = world
    with app.state.sessionmaker() as db:
        db.get(File, row["id"]).deleted_at = datetime.now(UTC)
        db.commit()
        owner = {a for a in ALL if _allowed(db, s["owner"].user.id, a, row["id"])}
        assert owner == {Action.RESTORE, Action.DELETE_PERMANENT, Action.READ_META}
        assert not any(_allowed(db, s["viewer"].user.id, a, row["id"]) for a in ALL)


@pytest.mark.covers("INV-03")
def test_old_epoch_share_denied(app, world) -> None:  # type: ignore[no-untyped-def]
    s, row, _ = world
    with app.state.sessionmaker() as db:
        db.get(File, row["id"]).key_epoch = 2  # after a rotation that skipped this user
        db.commit()
        assert not _allowed(db, s["viewer"].user.id, Action.DOWNLOAD, row["id"])


@pytest.mark.covers("FR-APR-02", "INV-03")
def test_restricted_rules(app, world) -> None:  # type: ignore[no-untyped-def]
    s, row, _ = world
    with app.state.sessionmaker() as db:
        f = db.get(File, row["id"])
        f.classification = "restricted"
        db.add(
            RestrictedShare(
                file_id=f.id, approver_id=s["stranger"].user.id, key_epoch=1, x=1, wrapped_share="x"
            )
        )
        db.commit()
        # Shares no longer give access; requests and approvals do.
        assert not _allowed(db, s["viewer"].user.id, Action.DOWNLOAD, f.id)
        assert _allowed(db, s["viewer"].user.id, Action.REQUEST_ACCESS, f.id)
        assert not _allowed(db, s["owner"].user.id, Action.REQUEST_ACCESS, f.id)
        assert _allowed(db, s["stranger"].user.id, Action.APPROVE, f.id)
        assert not _allowed(db, s["viewer"].user.id, Action.APPROVE, f.id)
        req = AccessRequest(
            file_id=f.id,
            requester_id=s["viewer"].user.id,
            reason="r",
            status="approved",
            grant_expires_at=datetime.now(UTC) + timedelta(hours=24),
        )
        db.add(req)
        db.commit()
        grant = require(db, db.get(User, s["viewer"].user.id), Action.DOWNLOAD, f)
        assert grant.kind == "approval"
        consume_download(grant)
        db.commit()
        assert req.status == "used"  # single use (FR-APR-05)
        assert not _allowed(db, s["viewer"].user.id, Action.DOWNLOAD, f.id)


@pytest.mark.covers("FR-LNK-01", "FR-APR-02")
def test_link_rules(app, world) -> None:  # type: ignore[no-untyped-def]
    from app import democrypto as dc

    s, row, ef = world
    _, body, token = dc.link_secrets(ef.file_key, row["id"])
    exp = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    lid = (
        s["owner"]
        .client.post(f"/api/files/{row['id']}/links", json={**body, "expires_at": exp})
        .json()["id"]
    )
    with app.state.sessionmaker() as db:
        f = db.get(File, row["id"])
        link = db.get(ShareLink, lid)
        assert require(db, None, Action.DOWNLOAD, f, link=link, access_token=token).kind == "link"
        for a in set(ALL) - {Action.READ_META, Action.DOWNLOAD}:
            with pytest.raises(NotFound):
                require(db, None, a, f, link=link, access_token=token)
        f.classification = "restricted"
        db.commit()
        with pytest.raises(NotFound):
            require(db, None, Action.DOWNLOAD, f, link=link, access_token=token)


@pytest.mark.covers("INV-10", "AC-07", "FR-ADM-05")
def test_admin_gets_404_on_every_content_endpoint(world) -> None:  # type: ignore[no-untyped-def]
    s, row, ef = world
    a = s["admin"].client
    vid = row["current_version"]["id"]
    fid = row["id"]
    assert a.get(f"/api/files/{fid}").status_code == 404
    assert a.get(f"/api/files/{fid}/versions/{vid}/blob").status_code == 404
    assert a.get(f"/api/files/{fid}/shares").status_code == 404
    assert a.delete(f"/api/files/{fid}").status_code == 404
    assert share_with(s["admin"], fid, ef, s["stranger"]).status_code == 404
    assert all(f["id"] != fid for f in a.get("/api/files?scope=shared").json())

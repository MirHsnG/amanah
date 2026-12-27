from __future__ import annotations

import os

import pytest
from sqlalchemy import select

from app import democrypto as dc
from app.models import Alert, AuditEntry, User
from app.services.encoding import b64u_encode
from tests.helpers import Clock, auth_key_b64, csrf_client, login, make_user, register


def _db(app):  # type: ignore[no-untyped-def]
    return app.state.sessionmaker()


@pytest.mark.covers("FR-SEC-03", "FR-KEY-04", "FR-AUTH-09")
def test_password_change_rotates_session(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    other = new_client()
    s2 = type(s)(other, s.user, s.totp_secret, clock, [])
    login(s2)
    old_token = c.cookies["amanah_session"]
    new_salt = os.urandom(16)
    new_pw = "another long passphrase here"
    new_auth, new_kek = dc.derive_password(new_pw, new_salt)
    body = {
        "auth_key": auth_key_b64(s.user),
        "code": s.code(),
        "salt": b64u_encode(new_salt),
        "iterations": dc.ITERATIONS,
        "new_auth_key": b64u_encode(new_auth),
        "password_score": 4,
        **s.user.kek_blobs(new_kek),
    }
    r = c.post("/api/account/password", json=body)
    assert r.status_code == 200, r.text
    assert c.cookies["amanah_session"] != old_token
    assert c.get("/api/auth/me").status_code == 200
    assert other.get("/api/auth/me").status_code == 401  # other sessions ended
    s.user.password, s.user.salt = new_pw, new_salt
    s.client = new_client()
    login(s)


@pytest.mark.covers("FR-SEC-03")
def test_password_change_needs_current_password_and_code(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    base = {
        "salt": b64u_encode(os.urandom(16)),
        "iterations": dc.ITERATIONS,
        "new_auth_key": "A" * 43,
        "password_score": 4,
        **s.user.kek_blobs(os.urandom(32)),
    }
    r = c.post("/api/account/password", json={**base, "auth_key": "B" * 43, "code": s.code()})
    assert r.status_code == 401
    r = c.post(
        "/api/account/password", json={**base, "auth_key": auth_key_b64(s.user), "code": "000000"}
    )
    assert r.status_code == 401


@pytest.mark.covers("FR-SEC-02", "FR-AUTH-09")
def test_sessions_list_and_revoke(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    others = []
    for _ in range(2):
        o = new_client()
        login(type(s)(o, s.user, s.totp_secret, clock, []))
        others.append(o)
    rows = c.get("/api/account/sessions").json()
    assert len(rows) == 3 and sum(r["current"] for r in rows) == 1
    victim = next(r for r in rows if not r["current"])
    assert c.delete(f"/api/account/sessions/{victim['id']}").status_code == 200
    assert c.delete(f"/api/account/sessions/{victim['id']}").status_code == 404
    assert c.post("/api/account/sessions/revoke-others").json()["revoked"] == 1
    assert all(o.get("/api/auth/me").status_code == 401 for o in others)
    assert c.get("/api/auth/me").status_code == 200


@pytest.mark.covers("INV-11")
def test_cannot_revoke_someone_elses_session(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    a = new_client()
    register(a, make_user("alice"), clock)
    b = new_client()
    register(b, make_user("bob"), clock)
    bob_session = b.get("/api/account/sessions").json()[0]["id"]
    assert a.delete(f"/api/account/sessions/{bob_session}").status_code == 404
    assert b.get("/api/auth/me").status_code == 200


@pytest.mark.covers("FR-SEC-04", "FR-AUTH-04")
def test_backup_codes_regenerate_invalidates_old(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    old = s.backup_codes[0]
    r = c.post("/api/account/backup-codes", json={"code": s.code()})
    assert r.status_code == 200 and len(r.json()["backup_codes"]) == 10
    c2 = csrf_client(new_client())
    c2.post("/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user)})
    assert c2.post("/api/auth/login/totp", json={"backup_code": old}).status_code == 401


@pytest.mark.covers("FR-SEC-04", "INV-08")
def test_totp_reset_switches_secret(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    import pyotp

    from tests.helpers import secret_from_uri

    c = new_client()
    s = register(c, make_user("alice"), clock)
    r = c.post(
        "/api/account/totp/reset/start", json={"auth_key": auth_key_b64(s.user), "code": s.code()}
    )
    assert r.status_code == 200
    new_secret = secret_from_uri(r.json()["otpauth_uri"])
    clock.advance()
    bad = c.post("/api/account/totp/reset/complete", json={"code": "000000"})
    assert bad.status_code == 401
    good = pyotp.TOTP(new_secret).at(clock.now)
    assert c.post("/api/account/totp/reset/complete", json={"code": good}).status_code == 200
    s.totp_secret = new_secret
    s.client = new_client()
    login(s)


@pytest.mark.covers("FR-KEY-07")
def test_recovery_key_regenerate_invalidates_old(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    old_auth, _ = dc.derive_recovery(s.user.recovery)
    new_rec = os.urandom(32)
    new_auth, new_kek = dc.derive_recovery(new_rec)
    body = {
        "code": s.code(),
        "recovery_auth": b64u_encode(new_auth),
        **s.user.kek_blobs(new_kek, "by_recovery"),
    }
    assert c.post("/api/account/recovery-key", json=body).status_code == 200
    c2 = csrf_client(new_client())
    r = c2.post(
        "/api/auth/recover/start",
        json={"email": s.user.email, "recovery_auth": b64u_encode(old_auth)},
    )
    assert r.status_code == 401
    r = c2.post(
        "/api/auth/recover/start",
        json={"email": s.user.email, "recovery_auth": b64u_encode(new_auth)},
    )
    assert r.status_code == 200


@pytest.mark.covers("FR-SEC-05", "FR-SEC-01", "FR-AUTH-11")
def test_not_me_forces_password_change_and_score(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    intruder = new_client()
    login(type(s)(intruder, s.user, s.totp_secret, clock, []))
    score = c.get("/api/account/security-score").json()
    assert score["score"] == 85  # unreviewed new sign-in costs 15
    signins = c.get("/api/account/signins").json()
    seq = next(x["seq"] for x in signins if x["event"] == "signin_success")
    assert c.post(f"/api/account/signins/{seq}/not-me").status_code == 200
    assert intruder.get("/api/auth/me").status_code == 401
    with _db(app) as db:
        assert db.scalar(select(User)).force_password_change is True
    # Next sign-in only reaches the password page.
    s.client = new_client()
    login(s)
    assert (
        s.client.get("/api/account/sessions").json()["error"]["code"] == "password_change_required"
    )
    assert s.client.get("/api/auth/me").status_code == 200


@pytest.mark.covers("FR-AUD-05")
def test_activity_own_only_and_csv(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    a = new_client()
    register(a, make_user("alice"), clock)
    b = new_client()
    sb = register(b, make_user("bob"), clock)
    rows = a.get("/api/account/activity").json()
    assert rows and all(r["target_id"] != sb.user.id for r in rows)
    assert {r["event"] for r in a.get("/api/account/activity?event=totp_enabled").json()} == {
        "totp_enabled"
    }
    csv_r = a.get("/api/account/activity?format=csv")
    assert csv_r.headers["content-type"].startswith("text/csv")
    assert csv_r.text.splitlines()[0].startswith("seq,time,event")


@pytest.mark.covers("FR-SEC-01")
def test_alerts_ack_and_settings(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    s = register(c, make_user("alice"), clock)
    login(type(s)(new_client(), s.user, s.totp_secret, clock, []))
    alerts = c.get("/api/account/alerts").json()
    assert alerts[0]["kind"] == "new_signin" and not alerts[0]["acknowledged"]
    assert c.post(f"/api/account/alerts/{alerts[0]['id']}/ack").status_code == 200
    assert c.get("/api/account/security-score").json()["score"] == 100
    r = c.put("/api/account/settings", json={"name": "Alice A", "idle_lock_minutes": 10})
    assert r.json()["name"] == "Alice A" and r.json()["idle_lock_minutes"] == 10
    assert c.put("/api/account/settings", json={"idle_lock_minutes": 99}).status_code == 400
    with _db(app) as db:
        assert db.scalar(select(Alert)).acknowledged_at is not None
        assert db.scalar(select(AuditEntry.seq).order_by(AuditEntry.seq.desc())) > 0


@pytest.mark.covers("FR-SHR-03")
def test_user_lookup(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    a = new_client()
    register(a, make_user("alice"), clock)
    b = new_client()
    sb = register(b, make_user("bob"), clock)
    r = a.get("/api/users/lookup", params={"email": "BOB@amanah.test"})
    assert r.status_code == 200 and r.json()["id"] == sb.user.id
    assert "auth_hash" not in r.json() and "priv_enc_by_kek" not in r.json()
    assert a.get("/api/users/lookup", params={"email": "' OR 1=1 --"}).status_code == 404
    assert a.get(f"/api/users/{sb.user.id}/public-keys").status_code == 200
    assert (
        new_client().get("/api/users/lookup", params={"email": "bob@amanah.test"}).status_code
        == 401
    )

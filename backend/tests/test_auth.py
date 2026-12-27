from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import AuditEntry, BackupCode, SessionRow, User
from tests.helpers import Clock, auth_key_b64, csrf_client, login, make_user, register

GENERIC = "signin_failed"


def _db(app):  # type: ignore[no-untyped-def]
    return app.state.sessionmaker()


def _events(app) -> list[str]:  # type: ignore[no-untyped-def]
    with _db(app) as db:
        return [e.event for e in db.scalars(select(AuditEntry).order_by(AuditEntry.seq))]


@pytest.mark.covers("FR-AUTH-01", "FR-AUTH-02", "FR-AUTH-03", "FR-AUTH-04", "INV-08", "INV-07")
def test_register_requires_totp_then_activates(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = csrf_client(new_client())
    u = make_user("alice")
    r = c.post("/api/auth/register", json=u.register_body())
    assert r.status_code == 200
    assert r.json()["otpauth_uri"].startswith("otpauth://totp/Amanah:alice%40amanah.test")
    # Pending: no session, /me refuses, and the account cannot sign in past step 1.
    assert c.get("/api/auth/me").status_code == 401
    with _db(app) as db:
        user = db.scalar(select(User))
        assert user.status == "pending_2fa"
        # Only an Argon2id hash of the derived auth key is stored, never the password.
        assert user.auth_hash.startswith("$argon2id$")
        assert u.password not in str(user.__dict__)
    bad = c.post("/api/auth/register/verify", json={"code": "000000"})
    assert bad.status_code == 401 and bad.json()["error"]["code"] == "invalid_code"

    from tests.helpers import Session, secret_from_uri

    s = Session(c, u, secret_from_uri(r.json()["otpauth_uri"]), clock, [])
    ok = c.post("/api/auth/register/verify", json={"code": s.code()})
    assert ok.status_code == 200
    body = ok.json()
    assert body["user"]["status"] == "active"
    assert len(body["backup_codes"]) == 10
    assert c.get("/api/auth/me").status_code == 200
    with _db(app) as db:
        codes = db.scalars(select(BackupCode)).all()
        assert len(codes) == 10
        assert all(bc.code_hmac not in body["backup_codes"] for bc in codes)
    assert {"user_registered", "totp_enabled", "signin_success"} <= set(_events(app))


@pytest.mark.covers("FR-AUTH-01")
def test_register_rejects_duplicate_and_bad_input(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    u = make_user("bob")
    register(c, u, clock)
    c2 = csrf_client(new_client())
    assert (
        c2.post("/api/auth/register", json=u.register_body()).json()["error"]["code"]
        == "email_taken"
    )
    body = make_user("carol").register_body()
    body["iterations"] = 1000  # weaker than SDS 5.1
    assert c2.post("/api/auth/register", json=body).status_code == 400
    body = make_user("dave").register_body()
    body["user_id"] = "x"  # unknown fields rejected (NFR-SEC-05)
    assert c2.post("/api/auth/register", json=body).status_code == 400
    body = make_user("erin").register_body()
    body["public_enc_key"] = body["public_sign_key"]  # wrong key type
    assert c2.post("/api/auth/register", json=body).status_code == 400


@pytest.mark.covers("FR-AUTH-05", "INV-08")
def test_login_two_steps(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    c2 = csrf_client(new_client())
    s.client = c2
    r = c2.post(
        "/api/auth/login", json={"email": "alice@amanah.test", "auth_key": auth_key_b64(s.user)}
    )
    assert r.json() == {"next": "totp"}
    assert c2.get("/api/auth/me").status_code == 401  # no session after step 1
    r = c2.post("/api/auth/login/totp", json={"code": s.code()})
    assert r.status_code == 200
    vault = r.json()["vault"]
    assert set(vault) >= {"salt", "iterations", "priv_enc_by_kek", "public_enc_key"}
    assert c2.get("/api/auth/me").status_code == 200


@pytest.mark.covers("FR-AUTH-07", "INV-12")
def test_generic_errors_and_fake_salt(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    c = csrf_client(new_client())
    p1 = c.post("/api/auth/prelogin", json={"email": "nobody@amanah.test"}).json()
    p2 = c.post("/api/auth/prelogin", json={"email": "nobody@amanah.test"}).json()
    real = c.post("/api/auth/prelogin", json={"email": "alice@amanah.test"}).json()
    assert p1 == p2 and set(p1) == set(real) and len(p1["salt"]) == len(real["salt"])
    unknown = c.post("/api/auth/login", json={"email": "nobody@amanah.test", "auth_key": "A" * 43})
    wrong = c.post("/api/auth/login", json={"email": "alice@amanah.test", "auth_key": "A" * 43})
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()
    assert unknown.json()["error"]["code"] == GENERIC
    # SQL injection text is just an unknown email (INV-13).
    sqli = c.post("/api/auth/login", json={"email": "' OR 1=1 --", "auth_key": "A" * 43})
    assert sqli.status_code == 401 and sqli.json() == unknown.json()
    del s


@pytest.mark.covers("FR-AUTH-06", "AC-05")
def test_lockout_after_five_failures(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("victim"), clock)
    c = csrf_client(new_client())
    for _ in range(5):
        r = c.post("/api/auth/login", json={"email": s.user.email, "auth_key": "B" * 43})
        assert r.status_code == 401
    # Correct password is refused while locked, with the same body.
    r = c.post("/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user)})
    assert r.status_code == 401 and r.json()["error"]["code"] == GENERIC
    assert "account_locked" in _events(app)


@pytest.mark.covers("FR-AUTH-06")
def test_wrong_totp_codes_count_toward_lockout(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("victim"), clock)
    c = csrf_client(new_client())
    for i in range(5):
        r = c.post(
            "/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user)}
        )
        assert r.status_code == 200, (i, r.text)
        r = c.post("/api/auth/login/totp", json={"code": "123456"})
        assert r.status_code == 401
    with _db(app) as db:
        assert db.scalar(select(User)).locked_until is not None


@pytest.mark.covers("FR-AUTH-06")
def test_rate_limit_per_ip(new_client) -> None:  # type: ignore[no-untyped-def]
    c = csrf_client(new_client())
    codes = [
        c.post(
            "/api/auth/login", json={"email": f"x{i}@amanah.test", "auth_key": "A" * 43}
        ).status_code
        for i in range(12)
    ]
    assert codes[:10] == [401] * 10 and codes[10] == 429


@pytest.mark.covers("INV-08")
def test_totp_replay_rejected(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    c = csrf_client(new_client())
    c.post("/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user)})
    code = s.code()
    assert c.post("/api/auth/login/totp", json={"code": code}).status_code == 200
    c3 = csrf_client(new_client())
    c3.post("/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user)})
    assert c3.post("/api/auth/login/totp", json={"code": code}).status_code == 401


@pytest.mark.covers("FR-AUTH-04")
def test_backup_code_single_use(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    code = s.backup_codes[0]
    for expected in (200, 401):
        c = csrf_client(new_client())
        c.post("/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user)})
        assert (
            c.post("/api/auth/login/totp", json={"backup_code": code.lower()}).status_code
            == expected
        )
    assert "backup_code_used" in _events(app)


@pytest.mark.covers("FR-AUTH-11")
def test_new_device_alert(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    s = register(new_client(), make_user("alice"), clock)
    login(s)  # same browser: known device, no alert
    assert "new_device" not in _events(app)
    s.client = new_client()
    login(s)
    assert "new_device" in _events(app)


@pytest.mark.covers("FR-AUTH-09", "INV-11")
def test_logout_revokes_session_and_replay_fails(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c = new_client()
    register(c, make_user("alice"), clock)
    token = c.cookies["amanah_session"]
    assert c.post("/api/auth/logout").status_code == 200
    replay = csrf_client(new_client())
    replay.cookies.set("amanah_session", token)
    assert replay.get("/api/auth/me").status_code == 401


@pytest.mark.covers("FR-AUTH-08")
def test_idle_and_absolute_expiry(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    from datetime import timedelta

    c = new_client()
    register(c, make_user("alice"), clock)
    with _db(app) as db:
        row = db.scalar(select(SessionRow))
        row.last_seen_at = row.last_seen_at - timedelta(minutes=16)
        db.commit()
    assert c.get("/api/auth/me").status_code == 401
    c2 = new_client()
    s = register(c2, make_user("bob"), clock)
    with _db(app) as db:
        row = db.scalar(select(SessionRow).where(SessionRow.user_id == s.user.id))
        row.expires_at = row.created_at
        db.commit()
    assert c2.get("/api/auth/me").status_code == 401


@pytest.mark.covers("FR-AUTH-10")
def test_recovery_resets_password_and_ends_sessions(app, new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    import os

    from app import democrypto as dc
    from app.services.encoding import b64u_encode

    old = new_client()
    s = register(old, make_user("alice"), clock)
    c = csrf_client(new_client())
    rec_auth, rec_kek = dc.derive_recovery(s.user.recovery)
    bad = c.post("/api/auth/recover/start", json={"email": s.user.email, "recovery_auth": "A" * 43})
    assert bad.status_code == 401
    r = c.post(
        "/api/auth/recover/start",
        json={"email": s.user.email, "recovery_auth": b64u_encode(rec_auth)},
    )
    assert r.status_code == 200
    vr = r.json()["vault_recovery"]
    # The browser decrypts its private key with the recovery KEK...
    pk = dc.open_blob(rec_kek, vr["priv_enc_by_recovery"], "amanah/v1/privkey/enc")
    assert pk == dc.pkcs8(s.user.enc)
    # ...and re-encrypts under a new password.
    s.user.password = "a brand new long passphrase"
    s.user.salt = os.urandom(16)
    auth_key, kek = dc.derive_password(s.user.password, s.user.salt)
    body = {
        "code": s.code(),
        "salt": b64u_encode(s.user.salt),
        "iterations": s.user.iterations,
        "auth_key": b64u_encode(auth_key),
        "password_score": 4,
        **s.user.kek_blobs(kek),
    }
    r = c.post("/api/auth/recover/complete", json=body)
    assert r.status_code == 200, r.text
    assert old.get("/api/auth/me").status_code == 401  # other sessions ended
    assert c.get("/api/auth/me").status_code == 200
    s.client = new_client()
    login(s)  # new password works
    assert "account_recovered" in _events(app)


@pytest.mark.covers("NFR-SEC-03")
def test_csrf_required_and_cookie_flags(new_client, clock: Clock) -> None:  # type: ignore[no-untyped-def]
    c: TestClient = new_client()
    c.get("/api/health")
    r = c.post("/api/auth/logout")
    assert r.status_code == 403 and r.json()["error"]["code"] == "csrf_failed"
    c.headers["X-CSRF-Token"] = "wrong"
    assert c.post("/api/auth/logout").status_code == 403
    c2 = new_client()
    u = make_user("alice")
    csrf_client(c2)
    r = c2.post("/api/auth/register", json=u.register_body())
    set_cookie = r.headers["set-cookie"].lower()
    assert "httponly" in set_cookie and "samesite=strict" in set_cookie

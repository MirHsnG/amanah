from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from tests.conftest import _b64, make_settings


@pytest.mark.covers("NFR-SEC-02")
def test_health_has_security_headers(client) -> None:  # type: ignore[no-untyped-def]
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
    csp = r.headers["content-security-policy"]
    assert "script-src 'self'" in csp and "unsafe-inline" not in csp
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["referrer-policy"] == "no-referrer"
    assert r.headers["x-frame-options"] == "DENY"
    assert "permissions-policy" in r.headers
    assert r.headers["cache-control"] == "no-store"
    assert "strict-transport-security" not in r.headers


@pytest.mark.covers("NFR-SEC-02")
def test_hsts_when_https(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app(make_settings(tmp_path, https=True), run_jobs=False)) as c:
        assert "max-age" in c.get("/api/health").headers["strict-transport-security"]


@pytest.mark.covers("INV-11")
def test_unknown_api_route_is_generic_404(client) -> None:  # type: ignore[no-untyped-def]
    r = client.get("/api/does-not-exist")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "Not found."}}


@pytest.mark.covers("NFR-SEC-04")
@pytest.mark.parametrize("field", ["secret_key", "audit_key"])
def test_refuses_short_secret(tmp_path: Path, field: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(tmp_path, **{field: _b64(16)})


@pytest.mark.covers("NFR-SEC-04")
def test_refuses_missing_secret(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import Settings

    for name in ("AMANAH_SECRET_KEY", "AMANAH_AUDIT_KEY", "AMANAH_TOTP_KEY"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)  # type: ignore[call-arg]


@pytest.mark.covers("NFR-SEC-04")
def test_refuses_bad_totp_key_and_equal_keys(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        make_settings(tmp_path, totp_key="not-a-fernet-key")
    same = _b64()
    with pytest.raises(ValidationError):
        make_settings(tmp_path, secret_key=same, audit_key=same)


@pytest.mark.covers("NFR-PORT-01")
def test_init_env_writes_valid_secrets(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from app import cli
    from app.config import Settings

    monkeypatch.setattr(cli, "BACKEND_DIR", tmp_path)
    assert cli.main(["init-env"]) == 0
    assert cli.main(["init-env"]) == 1  # refuses to overwrite
    s = Settings(_env_file=tmp_path / ".env")  # type: ignore[call-arg]
    assert len(s.secret_bytes) == 32 and s.secret_bytes != s.audit_bytes

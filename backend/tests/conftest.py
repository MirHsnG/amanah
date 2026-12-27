from __future__ import annotations

import base64
import secrets
from collections.abc import Iterator
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from app.config import Settings


def _b64(n: int = 32) -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(n)).decode().rstrip("=")


def make_settings(tmp: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "secret_key": _b64(),
        "audit_key": _b64(),
        "totp_key": Fernet.generate_key().decode(),
        "data_dir": tmp,
        "demo_mode": False,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[call-arg]


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return make_settings(tmp_path)


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    from app.main import create_app

    with TestClient(create_app(settings, run_jobs=False)) as c:
        yield c


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch):  # type: ignore[no-untyped-def]
    from app.services import totp as totp_mod
    from tests.helpers import Clock

    c = Clock()
    monkeypatch.setattr(totp_mod, "_now", c)
    return c


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> Iterator[None]:
    from app.services.ratelimit import limiter

    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def app(settings: Settings):  # type: ignore[no-untyped-def]
    from app.main import create_app

    return create_app(settings, run_jobs=False)


@pytest.fixture
def new_client(app):  # type: ignore[no-untyped-def]
    """Factory for extra browsers (each with its own cookie jar) on the same app."""
    clients: list[TestClient] = []

    def make() -> TestClient:
        c = TestClient(app)
        c.__enter__()
        clients.append(c)
        return c

    yield make
    for c in clients:
        c.__exit__(None, None, None)

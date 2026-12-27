"""Test client that behaves like the browser: CSRF header, client-side crypto, TOTP."""

from __future__ import annotations

import time
import urllib.parse
from dataclasses import dataclass
from functools import cache
from typing import Any

import pyotp
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from app import democrypto as dc
from app.services.encoding import b64u_encode

FAST_ITERATIONS = 600_000


class Clock:
    """Controllable time for TOTP so each code lands in a fresh 30 s step."""

    def __init__(self) -> None:
        self.now = time.time()

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float = 30) -> None:
        self.now += seconds


@cache
def _rsa_pool() -> list[rsa.RSAPrivateKey]:
    return [rsa.generate_private_key(public_exponent=65537, key_size=3072) for _ in range(8)]


_next_key = 0


def pooled_rsa() -> rsa.RSAPrivateKey:
    global _next_key
    key = _rsa_pool()[_next_key % 8]
    _next_key += 1
    return key


@cache
def _derive(password: str, salt: bytes, iterations: int) -> tuple[bytes, bytes]:
    return dc.derive_password(password, salt, iterations)


def make_user(name: str = "alice", password: str = "correct horse battery staple") -> dc.ClientUser:
    u = dc.ClientUser.new(f"{name}@amanah.test", name.title(), password, enc=pooled_rsa())
    return u


def csrf_client(client: TestClient) -> TestClient:
    if "amanah_csrf" not in client.cookies:
        client.get("/api/health")
    client.headers["X-CSRF-Token"] = client.cookies["amanah_csrf"]
    return client


@dataclass
class Session:
    client: TestClient
    user: dc.ClientUser
    totp_secret: str
    clock: Clock
    backup_codes: list[str]

    def code(self) -> str:
        self.clock.advance(30)
        return pyotp.TOTP(self.totp_secret).at(self.clock.now)


def secret_from_uri(uri: str) -> str:
    return urllib.parse.parse_qs(urllib.parse.urlparse(uri).query)["secret"][0]


def auth_key_b64(u: dc.ClientUser, password: str | None = None) -> str:
    return b64u_encode(_derive(password or u.password, u.salt, u.iterations)[0])


def register(client: TestClient, u: dc.ClientUser, clock: Clock) -> Session:
    csrf_client(client)
    r = client.post("/api/auth/register", json=u.register_body())
    assert r.status_code == 200, r.text
    secret = secret_from_uri(r.json()["otpauth_uri"])
    s = Session(client, u, secret, clock, [])
    r = client.post("/api/auth/register/verify", json={"code": s.code()})
    assert r.status_code == 200, r.text
    u.id = r.json()["user"]["id"]
    s.backup_codes = r.json()["backup_codes"]
    return s


def login(s: Session, password: str | None = None) -> Any:
    c = csrf_client(s.client)
    r = c.post(
        "/api/auth/login", json={"email": s.user.email, "auth_key": auth_key_b64(s.user, password)}
    )
    assert r.status_code == 200, r.text
    r = c.post("/api/auth/login/totp", json={"code": s.code()})
    assert r.status_code == 200, r.text
    return r.json()

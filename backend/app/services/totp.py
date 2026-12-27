"""TOTP (RFC 6238) and backup codes (SDS 5.10, 6.3, 6.4; INV-08)."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time

import pyotp
from cryptography.fernet import Fernet, InvalidToken

from app.config import Settings

ISSUER = "Amanah"
STEP = 30
CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def _now() -> float:
    return time.time()


def new_secret() -> str:
    return pyotp.random_base32()  # 160-bit secret


def encrypt_secret(settings: Settings, secret: str) -> str:
    # TOTP secrets must be readable by the server to check codes, so they are
    # encrypted at rest with a key that lives only in the environment.
    return Fernet(settings.totp_key.encode()).encrypt(secret.encode()).decode()


def decrypt_secret(settings: Settings, token: str) -> str:
    try:
        return Fernet(settings.totp_key.encode()).decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise ValueError("cannot decrypt TOTP secret") from exc


def provisioning_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=ISSUER)


def verify_code(secret: str, code: str, last_step: int, now: float | None = None) -> int | None:
    """Return the matched time step, or None.

    Accepts the previous, current and next step (valid_window=1, clock drift)
    but never a step at or before `last_step`, so an observed code cannot be
    replayed (SDS 6.4).
    """
    if not (len(code) == 6 and code.isdigit()):
        return None
    now = _now() if now is None else now
    totp = pyotp.TOTP(secret)
    current = int(now // STEP)
    for step in (current - 1, current, current + 1):
        if step <= last_step:
            continue
        if hmac.compare_digest(totp.at(step * STEP), code):
            return step
    return None


def generate_backup_codes(n: int = 10) -> list[str]:
    """10 codes x 10 Crockford base32 chars = 50 bits each."""
    return ["".join(secrets.choice(CROCKFORD) for _ in range(10)) for _ in range(n)]


def normalise_backup_code(code: str) -> str:
    c = code.strip().upper().replace("-", "").replace(" ", "")
    return c.replace("O", "0").replace("I", "1").replace("L", "1")


def backup_code_hmac(settings: Settings, code: str) -> str:
    # HMAC with a server-side pepper: a DB thief cannot brute-force 50-bit codes
    # offline without also having the secret key.
    msg = b"backup-code|" + normalise_backup_code(code).encode()
    return hmac.new(settings.secret_bytes, msg, hashlib.sha256).hexdigest()


def format_backup_code(code: str) -> str:
    return f"{code[:5]}-{code[5:]}"

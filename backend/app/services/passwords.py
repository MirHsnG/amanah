"""Argon2id over the client-derived auth key (SDS 5.1, INV-07).

The server never sees the password: the browser sends auth_key, an HKDF branch
of PBKDF2(password). We still hash it with Argon2id so a stolen database does
not let anyone log in by replaying the stored value.
"""

from __future__ import annotations

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1, hash_len=32, salt_len=16)
# A real hash of random bytes, so dummy_verify costs the same as a real check.
_DUMMY_HASH = _hasher.hash(b"\x00" * 32)


def hash_secret(secret: bytes) -> str:
    return _hasher.hash(secret)


def verify_secret(stored_hash: str, secret: bytes) -> bool:
    try:
        return _hasher.verify(stored_hash, secret)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def dummy_verify() -> None:
    """Spend the same time as a real verification (unknown email, INV-12)."""
    verify_secret(_DUMMY_HASH, b"\x01" * 32)

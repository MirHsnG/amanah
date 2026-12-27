"""Shared Pydantic types (NFR-SEC-05): strict, length-limited, extra fields rejected."""

from __future__ import annotations

import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints

from app.services.encoding import b64u_decode


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


def _b64u(max_len: int, exact_bytes: int | None = None) -> tuple[object, object]:
    """Constraints for a base64url (no padding) string, optionally exactly N bytes."""

    def check(value: str) -> str:
        raw = b64u_decode(value)
        if exact_bytes is not None and len(raw) != exact_bytes:
            raise ValueError(f"must decode to {exact_bytes} bytes")
        return value

    return (
        StringConstraints(min_length=1, max_length=max_len, pattern=r"^[A-Za-z0-9_-]+$"),
        AfterValidator(check),
    )


_c = _b64u
Iv = Annotated[str, *_c(16, 12)]
Salt16 = Annotated[str, *_c(22, 16)]
Key32 = Annotated[str, *_c(43, 32)]
Sha256B64 = Annotated[str, *_c(43, 32)]
Signature = Annotated[str, *_c(86, 64)]  # raw ECDSA P-256 r||s
Wrapped384 = Annotated[str, *_c(512, 384)]  # RSA-OAEP-3072 output
B64Ct = Annotated[str, *_c(4096)]
SpkiRsa = Annotated[str, *_c(800)]
SpkiEc = Annotated[str, *_c(200)]
B64Short = Annotated[str, *_c(128)]


class EncBlob(Strict):
    """{iv, ct}: AES-GCM output produced in the browser."""

    iv: Iv
    ct: B64Ct


_UUID4 = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


def _uuid4(value: str) -> str:
    if not _UUID4.fullmatch(value):
        raise ValueError("must be a lowercase UUIDv4")
    return value


Uuid4 = Annotated[str, StringConstraints(min_length=36, max_length=36), AfterValidator(_uuid4)]

_EMAIL = re.compile(r"^[^@\s]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,187}[A-Za-z0-9])?\.[A-Za-z]{2,}$")


def _email(value: str) -> str:
    value = value.strip().lower()
    if not _EMAIL.fullmatch(value):
        raise ValueError("not a valid email address")
    return value


Email = Annotated[str, StringConstraints(max_length=254), AfterValidator(_email)]
# Login and prelogin accept any text: a malformed email must get the same
# generic answer as an unknown one, not a validation error (INV-12).
LooseEmail = Annotated[
    str,
    StringConstraints(min_length=1, max_length=254),
    AfterValidator(lambda v: v.strip().lower()),
]
TotpCode = Annotated[str, StringConstraints(pattern=r"^\d{6}$")]
BackupCodeStr = Annotated[str, StringConstraints(min_length=10, max_length=14)]

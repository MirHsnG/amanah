"""Validation of user public keys (SDS 5.3): RSA-OAEP 3072 / e=65537, ECDSA P-256."""

from __future__ import annotations

from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.serialization import load_der_public_key

from app.services.encoding import b64u_decode


def check_public_enc_key(spki_b64u: str) -> None:
    key = load_der_public_key(b64u_decode(spki_b64u))
    if not isinstance(key, rsa.RSAPublicKey) or key.key_size != 3072:
        raise ValueError("encryption key must be RSA 3072")
    if key.public_numbers().e != 65537:
        raise ValueError("encryption key must use e=65537")


def check_public_sign_key(spki_b64u: str) -> None:
    key = load_der_public_key(b64u_decode(spki_b64u))
    if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(key.curve, ec.SECP256R1):
        raise ValueError("signing key must be ECDSA P-256")

"""Upload manifest signatures (SDS 5.6, FR-FILE-02, INV-06).

The server rebuilds the manifest from bytes it received itself and the
session user's id, so a client cannot claim someone else signed it.
"""

from __future__ import annotations

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from cryptography.hazmat.primitives.serialization import load_der_public_key

from app.services.encoding import b64u_decode, b64u_encode


def manifest(
    file_id: str, version_id: str, signer_id: str, content_sha256: bytes, meta_sha256: bytes
) -> bytes:
    lines = [
        "amanah/v1/manifest",
        file_id,
        version_id,
        signer_id,
        b64u_encode(content_sha256),
        b64u_encode(meta_sha256),
    ]
    return "\n".join(lines).encode()


def verify(public_sign_key_b64u: str, message: bytes, signature_b64u: str) -> bool:
    try:
        raw = b64u_decode(signature_b64u)
        if len(raw) != 64:
            return False
        # Web Crypto emits raw r||s; the cryptography library wants DER.
        der = encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big"))
        key = load_der_public_key(b64u_decode(public_sign_key_b64u))
        if not isinstance(key, ec.EllipticCurvePublicKey):
            return False
        key.verify(der, message, ec.ECDSA(hashes.SHA256()))
        return True
    except (InvalidSignature, ValueError):
        return False

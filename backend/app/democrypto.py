"""Python twin of the browser crypto formats (SDS 5), for the demo seed and tests.

The real app never runs this on behalf of a user: in production every one of
these steps happens in the user's browser. It exists so `amanah seed-demo` can
create files that the browser decrypts, and so tests can act as a client
(T-FMT checks the two implementations agree).
"""

from __future__ import annotations

import hashlib
import json
import os
import unicodedata
from dataclasses import dataclass, field
from typing import Any

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
from cryptography.hazmat.primitives.asymmetric.utils import (
    decode_dss_signature,
    encode_dss_signature,
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from app.services.encoding import b64u_decode, b64u_encode

ITERATIONS = 600_000
CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def pbkdf2(password: str, salt: bytes, iterations: int = ITERATIONS) -> bytes:
    pw = unicodedata.normalize("NFKC", password).encode()
    return PBKDF2HMAC(hashes.SHA256(), 32, salt, iterations).derive(pw)


def hkdf(ikm: bytes, info: str, length: int = 32) -> bytes:
    # Web Crypto HKDF with an empty salt == RFC 5869 with salt = HashLen zeros.
    return HKDF(hashes.SHA256(), length, salt=b"", info=info.encode()).derive(ikm)


def gcm_encrypt(key: bytes, plaintext: bytes, aad: str) -> tuple[bytes, bytes]:
    iv = os.urandom(12)
    return iv, AESGCM(key).encrypt(iv, plaintext, aad.encode())


def gcm_decrypt(key: bytes, iv: bytes, ct: bytes, aad: str) -> bytes:
    return AESGCM(key).decrypt(iv, ct, aad.encode())


def blob(key: bytes, plaintext: bytes, aad: str) -> dict[str, str]:
    iv, ct = gcm_encrypt(key, plaintext, aad)
    return {"iv": b64u_encode(iv), "ct": b64u_encode(ct)}


def open_blob(key: bytes, b: dict[str, str], aad: str) -> bytes:
    return gcm_decrypt(key, b64u_decode(b["iv"]), b64u_decode(b["ct"]), aad)


def derive_password(
    password: str, salt: bytes, iterations: int = ITERATIONS
) -> tuple[bytes, bytes]:
    """-> (auth_key, kek) per SDS 5.1."""
    master = pbkdf2(password, salt, iterations)
    return hkdf(master, "amanah/v1/auth"), hkdf(master, "amanah/v1/kek")


def derive_recovery(recovery: bytes) -> tuple[bytes, bytes]:
    return hkdf(recovery, "amanah/v1/recovery-auth"), hkdf(recovery, "amanah/v1/recovery-kek")


def crockford(data: bytes) -> str:
    bits = int.from_bytes(data, "big")
    n = (len(data) * 8 + 4) // 5
    bits <<= n * 5 - len(data) * 8
    return "".join(CROCKFORD[(bits >> (5 * (n - 1 - i))) & 31] for i in range(n))


def format_recovery(recovery: bytes) -> str:
    s = crockford(recovery)
    return " ".join(s[i : i + 4] for i in range(0, len(s), 4))


def sign_raw(priv: ec.EllipticCurvePrivateKey, data: bytes) -> bytes:
    der = priv.sign(data, ec.ECDSA(hashes.SHA256()))
    r, s = decode_dss_signature(der)
    return r.to_bytes(32, "big") + s.to_bytes(32, "big")


def raw_to_der(sig: bytes) -> bytes:
    if len(sig) != 64:  # only canonical raw r||s, no malleable variants
        raise ValueError("bad signature length")
    return encode_dss_signature(int.from_bytes(sig[:32], "big"), int.from_bytes(sig[32:], "big"))


def spki(key: rsa.RSAPublicKey | ec.EllipticCurvePublicKey) -> bytes:
    return key.public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )


def pkcs8(key: rsa.RSAPrivateKey | ec.EllipticCurvePrivateKey) -> bytes:
    return key.private_bytes(
        serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )


def wrap(pub: rsa.RSAPublicKey, key: bytes) -> bytes:
    return pub.encrypt(
        key, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)
    )


def unwrap(priv: rsa.RSAPrivateKey, wrapped: bytes) -> bytes:
    return priv.decrypt(
        wrapped,
        padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )


def manifest(
    file_id: str, version_id: str, signer_id: str, content_ct: bytes, meta_ct: bytes
) -> bytes:
    lines = [
        "amanah/v1/manifest",
        file_id,
        version_id,
        signer_id,
        b64u_encode(hashlib.sha256(content_ct).digest()),
        b64u_encode(hashlib.sha256(meta_ct).digest()),
    ]
    return "\n".join(lines).encode()


def fingerprint(spki_enc: bytes, spki_sign: bytes) -> str:
    h = hashlib.sha256(spki_enc + spki_sign).hexdigest().upper()[:40]
    return " ".join(h[i : i + 4] for i in range(0, 40, 4))


@dataclass
class ClientUser:
    """Everything a browser holds for one user after unlocking."""

    email: str
    name: str
    password: str
    enc: rsa.RSAPrivateKey
    sign: ec.EllipticCurvePrivateKey
    vault_key: bytes
    recovery: bytes
    salt: bytes
    iterations: int = ITERATIONS
    id: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def new(
        cls,
        email: str,
        name: str,
        password: str,
        *,
        iterations: int = ITERATIONS,
        enc: rsa.RSAPrivateKey | None = None,
    ) -> ClientUser:
        return cls(
            email=email,
            name=name,
            password=password,
            enc=enc or rsa.generate_private_key(public_exponent=65537, key_size=3072),
            sign=ec.generate_private_key(ec.SECP256R1()),
            vault_key=os.urandom(32),
            recovery=os.urandom(32),
            salt=os.urandom(16),
            iterations=iterations,
        )

    @property
    def spki_enc(self) -> bytes:
        return spki(self.enc.public_key())

    @property
    def spki_sign(self) -> bytes:
        return spki(self.sign.public_key())

    def kek_blobs(self, kek: bytes, suffix: str = "by_kek") -> dict[str, dict[str, str]]:
        return {
            f"priv_enc_{suffix}": blob(kek, pkcs8(self.enc), "amanah/v1/privkey/enc"),
            f"priv_sign_{suffix}": blob(kek, pkcs8(self.sign), "amanah/v1/privkey/sign"),
            f"vault_key_{suffix}": blob(kek, self.vault_key, "amanah/v1/privkey/vault"),
        }

    def auth_key(self) -> bytes:
        return derive_password(self.password, self.salt, self.iterations)[0]

    def register_body(self, password_score: int = 4) -> dict[str, Any]:
        auth_key, kek = derive_password(self.password, self.salt, self.iterations)
        rec_auth, rec_kek = derive_recovery(self.recovery)
        body: dict[str, Any] = {
            "name": self.name,
            "email": self.email,
            "salt": b64u_encode(self.salt),
            "iterations": self.iterations,
            "auth_key": b64u_encode(auth_key),
            "recovery_auth": b64u_encode(rec_auth),
            "public_enc_key": b64u_encode(self.spki_enc),
            "public_sign_key": b64u_encode(self.spki_sign),
            "password_score": password_score,
        }
        body.update(self.kek_blobs(kek))
        body.update(self.kek_blobs(rec_kek, "by_recovery"))
        return body


@dataclass
class EncryptedFile:
    file_id: str
    version_id: str
    file_key: bytes
    content_iv: bytes
    content_ct: bytes
    meta_iv: bytes
    meta_ct: bytes


def encrypt_file(
    data: bytes,
    name: str,
    mime: str,
    file_id: str,
    version_id: str,
    file_key: bytes | None = None,
) -> EncryptedFile:
    key = file_key or os.urandom(32)
    civ, cct = gcm_encrypt(key, data, f"amanah/v1/file/{file_id}/{version_id}")
    meta = json.dumps({"name": name, "type": mime, "size": len(data)}).encode()
    miv, mct = gcm_encrypt(key, meta, f"amanah/v1/meta/{file_id}/{version_id}")
    return EncryptedFile(file_id, version_id, key, civ, cct, miv, mct)


def upload_meta(
    user: ClientUser,
    ef: EncryptedFile,
    *,
    folder_id: str | None = None,
    classification: str = "internal",
) -> dict[str, Any]:
    """The JSON `meta` part of POST /api/files (SDS 9.4)."""
    if user.id is None:
        raise ValueError("user id unknown")
    sig = sign_raw(
        user.sign, manifest(ef.file_id, ef.version_id, user.id, ef.content_ct, ef.meta_ct)
    )
    return {
        "file_id": ef.file_id,
        "version_id": ef.version_id,
        "folder_id": folder_id,
        "classification": classification,
        "content_iv": b64u_encode(ef.content_iv),
        "meta_iv": b64u_encode(ef.meta_iv),
        "meta_ct": b64u_encode(ef.meta_ct),
        "wrapped_key": b64u_encode(wrap(user.enc.public_key(), ef.file_key)),
        "signature": b64u_encode(sig),
    }


def link_secrets(
    file_key: bytes, file_id: str, password: str | None = None
) -> tuple[bytes, dict[str, Any], str]:
    """-> (link_secret, POST /links body fields, access_token) per SDS 5.7."""
    secret = os.urandom(32)
    salt = os.urandom(16) if password else None
    pw_part = pbkdf2(password, salt) if password and salt else b""
    ikm = secret + pw_part
    link_key = hkdf(ikm, "amanah/v1/link-key")
    token = hkdf(ikm, "amanah/v1/link-access")
    iv, wrapped = gcm_encrypt(link_key, file_key, f"amanah/v1/link/{file_id}")
    body = {
        "wrapped_key": b64u_encode(wrapped),
        "wrap_iv": b64u_encode(iv),
        "link_salt": b64u_encode(salt) if salt else None,
        "has_password": bool(password),
        "access_hash": b64u_encode(hashlib.sha256(token).digest()),
    }
    return secret, body, b64u_encode(token)


def quick_access(file_key: bytes) -> tuple[str, str]:
    """-> (access_token, access_hash) for Quick Share."""
    token = hkdf(file_key, "amanah/v1/quick-access")
    return b64u_encode(token), b64u_encode(hashlib.sha256(token).digest())


# ---- Shamir's Secret Sharing over GF(2^8), AES polynomial 0x11B (SDS 5.8) ----


def _gf_mul(a: int, b: int) -> int:
    r = 0
    while b:
        if b & 1:
            r ^= a
        a <<= 1
        if a & 0x100:
            a ^= 0x11B
        b >>= 1
    return r


def _gf_inv(a: int) -> int:
    # a^254 = a^-1 in GF(2^8)
    r, base, e = 1, a, 254
    while e:
        if e & 1:
            r = _gf_mul(r, base)
        base = _gf_mul(base, base)
        e >>= 1
    return r


def shamir_split(secret: bytes, n: int = 3) -> list[tuple[int, bytes]]:
    """Threshold 2: f(x) = s + a*x per byte, shares at x = 1..n."""
    coeffs = os.urandom(len(secret))
    shares = []
    for x in range(1, n + 1):
        shares.append((x, bytes(s ^ _gf_mul(a, x) for s, a in zip(secret, coeffs, strict=True))))
    return shares


def shamir_combine(shares: list[tuple[int, bytes]]) -> bytes:
    (x1, y1), (x2, y2) = shares[:2]
    # Lagrange at 0: l1 = x2/(x1^x2), l2 = x1/(x1^x2)
    d = _gf_inv(x1 ^ x2)
    l1, l2 = _gf_mul(x2, d), _gf_mul(x1, d)
    return bytes(_gf_mul(a, l1) ^ _gf_mul(b, l2) for a, b in zip(y1, y2, strict=True))


def encode_share(x: int, y: bytes) -> bytes:
    return bytes([x]) + y

"""T-FMT: the Python twin reproduces the committed SDS 5 known-answer vectors.

The same file is checked by Vitest against the browser crypto
(frontend/src/crypto/__tests__/vectors.test.ts), so both must agree.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from cryptography.hazmat.primitives.serialization import load_der_private_key

from app import democrypto as dc
from app.services import signatures
from app.services.encoding import b64u_decode, b64u_encode

V = json.loads((Path(__file__).parent / "fixtures" / "vectors.json").read_text(encoding="utf-8"))
IN, E, P = V["inputs"], V["expected"], V["python_made"]


@pytest.mark.covers("T-FMT", "FR-AUTH-01", "INV-07")
def test_password_and_recovery_derivation() -> None:
    auth_key, kek = dc.derive_password(IN["password"], b64u_decode(IN["salt"]), IN["iterations"])
    assert b64u_encode(auth_key) == E["auth_key"]
    assert dc.open_blob(kek, P["vault_blob_under_kek"], "amanah/v1/privkey/vault")
    rec_auth, rec_kek = dc.derive_recovery(b64u_decode(IN["recovery"]))
    assert b64u_encode(rec_auth) == E["recovery_auth"]
    assert dc.format_recovery(b64u_decode(IN["recovery"])) == E["recovery_formatted"]
    assert dc.open_blob(rec_kek, P["rec_kek_check"], "amanah/v1/privkey/enc") == b"recovery-ok"


@pytest.mark.covers("T-FMT", "FR-FILE-02", "FR-KEY-05")
def test_manifest_signature_fingerprint() -> None:
    ct, mct = b64u_decode(P["content_ct"]), b64u_decode(P["meta_ct"])
    m = dc.manifest(IN["file_id"], IN["version_id"], IN["signer_id"], ct, mct)
    assert m.decode() == E["manifest"]
    assert signatures.verify(P["spki_sign"], m, P["signature"])
    fp = dc.fingerprint(b64u_decode(P["spki_enc"]), b64u_decode(P["spki_sign"]))
    assert fp == E["fingerprint"]


@pytest.mark.covers("T-FMT", "FR-SHR-02", "INV-02")
def test_file_and_wrap() -> None:
    key = b64u_decode(IN["file_key"])
    enc = load_der_private_key(b64u_decode(P["pkcs8_enc"]), None)
    assert dc.unwrap(enc, b64u_decode(P["wrapped_key"])) == key  # type: ignore[arg-type]
    pt = dc.gcm_decrypt(key, b64u_decode(P["content_iv"]), b64u_decode(P["content_ct"]),
                        f"amanah/v1/file/{IN['file_id']}/{IN['version_id']}")  # fmt: skip
    assert pt == b"known answer content"


@pytest.mark.covers("T-FMT", "FR-LNK-02", "FR-LNK-06")
def test_link_and_quick_tokens() -> None:
    ikm = b64u_decode(IN["link_secret"]) + dc.pbkdf2(
        IN["link_password"], b64u_decode(IN["link_salt"])
    )
    assert b64u_encode(dc.hkdf(ikm, "amanah/v1/link-access")) == E["link_access_token"]
    lk = dc.hkdf(ikm, "amanah/v1/link-key")
    fk = dc.gcm_decrypt(
        lk,
        b64u_decode(P["link_wrap_iv"]),
        b64u_decode(P["link_wrapped"]),
        f"amanah/v1/link/{IN['file_id']}",
    )
    assert fk == b64u_decode(IN["file_key"])
    assert dc.quick_access(fk) == (E["quick_access_token"], E["quick_access_hash"])

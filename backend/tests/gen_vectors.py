"""Generate tests/fixtures/vectors.json: known-answer vectors for SDS 5 (T-FMT).

Run once (`uv run python -m tests.gen_vectors`); the JSON is committed and checked
by both pytest (Python twin) and Vitest (browser crypto), so the two
implementations cannot drift apart. All inputs are synthetic test values.
"""

from __future__ import annotations

import json
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric import ec, rsa

from app import democrypto as dc
from app.services.encoding import b64u_encode

OUT = Path(__file__).parent / "fixtures" / "vectors.json"
PASSWORD = "Ωmega ﬁle pass 2026"  # NFKC changes both the Ohm sign and the ligature
SALT = bytes(range(16))
RECOVERY = bytes(range(100, 132))
LINK_SECRET = bytes(range(200, 232))
LINK_SALT = bytes(range(50, 66))
FILE_KEY = bytes(range(32, 64))
FILE_ID = "11111111-2222-4333-8444-555555555555"
VERSION_ID = "66666666-7777-4888-9999-aaaaaaaaaaaa"
SIGNER_ID = "bbbbbbbb-cccc-4ddd-aeee-ffffffffffff"
ITER = 600_000


def main() -> None:
    auth_key, kek = dc.derive_password(PASSWORD, SALT, ITER)
    rec_auth, rec_kek = dc.derive_recovery(RECOVERY)
    enc = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    sign = ec.generate_private_key(ec.SECP256R1())
    ef = dc.encrypt_file(
        b"known answer content", "vector.txt", "text/plain", FILE_ID, VERSION_ID, FILE_KEY
    )
    manifest = dc.manifest(FILE_ID, VERSION_ID, SIGNER_ID, ef.content_ct, ef.meta_ct)
    link_ikm = LINK_SECRET + dc.pbkdf2("link pass", LINK_SALT)
    link_key = dc.hkdf(link_ikm, "amanah/v1/link-key")
    link_iv, link_wrapped = dc.gcm_encrypt(link_key, FILE_KEY, f"amanah/v1/link/{FILE_ID}")
    quick_token, quick_hash = dc.quick_access(FILE_KEY)
    priv_blob = dc.blob(kek, b"vault-key-material-32-bytes-long", "amanah/v1/privkey/vault")
    v = {
        "inputs": {
            "password": PASSWORD, "salt": b64u_encode(SALT), "iterations": ITER,
            "recovery": b64u_encode(RECOVERY), "link_secret": b64u_encode(LINK_SECRET),
            "link_salt": b64u_encode(LINK_SALT), "link_password": "link pass",
            "file_key": b64u_encode(FILE_KEY), "file_id": FILE_ID, "version_id": VERSION_ID,
            "signer_id": SIGNER_ID,
        },
        "expected": {
            "auth_key": b64u_encode(auth_key),
            "recovery_auth": b64u_encode(rec_auth),
            "recovery_formatted": dc.format_recovery(RECOVERY),
            "fingerprint": dc.fingerprint(dc.spki(enc.public_key()), dc.spki(sign.public_key())),
            "manifest": manifest.decode(),
            "link_access_token": b64u_encode(dc.hkdf(link_ikm, "amanah/v1/link-access")),
            "quick_access_token": quick_token,
            "quick_access_hash": quick_hash,
        },
        "python_made": {
            "spki_enc": b64u_encode(dc.spki(enc.public_key())),
            "spki_sign": b64u_encode(dc.spki(sign.public_key())),
            "pkcs8_enc": b64u_encode(dc.pkcs8(enc)),
            "content_iv": b64u_encode(ef.content_iv), "content_ct": b64u_encode(ef.content_ct),
            "meta_iv": b64u_encode(ef.meta_iv), "meta_ct": b64u_encode(ef.meta_ct),
            "signature": b64u_encode(dc.sign_raw(sign, manifest)),
            "wrapped_key": b64u_encode(dc.wrap(enc.public_key(), FILE_KEY)),
            "link_wrap_iv": b64u_encode(link_iv), "link_wrapped": b64u_encode(link_wrapped),
            "vault_blob_under_kek": priv_blob,
            "rec_kek_check": dc.blob(rec_kek, b"recovery-ok", "amanah/v1/privkey/enc"),
        },
    }  # fmt: skip
    OUT.write_text(json.dumps(v, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

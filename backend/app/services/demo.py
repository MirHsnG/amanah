"""Demo mode only: seed synthetic users and files (SDS 10, INV-15).

All users are @amanah.test. Passwords and TOTP secrets are random per seed and
written to data/demo-credentials.txt (git-ignored), never to the source tree.
File crypto uses the Python twin of the browser formats (app/democrypto.py),
so the browser can open everything normally.
"""

from __future__ import annotations

import json
import secrets
import uuid
import zlib
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app import democrypto as dc
from app.config import Settings
from app.models import File, FileKey, FileVersion, Folder, User
from app.models.base import utcnow
from app.services import audit, passwords, signin, storage, totp
from app.services.audit import SYSTEM
from app.services.encoding import b64u_encode

DEMO_USERS = [
    ("admin", "Amira Admin", "admin"),
    ("alice", "Alice Rahman", "user"),
    ("bob", "Bob Okafor", "user"),
    ("carol", "Carol Lindqvist", "user"),
    ("mallory", "Mallory Grey", "user"),
    ("victim", "Victor Stone", "user"),
]
WORDS = [
    "amber",
    "anchor",
    "apple",
    "arrow",
    "aspen",
    "basil",
    "birch",
    "cedar",
    "cobalt",
    "comet",
    "coral",
    "delta",
    "ember",
    "falcon",
    "fern",
    "garnet",
    "harbor",
    "indigo",
    "jasper",
    "lantern",
    "maple",
    "meadow",
    "nickel",
    "olive",
    "opal",
    "orbit",
    "pepper",
    "quartz",
    "raven",
    "river",
    "saffron",
    "silver",
    "spruce",
    "summit",
    "tidal",
    "topaz",
    "velvet",
    "willow",
]


def state_path(settings: Settings) -> Path:
    return settings.data_dir / "demo-state.json"


def creds_path(settings: Settings) -> Path:
    return settings.data_dir / "demo-credentials.txt"


def load_state(settings: Settings) -> dict[str, Any]:
    p = state_path(settings)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def save_state(settings: Settings, state: dict[str, Any]) -> None:
    state_path(settings).write_text(json.dumps(state, indent=2), encoding="utf-8")


def _password() -> str:
    return "-".join(secrets.choice(WORDS) for _ in range(3)) + f"-{secrets.randbelow(90) + 10}"


def create_user(
    db: Session, settings: Settings, cu: dc.ClientUser, role: str, *, activate: bool
) -> tuple[User, str, list[str]]:
    """Register like a browser would. With activate=True a freshly generated TOTP
    code is verified first, so the account is only active with working 2FA (INV-08)."""
    body = cu.register_body()
    secret = totp.new_secret()
    u = User(
        email=cu.email, name=cu.name, role=role, status="pending_2fa",
        kdf_salt=body["salt"], kdf_iterations=cu.iterations,
        auth_hash=passwords.hash_secret(dc.derive_password(cu.password, cu.salt, cu.iterations)[0]),
        recovery_auth_hash=passwords.hash_secret(dc.derive_recovery(cu.recovery)[0]),
        public_enc_key=body["public_enc_key"], public_sign_key=body["public_sign_key"],
        priv_enc_by_kek=body["priv_enc_by_kek"], priv_sign_by_kek=body["priv_sign_by_kek"],
        vault_key_by_kek=body["vault_key_by_kek"],
        priv_enc_by_recovery=body["priv_enc_by_recovery"],
        priv_sign_by_recovery=body["priv_sign_by_recovery"],
        vault_key_by_recovery=body["vault_key_by_recovery"],
        totp_secret_enc=totp.encrypt_secret(settings, secret), password_score=4, settings={},
    )  # fmt: skip
    db.add(u)
    db.flush()
    cu.id = u.id
    codes: list[str] = []
    if activate:
        import pyotp

        if not signin.check_totp(settings, u, pyotp.TOTP(secret).now()):
            raise RuntimeError("TOTP self-check failed")
        u.status = "active"
        u.activated_at = utcnow()
        u.recovery_confirmed = True
        codes = signin.issue_backup_codes(db, settings, u)
    return u, secret, codes


def tiny_pdf(title: str, lines: list[str]) -> bytes:
    """A small valid one-page PDF with synthetic text and an Info dictionary."""
    text = "BT /F1 18 Tf 72 740 Td (" + title + ") Tj ET\n"
    y = 710
    for line in lines:
        text += f"BT /F1 12 Tf 72 {y} Td ({line}) Tj ET\n"
        y -= 18
    stream = text.encode("latin-1")
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"endstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Title (" + title.encode() + b") /Author (Demo Author) /Producer (Amanah seed) >>",
    ]
    out = b"%PDF-1.4\n"
    offsets = []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R /Info 6 0 R >>\n".encode()
    out += f"startxref\n{xref}\n%%EOF\n".encode()
    return out


def tiny_png(w: int = 64, h: int = 64) -> bytes:
    """A gradient PNG (synthetic image, no camera metadata)."""
    import struct

    raw = b"".join(
        b"\x00" + b"".join(bytes((x * 4 % 256, y * 4 % 256, 200)) for x in range(w))
        for y in range(h)
    )

    def chunk(t: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t + data))

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


def add_file(
    db: Session,
    settings: Settings,
    owner: dc.ClientUser,
    data: bytes,
    name: str,
    mime: str,
    *,
    classification: str = "internal",
    folder_id: str | None = None,
) -> tuple[File, FileVersion, dc.EncryptedFile]:
    assert owner.id is not None  # noqa: S101
    ef = dc.encrypt_file(data, name, mime, str(uuid.uuid4()), str(uuid.uuid4()))
    meta = dc.upload_meta(owner, ef, folder_id=folder_id, classification=classification)
    stored = storage.write_bytes(settings, ef.content_ct)
    f = File(
        id=ef.file_id, owner_id=owner.id, folder_id=folder_id, classification=classification,
        key_epoch=1, current_version_id=ef.version_id,
    )  # fmt: skip
    db.add(f)
    db.flush()
    import hashlib

    v = FileVersion(
        id=ef.version_id, file_id=f.id, version_no=1, uploader_id=owner.id, signer_id=owner.id,
        content_iv=meta["content_iv"], meta_iv=meta["meta_iv"], meta_ct=meta["meta_ct"],
        blob_path=stored.rel_path, blob_size=stored.size, content_sha256=b64u_encode(stored.sha256),
        meta_sha256=b64u_encode(hashlib.sha256(ef.meta_ct).digest()), signature=meta["signature"],
    )  # fmt: skip
    db.add(v)
    db.add(
        FileKey(
            file_id=f.id, user_id=owner.id, key_epoch=1, wrapped_key=meta["wrapped_key"],
            role="owner", granted_by=owner.id,
        )
    )  # fmt: skip
    return f, v, ef


def share(
    db: Session, f: File, ef: dc.EncryptedFile, owner: dc.ClientUser, to: dc.ClientUser, role: str
) -> None:
    db.add(
        FileKey(
            file_id=f.id, user_id=to.id, key_epoch=f.key_epoch,
            wrapped_key=b64u_encode(dc.wrap(to.enc.public_key(), ef.file_key)), role=role,
            granted_by=owner.id,
        )
    )  # fmt: skip


def seed(db: Session, settings: Settings) -> dict[str, Any]:
    users: dict[str, dc.ClientUser] = {}
    lines = [
        "# Amanah demo credentials (synthetic accounts, demo mode only). Never commit.",
        "# TOTP: scan the secret into an authenticator, or run `uv run amanah demo-totp <user>`.",
        "",
    ]
    for key, name, role in DEMO_USERS:
        cu = dc.ClientUser.new(f"{key}@amanah.test", name, _password())
        _, secret, codes = create_user(db, settings, cu, role, activate=True)
        users[key] = cu
        lines += [
            f"[{key}]",
            f"email    = {cu.email}",
            f"password = {cu.password}",
            f"totp     = {secret}",
            f"recovery = {dc.format_recovery(cu.recovery)}",
            f"backup   = {', '.join(codes[:3])}",
            "",
        ]
    alice, bob = users["alice"], users["bob"]
    folder_id = str(uuid.uuid4())
    assert alice.id is not None  # noqa: S101
    db.add(
        Folder(
            id=folder_id, owner_id=alice.id,
            name_ct=dc.blob(alice.vault_key, b"Projects", f"amanah/v1/folder/{folder_id}"),
        )
    )  # fmt: skip
    db.flush()
    report_pdf = tiny_pdf(
        "Quarterly Report Q3 (synthetic)",
        ["Revenue figures are invented for the demo.", "Prepared for the Amanah presentation."],
    )
    report, _, ef_report = add_file(
        db, settings, alice, report_pdf, "Quarterly-Report.pdf", "application/pdf",
        classification="confidential", folder_id=folder_id,
    )  # fmt: skip
    share(db, report, ef_report, alice, bob, "viewer")
    _, _, _ = add_file(db, settings, alice, tiny_png(), "team-photo.png", "image/png")
    notes = b"Meeting notes (synthetic)\n- Ship the demo\n- Rotate keys after revoking\n"
    add_file(db, settings, alice, notes, "meeting-notes.txt", "text/plain")
    lab_text = b"Lab target: this file is used by the Attack Lab tampering demos.\n"
    lab, lab_v, ef_lab = add_file(db, settings, alice, lab_text, "Lab-Target.txt", "text/plain")
    share(db, lab, ef_lab, alice, bob, "viewer")
    # Pre-compute a signature by mallory over the lab manifest, for the
    # "forged sender" attack (a server cannot forge one on its own).
    forged = dc.sign_raw(
        users["mallory"].sign,
        dc.manifest(lab.id, lab_v.id, alice.id, ef_lab.content_ct, ef_lab.meta_ct),
    )
    state = {
        "users": {k: v.id for k, v in users.items()},
        "lab_file_id": lab.id,
        "lab_version_id": lab_v.id,
        "lab_blob_path": lab_v.blob_path,
        "lab_signature": lab_v.signature,
        "forged_signature": b64u_encode(forged),
        "report_file_id": report.id,
    }
    audit.append(db, settings, SYSTEM, "lab_action", details={"action": "seed_demo"})
    db.commit()
    creds_path(settings).write_text("\n".join(lines), encoding="utf-8")
    save_state(settings, state)
    return state

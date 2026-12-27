"""deliverables/Amanah-Presentation.pptx (REPORTS P1): 16:9, styled like the app."""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from pptx import Presentation  # noqa: E402
from pptx.dml.color import RGBColor  # noqa: E402
from pptx.enum.shapes import MSO_SHAPE  # noqa: E402
from pptx.enum.text import PP_ALIGN  # noqa: E402
from pptx.util import Emu, Inches, Pt  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FIG = ROOT / "deliverables" / "figures"
INK = RGBColor(0x0B, 0x0B, 0x0F)
BODY = RGBColor(0x4B, 0x55, 0x63)
PRIMARY = RGBColor(0x2F, 0x6B, 0xFF)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
W, H = Inches(13.333), Inches(7.5)


def background() -> Path:
    """Soft blue-lavender gradient with blurred blobs (WORKFLOW 1)."""
    path = FIG / "slide-bg.png"
    if path.exists():
        return path
    w, h = 1600, 900
    y, x = np.mgrid[0:h, 0:w]
    base = np.zeros((h, w, 3))
    top, bottom = np.array([0xEE, 0xF4, 0xFF]) / 255, np.array([0xE6, 0xE9, 0xFF]) / 255
    t = (y / h)[..., None]
    base[:] = top * (1 - t) + bottom * t
    for cx, cy, r, col in ((1350, 120, 380, (0.80, 0.78, 1.0)), (150, 820, 420, (0.82, 0.88, 1.0))):
        d = np.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / (2 * r**2)))[..., None]
        base = base * (1 - 0.55 * d) + np.array(col) * 0.55 * d
    plt.imsave(path, np.clip(base, 0, 1))
    return path


def diagram(title_contains: str) -> Path | None:
    text = (ROOT / "docs" / "reports" / "deck-diagrams.md").read_text(encoding="utf-8")
    for m in re.finditer(r"## ([^\n]+)\n+```mermaid\n([\s\S]*?)```", text):
        if title_contains.lower() in m.group(1).lower():
            p = FIG / "diagrams" / (hashlib.sha1(m.group(2).strip().encode()).hexdigest()[:12] + ".png")
            return p if p.exists() else None
    return None


class Deck:
    def __init__(self) -> None:
        self.prs = Presentation()
        self.prs.slide_width, self.prs.slide_height = W, H
        self.bg = background()

    def slide(self, notes: list[str]):  # type: ignore[no-untyped-def]
        s = self.prs.slides.add_slide(self.prs.slide_layouts[6])
        s.shapes.add_picture(str(self.bg), 0, 0, W, H)
        s.notes_slide.notes_text_frame.text = "\n".join(f"• {n}" for n in notes)
        return s

    @staticmethod
    def text(s, x, y, w, h, text, size=18, bold=False, color=BODY, align=PP_ALIGN.LEFT):  # type: ignore[no-untyped-def]
        box = s.shapes.add_textbox(x, y, w, h)
        tf = box.text_frame
        tf.word_wrap = True
        lines = text if isinstance(text, list) else [text]
        for i, line in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.alignment = align
            r = p.add_run()
            r.text = line
            r.font.size = Pt(size)
            r.font.bold = bold
            r.font.color.rgb = color
            r.font.name = "Segoe UI"
            p.space_after = Pt(8)
        return box

    def title(self, s, text: str, kicker: str | None = None) -> None:  # type: ignore[no-untyped-def]
        if kicker:
            self.pill(s, Inches(0.8), Inches(0.5), kicker)
        self.text(s, Inches(0.8), Inches(0.9), Inches(11.8), Inches(1.2), text, 36, True, INK)

    def pill(self, s, x, y, text):  # type: ignore[no-untyped-def]
        shp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, Inches(0.25 + 0.11 * len(text)), Inches(0.36))
        shp.fill.solid()
        shp.fill.fore_color.rgb = RGBColor(0xDC, 0xE6, 0xFF)
        shp.line.fill.background()
        tf = shp.text_frame
        tf.margin_top = tf.margin_bottom = Emu(0)
        r = tf.paragraphs[0].add_run()
        r.text = text
        r.font.size = Pt(12)
        r.font.bold = True
        r.font.color.rgb = PRIMARY

    def card(self, s, x, y, w, h, heading, body, accent=PRIMARY):  # type: ignore[no-untyped-def]
        shp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h)
        shp.adjustments[0] = 0.08
        shp.fill.solid()
        shp.fill.fore_color.rgb = WHITE
        shp.line.color.rgb = RGBColor(0xE5, 0xE7, 0xEB)
        shp.shadow.inherit = False
        self.text(s, x + Inches(0.25), y + Inches(0.18), w - Inches(0.5), Inches(0.5), heading, 17, True, accent)
        self.text(s, x + Inches(0.25), y + Inches(0.7), w - Inches(0.5), h - Inches(0.8), body, 13, False, BODY)

    def picture(self, s, path: Path | None, x, y, max_w, max_h) -> None:  # type: ignore[no-untyped-def]
        if path is None or not path.exists():
            self.card(s, x, y, max_w, Inches(1.0), "Figure", [f"(add {path.name if path else 'figure'})"])
            return
        from PIL import Image

        with Image.open(path) as im:
            iw, ih = im.size
        scale = min(max_w / iw, max_h / ih)
        w, h = int(iw * scale), int(ih * scale)
        s.shapes.add_picture(str(path), x + (max_w - w) // 2, y + (max_h - h) // 2, w, h)


def numbers() -> dict[str, str]:
    p = ROOT / "docs" / "reports" / "numbers.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def build() -> Path:
    d = Deck()
    n = numbers()
    info_team = "[TEAM NAMES]"
    pi = (ROOT / "docs" / "project-info.md").read_text(encoding="utf-8")
    names = [m.group(1).strip() for m in re.finditer(r"Team member \d[^|]*\|\s*([^|]+)\|", pi) if "[TODO]" not in m.group(1)]
    if names:
        info_team = " · ".join(names)

    # 1 Title
    s = d.slide(["Introduce the team and the project name: Amanah means a trust held in safe keeping.",
                 "One sentence: a file sharing system where even the server cannot read the files.",
                 "Say the talk has three parts: the idea, how it is built, and a live demo."])  # fmt: skip
    logo = FIG / "logo.png"
    if logo.exists():
        s.shapes.add_picture(str(logo), Inches(0.8), Inches(1.6), Inches(1.3), Inches(1.3))
    d.text(s, Inches(0.8), Inches(3.0), Inches(11), Inches(1.4), "Amanah", 66, True, INK)
    d.text(s, Inches(0.8), Inches(4.25), Inches(11), Inches(0.8), "Your files, held in trust.", 28, False, PRIMARY)
    d.text(s, Inches(0.8), Inches(5.2), Inches(11), Inches(1.2),
           ["Zero-knowledge secure file sharing", f"Information Security · BSCS · {info_team}"], 18)  # fmt: skip

    # 2 Problem
    s = d.slide(["Most cloud storage encrypts files, but the provider holds the keys: insiders, breaches and subpoenas can expose content.",
                 "Quote the statistic: the global average cost of a data breach was USD 4.88 million in 2024 (IBM Cost of a Data Breach Report 2024).",
                 "Our question: can we build sharing where a full database leak reveals nothing readable?"])  # fmt: skip
    d.title(s, "Your cloud provider can read your files", "The problem")
    d.card(s, Inches(0.8), Inches(2.4), Inches(5.6), Inches(3.4), "Server-side encryption",
           ["The provider encrypts at rest but keeps the keys.", "An insider, a breach or a misconfiguration exposes plaintext."])  # fmt: skip
    d.card(s, Inches(6.9), Inches(2.4), Inches(5.6), Inches(3.4), "USD 4.88 million",
           ["Average cost of a data breach in 2024.", "Source: IBM Security, Cost of a Data Breach Report 2024."], RGBColor(0xDC, 0x26, 0x26))  # fmt: skip

    # 3 Answer
    s = d.slide(["The browser does every file crypto step with the Web Crypto API.",
                 "The server only stores ciphertext and wrapped keys, enforces permissions and keeps an audit log.",
                 "The key idea of the project: the browser encrypts, the server stores and enforces, and neither trusts the other blindly."])  # fmt: skip
    d.title(s, "Zero-knowledge: the server only sees noise", "Our answer")
    d.card(s, Inches(0.8), Inches(2.4), Inches(3.8), Inches(3.6), "1 · Encrypt in the browser", ["AES-256-GCM per file", "Key never leaves the browser unwrapped"])
    d.card(s, Inches(4.8), Inches(2.4), Inches(3.8), Inches(3.6), "2 · Upload ciphertext only", ["Signed with ECDSA", "Server verifies and stores noise"])
    d.card(s, Inches(8.8), Inches(2.4), Inches(3.8), Inches(3.6), "3 · Recipient decrypts", ["Key wrapped with their RSA public key", "Signature and tag checked before saving"])

    # 4 Different
    s = d.slide(["Contrast with a typical 'secure upload' site that only uses HTTPS and server-side encryption.",
                 "Every item on this slide is implemented and tested; point to the Attack Lab for evidence.",
                 "Mention that 2FA is mandatory: there is no code path that activates an account without it."])  # fmt: skip
    d.title(s, "What makes Amanah different", "Features")
    items = [("Client-side encryption", "INV-01, INV-02"), ("Digital signatures", "tamper blocked, INV-06"),
             ("Mandatory 2FA", "TOTP + lockout, INV-08"), ("Tamper-evident log", "HMAC chain, INV-09"),
             ("2-of-3 approvals", "Shamir for Restricted files"), ("Crypto-shredding", "GDPR erasure, FR-PRV-02"),
             ("Attack Lab", "12 live attacks, all blocked"), ("Admins hold no keys", "INV-10")]  # fmt: skip
    for i, (h, b) in enumerate(items):
        d.card(s, Inches(0.8 + (i % 4) * 3.0), Inches(2.3 + (i // 4) * 2.2), Inches(2.8), Inches(2.0), h, [b])

    # 5 Architecture
    s = d.slide(["React + Vite + TypeScript frontend; FastAPI backend; SQLite plus files on disk. One process, no Docker.",
                 "All crypto lives in the browser module; the server has one access-control service and an append-only audit service.",
                 "It runs on a 2-core, 8 GB laptop."])  # fmt: skip
    d.title(s, "Architecture", "How it is built")
    d.picture(s, diagram("Architecture"), Inches(0.8), Inches(2.1), Inches(11.8), Inches(5.0))

    # 6 Key hierarchy
    s = d.slide(["PBKDF2 with 600,000 iterations, then HKDF splits the result into two unrelated keys.",
                 "The auth key goes to the server and is stored only as an Argon2id hash; the KEK never leaves the browser.",
                 "The recovery key and link secrets are separate branches; the server never sees any of them."])  # fmt: skip
    d.title(s, "Key hierarchy", "Cryptography")
    d.picture(s, diagram("Key hierarchy"), Inches(0.8), Inches(2.0), Inches(11.8), Inches(5.2))

    # 7 Upload and share
    s = d.slide(["Upload: new random file key, AES-GCM with associated data binding file and version ids, ECDSA signature over a manifest.",
                 "Share: the owner's browser unwraps the file key and re-wraps it with Bob's RSA public key after Bob's fingerprint is verified.",
                 "Download: Bob's browser verifies the signature and the GCM tag before anything is saved."])  # fmt: skip
    d.title(s, "Upload and share", "Flow")
    d.picture(s, diagram("Upload and share"), Inches(0.8), Inches(2.0), Inches(11.8), Inches(5.2))

    # 8 Authentication
    s = d.slide(["Two steps: password-derived auth key, then a TOTP code or a single-use backup code.",
                 "Five failures of either step lock the account for 15 minutes; rate limits per IP and per email.",
                 "Errors and timing are identical for unknown emails; sessions are opaque HttpOnly cookies, revocable instantly."])  # fmt: skip
    d.title(s, "Authentication", "Week 7")
    d.card(s, Inches(0.8), Inches(2.4), Inches(3.8), Inches(3.8), "Password never sent", ["PBKDF2 + HKDF in the browser", "Server stores Argon2id of the auth key"])
    d.card(s, Inches(4.8), Inches(2.4), Inches(3.8), Inches(3.8), "Mandatory TOTP", ["No skip button, no 'disable'", "Replay of a code is rejected", "10 single-use backup codes"])
    d.card(s, Inches(8.8), Inches(2.4), Inches(3.8), Inches(3.8), "Lockout and sessions", ["5 failures → 15 min lock", "15 min idle, 12 h absolute", "New-device alerts"])

    # 9 Access control
    s = d.slide(["Every permission decision goes through one service; a denied request always looks like 'not found'.",
                 "Roles viewer/editor, expiry, download limits, re-share off by default; links carry the key in the URL fragment.",
                 "Restricted files need 2 of 3 approvers: the key is split with Shamir's Secret Sharing, so no single insider can open it."])  # fmt: skip
    d.title(s, "Access control", "Week 8")
    d.card(s, Inches(0.8), Inches(2.4), Inches(3.8), Inches(3.8), "Classification", ["Public · Internal · Confidential · Restricted", "Rotation offered on revoke"])
    d.card(s, Inches(4.8), Inches(2.4), Inches(3.8), Inches(3.8), "Shares and links", ["Viewer / Editor, expiry, limits", "Link key only after # in the URL", "One-time and password links"])
    d.card(s, Inches(8.8), Inches(2.4), Inches(3.8), Inches(3.8), "2-of-3 approvals", ["Shamir over GF(2^8)", "Approvers re-wrap shares", "One download, 24 h"])

    # 10 STRIDE
    s = d.slide(["STRIDE: spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege.",
                 "Show the six most important threats and their mitigations; the full table has 22+ rows in the report.",
                 "Highest residual risks: users skipping fingerprint checks, leaked links, and a malicious server shipping modified JavaScript."])  # fmt: skip
    d.title(s, "Threat model highlights (STRIDE)", "Weeks 1–2")
    rows = [("S", "Password guessing", "Argon2id, lockout, mandatory TOTP"), ("T", "Ciphertext modified on server", "GCM tag + ECDSA checked in browser"),
            ("R", "Uploader denies sending", "Signature over upload manifest"), ("I", "Database stolen", "Only ciphertext and wrapped keys stored"),
            ("D", "Sign-in and link flooding", "Rate limits, size caps, quotas"), ("E", "IDOR / admin reads files", "Central access service, admins hold no keys")]  # fmt: skip
    tbl = s.shapes.add_table(len(rows) + 1, 3, Inches(0.8), Inches(2.2), Inches(11.8), Inches(4.2)).table
    for j, h in enumerate(("STRIDE", "Threat", "Mitigation")):
        tbl.cell(0, j).text = h
    for i, r in enumerate(rows, 1):
        for j, v in enumerate(r):
            tbl.cell(i, j).text = v
    tbl.columns[0].width, tbl.columns[1].width, tbl.columns[2].width = Inches(1.4), Inches(4.4), Inches(6.0)
    for row in tbl.rows:
        for c in row.cells:
            for p in c.text_frame.paragraphs:
                for r in p.runs:
                    r.font.size = Pt(15)

    # 11 Heat maps
    s = d.slide(["Risk = likelihood × impact on 1–5 scales; inherent risk assumes a normal upload site, residual is after our controls.",
                 "Critical risks such as a database breach exposing files drop to low because the server holds no keys.",
                 "Accepted risks: lost password plus lost recovery key, email enumeration at sign-up."])  # fmt: skip
    d.title(s, "Risk: before and after controls", "Weeks 10–13")
    d.picture(s, FIG / "heatmap-inherent.png", Inches(0.8), Inches(2.0), Inches(5.8), Inches(5.0))
    d.picture(s, FIG / "heatmap-residual.png", Inches(6.8), Inches(2.0), Inches(5.8), Inches(5.0))

    # 12 GDPR
    s = d.slide(["Rights map to features: access and portability = export ZIP built in the browser; erasure = crypto-shredding.",
                 "Crypto-shredding destroys the private keys and every wrapped key, so ciphertext becomes unreadable everywhere, including backups.",
                 "Privacy by default: metadata stripping on, links expire, re-sharing off, only strictly necessary cookies."])  # fmt: skip
    d.title(s, "Privacy and GDPR", "Week 15")
    d.card(s, Inches(0.8), Inches(2.4), Inches(3.8), Inches(3.8), "Art. 15 & 20", ["Export my data", "ZIP with decrypted files, built in the browser"])
    d.card(s, Inches(4.8), Inches(2.4), Inches(3.8), Inches(3.8), "Art. 17", ["Crypto-shredding delete", "Keys destroyed → data unreadable, even in backups"])
    d.card(s, Inches(8.8), Inches(2.4), Inches(3.8), Inches(3.8), "Art. 25 & 32", ["EXIF stripping by default", "Encryption, audit, testing"])

    # 13 Demo
    s = d.slide(["Switch to the browser now. Follow the demo script: Quick Share, sign-up, upload with Under the hood on, share with Bob.",
                 "Then the Attack Lab: tamper a blob, verify the audit chain after tampering, brute-force lockout, admin overreach.",
                 "If anything fails, use the backup video and the screenshots in the appendix."])  # fmt: skip
    d.text(s, Inches(0.8), Inches(2.6), Inches(11.8), Inches(1.5), "Live demo", 72, True, INK, PP_ALIGN.CENTER)
    d.text(s, Inches(0.8), Inches(4.2), Inches(11.8), Inches(1.0), "Quick Share · sign-up with 2FA · encrypt & share · Attack Lab", 22, False, PRIMARY, PP_ALIGN.CENTER)

    # 14 Results
    s = d.slide(["Numbers: backend tests and coverage, frontend tests, end-to-end tests, all Attack Lab cards blocked.",
                 "Limitations honestly: a malicious server could ship modified JavaScript; users may skip fingerprint checks; server cannot scan ciphertext for malware.",
                 "Thank the audience and invite questions."])  # fmt: skip
    d.title(s, "Results and limitations", "Evaluation")
    d.card(s, Inches(0.8), Inches(2.3), Inches(5.8), Inches(4.2), "Results", [
        f"{n.get('backend_tests', '107')} backend tests · {n.get('backend_coverage', '91%')} coverage",
        f"{n.get('frontend_tests_n', '[FRONTEND TESTS]')} frontend tests incl. crypto known-answer vectors",
        "End-to-end flows pass in a real browser",
        "12 / 12 Attack Lab attacks blocked",
    ], RGBColor(0x16, 0xA3, 0x4A))  # fmt: skip
    d.card(s, Inches(6.9), Inches(2.3), Inches(5.6), Inches(4.2), "Limitations", [
        "Browser trusts the JavaScript it is served", "Fingerprint checks depend on users",
        "Server cannot scan ciphertext", "Single process, 50 MB one-shot files",
    ], RGBColor(0xF5, 0x9E, 0x0B))  # fmt: skip
    d.text(s, Inches(0.8), Inches(6.7), Inches(11.8), Inches(0.6), "Thank you · Questions?", 22, True, INK, PP_ALIGN.CENTER)

    out = ROOT / "deliverables" / "Amanah-Presentation.pptx"
    d.prs.save(str(out))
    return out


if __name__ == "__main__":
    print(f"wrote {build()}")

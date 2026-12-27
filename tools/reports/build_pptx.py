"""deliverables/Amanah-Presentation.pptx (+ .pdf): the 10-minute deck (REPORTS P1).

16:9, titles >= 36 pt, body >= 24 pt, tables >= 18 pt, slide numbers, speaker
notes with target seconds on every slide. Main slides total 9:30; appendix
slides after the conclusion are for Q&A. Numbers come from docs/reports/metrics.md.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import qrcode  # noqa: E402
from PIL import Image  # noqa: E402
from pptx import Presentation  # noqa: E402
from pptx.dml.color import RGBColor  # noqa: E402
from pptx.enum.shapes import MSO_SHAPE  # noqa: E402
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN  # noqa: E402
from pptx.util import Emu, Inches, Pt  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FIG = ROOT / "deliverables" / "figures"
BANNER = ROOT / "docs" / "assets" / "seecs-banner.png"
INK = RGBColor(0x0B, 0x0B, 0x0F)
BODY = RGBColor(0x37, 0x41, 0x51)
MUTED = RGBColor(0x4B, 0x55, 0x63)
PRIMARY = RGBColor(0x2F, 0x6B, 0xFF)
GREEN = RGBColor(0x15, 0x80, 0x3D)
RED = RGBColor(0xB9, 0x1C, 0x1C)
AMBER = RGBColor(0xB4, 0x53, 0x09)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT = "Calibri"
W, H = Inches(13.333), Inches(7.5)
REPO = "https://github.com/MirHsnG/amanah"


# ---------------------------------------------------------------- helpers


def background() -> Path:
    path = FIG / "slide-bg.png"
    if path.exists():
        return path
    w, h = 1920, 1080
    y, x = np.mgrid[0:h, 0:w]
    t = (y / h)[..., None]
    base = np.array([0xEE, 0xF4, 0xFF]) / 255 * (1 - t) + np.array([0xE6, 0xE9, 0xFF]) / 255 * t
    for cx, cy, r, col in ((1650, 120, 420, (0.82, 0.80, 1.0)), (180, 1000, 460, (0.84, 0.89, 1.0))):
        d = np.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / (2 * r**2)))[..., None]
        base = base * (1 - 0.5 * d) + np.array(col) * 0.5 * d
    plt.imsave(path, np.clip(base, 0, 1))
    return path


def diagram(name: str) -> Path | None:
    text = (ROOT / "docs" / "reports" / "deck-diagrams.md").read_text(encoding="utf-8")
    for m in re.finditer(r"## ([^\n]+)\n+```mermaid\n([\s\S]*?)```", text):
        if m.group(1).strip().lower() == name.lower():
            p = FIG / "diagrams" / (hashlib.sha1(m.group(2).strip().encode()).hexdigest()[:12] + "-lg.png")
            return p if p.exists() else None
    return None


def metrics() -> dict[str, str]:
    """A few headline numbers read from metrics.md so slides never drift from it."""
    text = (ROOT / "docs" / "reports" / "metrics.md").read_text(encoding="utf-8")

    def grab(pattern: str, default: str) -> str:
        m = re.search(pattern, text)
        return m.group(1) if m else default

    return {
        "backend": grab(r"Backend tests[^|]*\| \*\*(\d+) passed", "?"),
        "coverage": grab(r"Backend line coverage \| \*\*(\d+%)", "?"),
        "frontend": grab(r"Frontend unit tests[^|]*\| \*\*(\d+) passed", "?"),
        "crypto_cov": grab(r"crypto module \| \*\*([\d.]+%)", "?"),
        "e2e": grab(r"End-to-end tests[^|]*\| \*\*(\d+) passed", "?"),
        "attacks": grab(r"\*\*Total\*\* \| \*\*(\d+ of \d+)", "?"),
        "up10": grab(r"10 MB \| median \*\*([\d.]+ s)", "?"),
        "mem": grab(r"idle \| \*\*(\d+ MB)", "?"),
    }


def speaking_notes() -> dict[int, str]:
    """Slide number -> notes text (speaker, timing, the bold script) from speaking-notes.md."""
    text = (ROOT / "docs" / "reports" / "speaking-notes.md").read_text(encoding="utf-8")
    out: dict[int, str] = {}
    for m in re.finditer(r"^## Slide (\d+) · (.+?)\n(.*?)(?=^## Slide |\Z)", text, re.S | re.M):
        num, head, body = int(m.group(1)), m.group(2).strip(), m.group(3)
        say = re.search(r"\*\*Say[^*]*\*\*\s*(.*?)\*\*Explanation", body, re.S)
        lines = [ln.strip().strip("*").strip() for ln in (say.group(1) if say else "").splitlines() if ln.strip()]
        out[num] = head + "\n\n" + "\n\n".join(lines) + "\n\n(Full explanation and terms: Amanah-Speaking-Notes.pdf)"
    return out


def comparison() -> dict:  # type: ignore[type-arg]
    p = ROOT / "docs" / "reports" / "comparison.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def qr(url: str, path: Path) -> Path:
    img = qrcode.make(url, border=2, box_size=12)
    img.save(path)
    try:
        import zxingcpp  # type: ignore[import-not-found]

        decoded = zxingcpp.read_barcodes(Image.open(path))
        if not decoded or decoded[0].text != url:
            raise SystemExit(f"QR code for {url} does not decode correctly")
    except ImportError:
        pass
    return path


class Deck:
    def __init__(self) -> None:
        self.prs = Presentation()
        self.prs.slide_width, self.prs.slide_height = W, H
        self.bg = background()
        self.n = 0
        self.total_seconds = 0
        self.main = True
        self.notes = speaking_notes()

    def slide(self, seconds: int, notes: list[str], *, white: bool = False):  # type: ignore[no-untyped-def]
        s = self.prs.slides.add_slide(self.prs.slide_layouts[6])
        self.n += 1
        if not white:
            s.shapes.add_picture(str(self.bg), 0, 0, W, H)
        if self.main:
            self.total_seconds += seconds
            text = self.notes.get(self.n) or "\n".join(notes)
        else:
            text = "Appendix: for questions only.\n" + "\n".join(notes)
        s.notes_slide.notes_text_frame.text = text
        num = self.text(s, W - Inches(0.9), H - Inches(0.42), Inches(0.7), Inches(0.35), str(self.n), 12, color=MUTED, align=PP_ALIGN.RIGHT)
        num.name = "slide-number"
        return s

    @staticmethod
    def text(s, x, y, w, h, text, size=24, bold=False, color=BODY, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):  # type: ignore[no-untyped-def]
        box = s.shapes.add_textbox(x, y, w, h)
        tf = box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = anchor
        lines = text if isinstance(text, list) else [text]
        for i, line in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.alignment = align
            p.space_after = Pt(size * 0.35)
            runs = line if isinstance(line, list) else [(line, bold, color)]
            for t, b, c in runs:
                r = p.add_run()
                r.text = t
                r.font.size = Pt(size)
                r.font.bold = b
                r.font.color.rgb = c
                r.font.name = FONT
        return box

    def title(self, s, text: str, kicker: str | None = None) -> None:  # type: ignore[no-untyped-def]
        # Compact title band so content can use most of the projected area.
        self.text(s, Inches(0.4), Inches(0.22), Inches(10.4), Inches(0.8), text, 36, True, INK)
        if kicker:
            self.text(s, Inches(9.9), Inches(0.12), Inches(3.1), Inches(0.35), kicker, 14, True, PRIMARY, PP_ALIGN.RIGHT)

    def pill(self, s, x, y, text: str):  # type: ignore[no-untyped-def]
        shp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, Inches(0.3 + 0.115 * len(text)), Inches(0.36))
        shp.fill.solid()
        shp.fill.fore_color.rgb = RGBColor(0xDC, 0xE6, 0xFF)
        shp.line.fill.background()
        tf = shp.text_frame
        tf.margin_top = tf.margin_bottom = Emu(0)
        r = tf.paragraphs[0].add_run()
        r.text = text
        r.font.size = Pt(14)
        r.font.bold = True
        r.font.color.rgb = PRIMARY
        r.font.name = FONT

    def card(self, s, x, y, w, h, heading: str, body, accent=PRIMARY, size: int = 20, head_size: int = 26):  # type: ignore[no-untyped-def]
        shp = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h)
        shp.adjustments[0] = 0.06
        shp.fill.solid()
        shp.fill.fore_color.rgb = WHITE
        shp.line.color.rgb = RGBColor(0xE5, 0xE7, 0xEB)
        shp.shadow.inherit = False
        self.text(s, x + Inches(0.22), y + Inches(0.12), w - Inches(0.44), Inches(0.7), heading, head_size, True, accent)
        hh = Inches(0.25 + head_size / 72 * 1.25)
        self.text(s, x + Inches(0.22), y + hh, w - Inches(0.44), h - hh - Inches(0.1), body, size, False, BODY)

    def picture(self, s, path: Path | None, x, y, max_w, max_h, border: bool = False) -> None:  # type: ignore[no-untyped-def]
        if path is None or not path.exists():
            print(f"missing figure: {path}", file=sys.stderr)
            self.card(s, x, y, max_w, Inches(1.2), "Figure missing", [str(path.name if path else "")])
            return
        with Image.open(path) as im:
            iw, ih = im.size
        scale = min(max_w / iw, max_h / ih)
        w, h = int(iw * scale), int(ih * scale)
        pic = s.shapes.add_picture(str(path), x + (max_w - w) // 2, y + (max_h - h) // 2, w, h)
        if border:
            pic.line.color.rgb = RGBColor(0xD1, 0xD5, 0xDB)
            pic.line.width = Pt(1)

    def table(self, s, rows: list[list[str]], x, y, w, col_w: list[float], size: int = 18, row_h: float = 0.5):  # type: ignore[no-untyped-def]
        shape = s.shapes.add_table(len(rows), len(rows[0]), x, y, w, Inches(row_h * len(rows)))
        tbl = shape.table
        for j, cw in enumerate(col_w):
            tbl.columns[j].width = Inches(cw)
        for i, row in enumerate(rows):
            for j, val in enumerate(row):
                cell = tbl.cell(i, j)
                cell.text = ""
                p = cell.text_frame.paragraphs[0]
                r = p.add_run()
                r.text = val
                r.font.size = Pt(size)
                r.font.name = FONT
                r.font.bold = i == 0
                cell.margin_left = cell.margin_right = Inches(0.08)
                cell.margin_top = cell.margin_bottom = Inches(0.04)
                cell.fill.solid()
                if i == 0:
                    cell.fill.fore_color.rgb = PRIMARY
                    r.font.color.rgb = WHITE
                else:
                    cell.fill.fore_color.rgb = WHITE if i % 2 else RGBColor(0xEE, 0xF4, 0xFF)
                    r.font.color.rgb = INK
                    if val in ("Pass", "Blocked", "Detected"):
                        r.font.color.rgb = GREEN
                        r.font.bold = True
                    elif val == "Fail":
                        r.font.color.rgb = RED
        return tbl


# ---------------------------------------------------------------- slides


def build() -> Path:
    d = Deck()
    m = metrics()
    comp = comparison()
    X, Y, CW, CH = Inches(0.4), Inches(1.12), Inches(12.53), Inches(6.0)  # content box

    # 1 Title
    s = d.slide(15, [], white=True)
    if BANNER.exists():
        d.picture(s, BANNER, Inches(0.5), Inches(0.25), Inches(12.3), Inches(1.75))
    logo = FIG / "logo.png"
    if logo.exists():
        s.shapes.add_picture(str(logo), Inches(0.75), Inches(2.3), Inches(1.6), Inches(1.6))
    d.text(s, Inches(2.6), Inches(2.1), Inches(10), Inches(1.3), "Amanah", 80, True, INK)
    d.text(s, Inches(2.65), Inches(3.45), Inches(10.3), Inches(0.7), "Zero-Knowledge Secure File Sharing · Your files, held in trust", 30, False, PRIMARY)
    d.text(s, Inches(0.75), Inches(4.45), Inches(12), Inches(2.9), [
        "CS-484 Information Security · 2K23-BESE-14, section AB",
        "Submitted to: Dr. Muhammad Ashraf",
        "Submitted by: Hasan Anser (422023), Muhammad Abdullah Masood (404593)",
        "Fall 2026",
    ], 26, color=BODY)  # fmt: skip
    d.text(s, Inches(0.75), Inches(6.75), Inches(12), Inches(0.5), REPO, 22, True, PRIMARY)

    # 2 Why it matters
    s = d.slide(35, [])
    d.title(s, "Why it matters", "1 · Introduction")
    cases = comp.get("cases") or []
    for i, (head, lesson) in enumerate(cases):
        d.card(s, X, Y + Inches(i * 2.02), Inches(5.85), Inches(1.9), head, [lesson], size=24, head_size=26)
    grid = [["Attacker", "Files", "Keys", "Login", "Session", "Logs"],
            ["Internet outsider", "●", "", "●", "●", ""],
            ["Database thief", "●", "●", "●", "", "●"],
            ["Curious admin", "●", "●", "", "", "●"],
            ["Network attacker", "●", "", "●", "●", ""],
            ["Malicious recipient", "●", "●", "", "", ""],
            ["Compromised server", "●", "●", "●", "●", "●"]]  # fmt: skip
    d.table(s, grid, Inches(6.45), Y, Inches(6.48), [2.3, 0.72, 0.72, 0.85, 1.1, 0.79], size=20, row_h=0.85)

    # 3 Problem + comparison
    s = d.slide(25, [])
    d.title(s, "The problem: providers hold the keys", "1 · Introduction")
    t1 = comp.get("security_table")
    if t1:
        n = len(t1[0]) - 1
        d.table(s, t1, X, Y, CW, [2.33] + [(12.53 - 2.33) / n] * n, size=20, row_h=0.82)
    d.text(s, X, Inches(6.95), CW, Inches(0.4), comp.get("table_note", ""), 13, color=MUTED)

    # 4 Architecture
    s = d.slide(30, [])
    d.title(s, "Architecture", "2 · Architecture")
    d.picture(s, diagram("Architecture"), Inches(0.2), Inches(1.0), Inches(12.93), Inches(6.05))

    # 5 User journey
    s = d.slide(25, [])
    d.title(s, "User journey", "2 · Overview")
    d.picture(s, diagram("User journey"), Inches(0.2), Inches(1.0), Inches(12.93), Inches(6.05))

    # 6 Key hierarchy
    s = d.slide(25, [])
    d.title(s, "The key hierarchy", "3 · Core security")
    d.picture(s, diagram("Key hierarchy"), Inches(0.2), Inches(1.0), Inches(12.93), Inches(6.05))

    # 7 Algorithm roles
    s = d.slide(25, [])
    d.title(s, "One job per algorithm", "3 · Core security")
    roles = [["Algorithm", "Job in Amanah"],
             ["AES-256-GCM", "Encrypts files and detects any change"],
             ["RSA-OAEP-3072", "Locks a file key for one recipient"],
             ["ECDSA P-256", "Signs uploads; verified on download"],
             ["PBKDF2 + HKDF", "Turns a password into two independent keys"],
             ["Argon2id", "Hardens the login hash the server stores"],
             ["Shamir 2-of-3", "Splits a key so two people must cooperate"]]  # fmt: skip
    d.table(s, roles, X, Y, CW, [3.6, 8.93], size=28, row_h=0.85)

    # 8 Signing in
    s = d.slide(35, [])
    d.title(s, "Signing in without revealing the password", "3 · Core security")
    d.text(s, X, Inches(1.25), Inches(8.0), Inches(5.9), [
        "Random per-user salt + slow PBKDF2",
        "HKDF splits: auth key | key-encryption key",
        "Server stores only Argon2id(auth key)",
        "Private keys AES-GCM-encrypted under the KEK",
        "Step 2: TOTP code, mandatory for everyone",
    ], 34, color=INK)  # fmt: skip
    d.card(s, Inches(8.6), Inches(1.2), Inches(4.33), Inches(5.9), "Honest limit (D-23)", [
        "The auth key is password-equivalent for sign-in step 1.",
        "TOTP still blocks a stolen auth key.",
        "Future: OPAQUE / SRP.",
    ], AMBER, size=26, head_size=28)  # fmt: skip

    # 9 Sharing = locking a key
    s = d.slide(30, [])
    d.title(s, "Sharing = locking a copy of the file key", "3 · Core security")
    d.picture(s, diagram("Sharing a file key"), Inches(0.2), Inches(1.0), Inches(12.93), Inches(3.2))
    d.text(s, X, Inches(4.45), Inches(6.3), Inches(2.7), [
        "Recipient key: fingerprint checked, then pinned",
        "Signing key: encrypted under the owner's KEK",
    ], 26, color=INK)  # fmt: skip
    d.card(s, Inches(6.9), Inches(4.3), Inches(6.03), Inches(2.85), "File types", [
        "Allowed: documents, images, audio/video, zip",
        "Refused: executables, scripts, macro Office files",
        "First bytes checked before and after; hygiene, not malware protection",
    ], size=20, head_size=24)  # fmt: skip

    # 10 Four ways to share
    s = d.slide(50, [])
    d.title(s, "Four ways to share Transcript.pdf", "4 · Sharing workflows")
    wf = [["Option", "Who receives it", "Account?", "Limits"],
          ["Share with a user", "A named user (viewer / editor)", "Yes", "Expiry, downloads, revoke + rotate"],
          ["Share link", "Anyone with the link", "No", "≤ 30 days, one-time, password"],
          ["Quick Share", "Anyone with the link", "No (sender too)", "10 MB, 7 days, 10 downloads"],
          ["Restricted", "Requester after 2 of 3 approvals", "Yes", "One download within 24 h"]]  # fmt: skip
    d.table(s, wf, X, Y, CW, [2.75, 3.95, 2.05, 3.78], size=24, row_h=1.15)

    # 11 Demo video
    s = d.slide(60, [])
    d.title(s, "Demo: encrypt, share, tamper, detect", "5 · Demo")
    clip = ROOT / "deliverables" / "video" / "demo-clip.mp4"
    poster = FIG / "integrity-blocked.png"
    vx, vy, vw, vh = Inches(1.05), Inches(1.05), Inches(11.23), Inches(6.32)  # 16:9
    if clip.exists():
        s.shapes.add_movie(str(clip), vx, vy, vw, vh, poster_frame_image=str(poster) if poster.exists() else None, mime_type="video/mp4")
    else:
        d.picture(s, poster, vx, vy, vw, vh, border=True)

    # 12 Key screens
    s = d.slide(15, [])
    d.title(s, "Key screens", "5 · Demo")
    shots = [("landing", "Landing + Quick Share"), ("signup-recovery", "Sign-up: recovery key, then 2FA"), ("my-files", "My Files"),
             ("share-modal", "Share with fingerprint check"), ("security-center", "Security Center"), ("attack-lab", "Attack Lab")]  # fmt: skip
    for i, (name, cap) in enumerate(shots):
        x = Inches(0.3 + (i % 3) * 4.27)
        y = Inches(1.0 + (i // 3) * 3.18)
        d.picture(s, FIG / f"{name}.png", x, y, Inches(4.17), Inches(2.62), border=True)
        d.text(s, x, y + Inches(2.62), Inches(4.17), Inches(0.45), cap, 18, True, INK, PP_ALIGN.CENTER)

    # 13 Risk
    s = d.slide(35, [])
    d.title(s, "Risk assessment", "6 · Risk + GDPR")
    stride = [["STRIDE", "Threat", "Defence"],
              ["Spoofing", "Password guessing", "Mandatory TOTP, lockout"],
              ["Tampering", "File changed on server", "GCM tag + signature"],
              ["Info. disclosure", "Database stolen", "Only ciphertext stored"],
              ["Elevation", "Admin or IDOR access", "One access service, 404"]]  # fmt: skip
    d.table(s, stride, X, Y, Inches(6.55), [1.95, 2.3, 2.3], size=20, row_h=1.15)
    d.picture(s, FIG / "heatmap-inherent.png", Inches(7.05), Inches(1.0), Inches(2.95), Inches(3.4))
    d.picture(s, FIG / "heatmap-residual.png", Inches(10.0), Inches(1.0), Inches(2.95), Inches(3.4))
    d.card(s, Inches(7.1), Inches(4.55), Inches(5.83), Inches(2.6), "R-01 database breach", [
        "Before: 4 × 5 = 20 (critical)",
        "Control: server holds no keys",
        "After: 4 × 1 = 4 (low)",
    ], size=22, head_size=24)  # fmt: skip

    # 14 GDPR
    s = d.slide(20, [])
    d.title(s, "Privacy and GDPR", "6 · Risk + GDPR")
    gdpr = [["GDPR article", "Amanah feature"],
            ["Art. 15 access, Art. 20 portability", "Export my data: ZIP built in the browser"],
            ["Art. 17 erasure", "Account deletion with crypto-shredding"],
            ["Art. 25 by design and default", "Zero-knowledge, metadata stripping, expiring links"],
            ["Art. 32 security of processing", "Encryption, audit log, attack testing"]]  # fmt: skip
    d.table(s, gdpr, X, Y, CW, [5.0, 7.53], size=26, row_h=1.15)

    # 15 How we tested
    s = d.slide(30, [])
    d.title(s, "How we tested", "7 · Attacks + results")
    stats = [(m["backend"], "backend tests", "unit, API, security"), (m["frontend"], "frontend tests", "incl. crypto vectors"),
             (m["e2e"], "end-to-end tests", "real browser"), (m["attacks"], "attacks blocked", "Attack Lab + tests")]  # fmt: skip
    for i, (num, label, sub) in enumerate(stats):
        d.card(s, Inches(0.4 + i * 3.16), Inches(1.2), Inches(3.0), Inches(3.4), num, [label, sub], GREEN if i == 3 else PRIMARY, size=24, head_size=48)
    d.text(s, X, Inches(4.95), CW, Inches(2.2), [
        f"Backend line coverage {m['coverage']}; crypto module {m['crypto_cov']}.",
        "Coverage measures how much code ran, not how secure it is.",
    ], 28, color=INK)  # fmt: skip

    # 16 Evidence table
    s = d.slide(55, [])
    d.title(s, "Attacks: expected vs actual", "7 · Attacks + results")
    ev = [["Attack", "Expected outcome", "Actual"],
          ["Ciphertext tampering", "Download blocked, event logged", "Pass"],
          ["Forged signature", "Sender not verified, blocked", "Pass"],
          ["Brute-force sign-in", "Lockout after 5, then 429", "Pass"],
          ["One-time link reuse", "Second download: 404", "Pass"],
          ["Access after revocation", "404, key rotation offered", "Pass"],
          ["SQL injection", "Treated as data, generic error", "Pass"],
          ["Stored XSS file name", "Rendered as text", "Pass"],
          ["Admin reads a file", "404, admins hold no keys", "Pass"]]  # fmt: skip
    d.table(s, ev, X, Y, CW, [4.4, 6.5, 1.63], size=22, row_h=0.66)

    # 17 Limitations
    s = d.slide(25, [])
    d.title(s, "Limitations and future work", "8 · Limitations")
    d.card(s, X, Inches(1.2), Inches(6.35), Inches(5.95), "Limitations", [
        "A malicious server could ship modified JavaScript",
        "Fingerprint checks depend on users",
        "Server cannot scan ciphertext for malware",
        "Auth key is password-equivalent (step 1)",
    ], AMBER, size=26, head_size=30)  # fmt: skip
    d.card(s, Inches(6.95), Inches(1.2), Inches(5.98), Inches(5.95), "Future work", [
        "OPAQUE / SRP password login",
        "Chunked encryption for large files",
        "Verified key directory",
        "Email alerts, HTTPS deployment",
    ], size=26, head_size=30)  # fmt: skip

    # 18 Conclusion
    s = d.slide(15, [])
    d.text(s, Inches(0.5), Inches(0.9), Inches(8.4), Inches(3.6),
           "Even we can't read your files, and we attacked our own system to show where that holds and where it doesn't.", 40, True, INK)  # fmt: skip
    d.text(s, Inches(0.5), Inches(5.0), Inches(8.4), Inches(2.0), [REPO, "Thank you · Questions?"], 30, True, PRIMARY)
    qr_path = qr(REPO, FIG / "qr-repo.png")
    s.shapes.add_picture(str(qr_path), Inches(9.0), Inches(1.0), Inches(4.0), Inches(4.0))
    d.text(s, Inches(9.0), Inches(5.1), Inches(4.0), Inches(0.5), "Source code", 22, True, INK, PP_ALIGN.CENTER)

    # Appendix
    d.main = False
    s = d.slide(0, ["Privacy features of current products, from vendor documentation."])
    d.title(s, "Appendix A: privacy comparison", "Appendix")
    t2 = comp.get("privacy_table")
    if t2:
        n = len(t2[0]) - 1
        d.table(s, t2, X, Y, CW, [2.33] + [(12.53 - 2.33) / n] * n, size=20, row_h=0.82)

    s = d.slide(0, ["All attack simulations with the real results."])
    d.title(s, "Appendix B: all attack simulations", "Appendix")
    full = [["Attack", "Expected", "Actual"],
            ["Ciphertext tampering", "Download blocked, logged", "Pass"],
            ["Forged sender", "Signature invalid, blocked", "Pass"],
            ["Brute-force sign-in", "Lockout, then 429", "Pass"],
            ["Session replay", "401 without a live session", "Pass"],
            ["One-time link replay", "Second download 404", "Pass"],
            ["SQL injection", "Generic 401 / 404", "Pass"],
            ["Stored XSS", "Name shown as text", "Pass"],
            ["Disguised executable", "Refused by allowlist", "Pass"],
            ["Insider DB view", "Only ciphertext and hashes", "Pass"],
            ["Audit log edit", "Verify finds the entry", "Pass"],
            ["Link guessing", "All 404, then 429", "Pass"],
            ["Admin overreach", "404 on every file API", "Pass"]]  # fmt: skip
    d.table(s, full, X, Y, CW, [4.4, 6.5, 1.63], size=18, row_h=0.46)

    s = d.slide(0, ["More screens for questions."])
    d.title(s, "Appendix C: more screens", "Appendix")
    more = [("shared-with-me", "Shared with me"), ("share-page", "Public share page"), ("approvals", "Approvals"),
            ("audit-verify", "Audit chain verified"), ("admin-dashboard", "Admin dashboard"), ("integrity-blocked", "Tampered download blocked")]  # fmt: skip
    for i, (name, cap) in enumerate(more):
        x = Inches(0.3 + (i % 3) * 4.27)
        y = Inches(1.0 + (i // 3) * 3.18)
        d.picture(s, FIG / f"{name}.png", x, y, Inches(4.17), Inches(2.62), border=True)
        d.text(s, x, y + Inches(2.62), Inches(4.17), Inches(0.45), cap, 18, True, INK, PP_ALIGN.CENTER)

    s = d.slide(0, ["Numbers behind the results slide, all from real runs."])
    d.title(s, "Appendix D: measured numbers", "Appendix")
    d.text(s, X, Inches(1.25), CW, Inches(5.9), [
        f"Backend: {m['backend']} tests passed, {m['coverage']} line coverage",
        f"Frontend: {m['frontend']} unit tests passed; crypto module {m['crypto_cov']} line coverage",
        f"End-to-end: {m['e2e']} tests passed in Microsoft Edge",
        f"Encrypt + sign + upload 10 MB: median {m['up10']} (target < 5 s)",
        f"Server memory when idle: {m['mem']} (target < 200 MB)",
        "Dependency audits: pip-audit and npm audit report 0 known vulnerabilities",
    ], 26, color=INK)  # fmt: skip

    out = ROOT / "deliverables" / "Amanah-Presentation.pptx"
    cp = d.prs.core_properties
    cp.author = "Hasan Anser; Muhammad Abdullah Masood"
    cp.last_modified_by = "Hasan Anser"
    cp.title = "Amanah: Zero-Knowledge Secure File Sharing"
    cp.subject = "CS-484 Information Security"
    cp.comments = ""
    d.prs.save(str(out))
    print(f"wrote {out}; main talk {d.total_seconds // 60}:{d.total_seconds % 60:02d}")
    return out


def export_pdf(pptx: Path) -> None:
    try:
        import win32com.client  # type: ignore[import-not-found]

        app = win32com.client.DispatchEx("PowerPoint.Application")
        try:
            pres = app.Presentations.Open(str(pptx), WithWindow=False)
            pres.SaveAs(str(pptx.with_suffix(".pdf")), 32)  # ppSaveAsPDF
            pres.Close()
        finally:
            app.Quit()
        print("wrote PDF")
    except Exception as exc:  # noqa: BLE001
        print(f"PDF export failed ({exc}); export from PowerPoint manually", file=sys.stderr)


if __name__ == "__main__":
    path = build()
    if "--no-pdf" not in sys.argv:
        export_pdf(path.resolve())

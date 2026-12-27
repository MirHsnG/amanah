"""A small Markdown-to-DOCX converter for the report sources in docs/reports.

Supports the subset the chapters use: headings, paragraphs, bullet and
numbered lists, pipe tables, images with captions, Mermaid blocks (replaced by
their pre-rendered PNG), code blocks, italic caption lines and inline
**bold**, *italic*, `code` and [links](url).
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[2]
DIAGRAMS = ROOT / "deliverables" / "figures" / "diagrams"
PRIMARY = RGBColor(0x2F, 0x6B, 0xFF)
INK = RGBColor(0x0B, 0x0B, 0x0F)
BODY = RGBColor(0x37, 0x41, 0x51)

missing: list[str] = []

INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_|\[[^\]]+\]\([^)]+\))")


def setup_styles(doc: Document) -> None:
    st = doc.styles["Normal"]
    st.font.name = "Calibri"
    st.font.size = Pt(10.5)
    st.font.color.rgb = BODY
    st.paragraph_format.space_after = Pt(6)
    st.paragraph_format.line_spacing = 1.15  # concise report: 15-20 pages (student's limit)
    for name, size, color in (("Heading 1", 18, INK), ("Heading 2", 14, PRIMARY), ("Heading 3", 12, INK), ("Heading 4", 11, INK)):
        h = doc.styles[name]
        h.font.name = "Calibri"
        h.font.size = Pt(size)
        h.font.bold = True
        h.font.color.rgb = color
        h.paragraph_format.space_before = Pt(14 if name == "Heading 1" else 10)
        h.paragraph_format.space_after = Pt(6)
        h.paragraph_format.keep_with_next = True
        # Only chapters start on a new page (lower levels inherit from Heading 1).
        h.paragraph_format.page_break_before = False  # concise report: chapters flow on
    cap = doc.styles["Caption"]
    cap.font.size = Pt(9.5)
    cap.font.italic = True
    cap.font.color.rgb = RGBColor(0x4B, 0x55, 0x63)
    cap.paragraph_format.line_spacing = 1.15
    # Separate styles so Word can build a List of Figures and a List of Tables.
    from docx.enum.style import WD_STYLE_TYPE

    for name in ("Figure Caption", "Table Caption"):
        if name not in [x.name for x in doc.styles]:
            stl = doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
            stl.base_style = cap
            stl.font.size = Pt(9.5)
            stl.font.italic = True
            stl.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
            stl.paragraph_format.space_after = Pt(10)
    for name in ("List Bullet", "List Number", "List Bullet 2", "List Number 2"):
        doc.styles[name].paragraph_format.line_spacing = 1.3
    for sec in doc.sections:
        sec.left_margin = sec.right_margin = Cm(2.0)
        sec.top_margin = sec.bottom_margin = Cm(2.0)


def caption_style(text: str) -> str:
    return "Table Caption" if text.strip().lower().startswith("table") else "Figure Caption"


def body_paragraph(doc: Document):  # type: ignore[no-untyped-def]
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    return p


def add_inline(par, text: str) -> None:  # type: ignore[no-untyped-def]
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            par.add_run(part[2:-2]).bold = True
        elif part.startswith("`") and part.endswith("`"):
            r = par.add_run(part[1:-1])
            r.font.name = "Consolas"
            r.font.size = Pt(9.5)
        elif (part.startswith("*") and part.endswith("*")) or (part.startswith("_") and part.endswith("_")):
            par.add_run(part[1:-1]).italic = True
        elif part.startswith("["):
            m = re.match(r"\[([^\]]+)\]\(([^)]+)\)", part)
            par.add_run(m.group(1) if m else part)
        else:
            par.add_run(part.replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&"))


def shade(cell, hex_color: str) -> None:  # type: ignore[no-untyped-def]
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def add_table(doc: Document, rows: list[list[str]]) -> None:
    ncols = max(len(r) for r in rows)
    table = doc.add_table(rows=0, cols=ncols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    small = ncols >= 6 or sum(len(c) for r in rows for c in r) > 2500
    for i, r in enumerate(rows):
        cells = table.add_row().cells
        for j in range(ncols):
            text = r[j] if j < len(r) else ""
            p = cells[j].paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            add_inline(p, text.replace("<br>", "\n"))
            for run in p.runs:
                run.font.size = Pt(7.5 if small else 9)
                if i == 0:
                    run.bold = True
                    run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            if i == 0:
                shade(cells[j], "2F6BFF")
            elif i % 2 == 0:
                shade(cells[j], "EEF4FF")
    doc.add_paragraph()


def add_image(doc: Document, path: Path, caption: str | None, width_cm: float = 15.5, max_h_cm: float = 9.0) -> None:
    if not path.exists():
        missing.append(str(path.relative_to(ROOT)))
        p = doc.add_paragraph()
        r = p.add_run(f"[Figure not available: {path.name}]")
        r.italic = True
    else:
        from PIL import Image

        with Image.open(path) as im:
            w_px, h_px = im.size
        # Fit inside width x max height so tall diagrams do not fill a page.
        w = min(width_cm, max_h_cm * w_px / h_px)
        doc.add_picture(str(path), width=Cm(w))
        pic_par = doc.paragraphs[-1]
        pic_par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        # Single spacing: with 1.5 spacing Word makes the picture's line 1.5x its height.
        pic_par.paragraph_format.line_spacing = 1.0
        pic_par.paragraph_format.keep_with_next = True
    if caption:
        doc.add_paragraph(caption, style=caption_style(caption))


def diagram_path(src: str) -> Path:
    return DIAGRAMS / (hashlib.sha1(src.strip().encode()).hexdigest()[:12] + "-hd.png")


def split_row(line: str) -> list[str]:
    line = line.strip().strip("|")
    return [c.strip() for c in re.split(r"(?<!\\)\|", line)]


def render(doc: Document, text: str, base: Path, shift: int = 0) -> None:
    """Append markdown `text` (relative image paths resolved from `base`)."""
    lines = text.replace("\r\n", "\n").split("\n")
    i = 0
    para: list[str] = []

    def flush() -> None:
        if para:
            p = body_paragraph(doc)
            add_inline(p, " ".join(s.strip() for s in para))
            para.clear()

    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if s.startswith("<!--"):
            flush()
            while i < len(lines) and "-->" not in lines[i]:
                i += 1
            i += 1
            continue
        if s.startswith("```"):
            flush()
            lang = s[3:].strip()
            body = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                body.append(lines[i])
                i += 1
            i += 1
            src = "\n".join(body)
            if lang == "mermaid":
                cap = None
                # A caption line directly after the block belongs to the figure.
                j = i
                while j < len(lines) and not lines[j].strip():
                    j += 1
                if j < len(lines) and re.match(r"^\*(Figure|Table)[^*]+\*$", lines[j].strip()):
                    cap = lines[j].strip().strip("*")
                    i = j + 1
                tall = src.lstrip().startswith("sequenceDiagram")
                add_image(doc, diagram_path(src), cap, max_h_cm=12.5 if tall else 9.0)
            else:
                p = doc.add_paragraph()
                r = p.add_run(src)
                r.font.name = "Consolas"
                r.font.size = Pt(8.5)
                p.paragraph_format.left_indent = Cm(0.5)
            continue
        if not s or s == "---":
            flush()
            i += 1
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", s)
        if m:
            flush()
            level = min(len(m.group(1)) + shift, 4)
            doc.add_heading(m.group(2).strip(), level=level)
            i += 1
            continue
        m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)", s)
        if m:
            flush()
            add_image(doc, (base / m.group(2)).resolve(), m.group(1) or None)
            i += 1
            # skip a duplicate italic caption line right after (blank lines allowed)
            j = i
            while j < len(lines) and not lines[j].strip():
                j += 1
            if j < len(lines) and re.match(r"^\*(Figure)[^*]+\*$", lines[j].strip()):
                i = j + 1
            continue
        if s.startswith("|"):
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = split_row(lines[i])
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                    rows.append([c.replace("\\|", "|") for c in cells])
                i += 1
            if rows:
                add_table(doc, rows)
            continue
        m = re.match(r"^(\s*)([-*+]|\d+[.)])\s+(.*)$", line)
        if m:
            flush()
            if m.group(2)[0].isdigit():
                # Explicit numbers: Word's List Number style keeps counting
                # across separate lists (1, 2, 3 ... then 4, 5 in the next list).
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.9 + (0.6 if len(m.group(1)) >= 2 else 0))
                p.paragraph_format.first_line_indent = Cm(-0.6)
                p.paragraph_format.space_after = Pt(2)
                p.add_run(m.group(2).rstrip(".)") + ".\t")
                add_inline(p, m.group(3))
            else:
                style = "List Bullet 2" if len(m.group(1)) >= 2 else "List Bullet"
                p = doc.add_paragraph(style=style)
                add_inline(p, m.group(3))
            i += 1
            continue
        if re.match(r"^\*(Figure|Table)[^*]+\*$", s):
            flush()
            doc.add_paragraph(s.strip("*"), style=caption_style(s.strip("*")))
            i += 1
            continue
        if s.startswith(">"):
            flush()
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.8)
            add_inline(p, s.lstrip("> "))
            for r in p.runs:
                r.italic = True
            i += 1
            continue
        para.append(line)
        i += 1
    flush()


def add_field(doc: Document, instruction: str, placeholder: str) -> None:
    """A Word field (TOC, list of figures...) that Word fills when fields update."""
    p = doc.add_paragraph()
    run = p.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = instruction
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    t = OxmlElement("w:t")
    t.text = placeholder
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    for el in (begin, instr, sep, t, end):
        run._r.append(el)


def add_toc(doc: Document) -> None:
    p = doc.add_paragraph()
    run = p.add_run()
    for tag, text in (("begin", None), (None, 'TOC \\o "1-1" \\h \\z \\u'), ("separate", None), ("end", None)):
        if tag:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), tag)
            if tag == "separate":
                run._r.append(el)
                t = OxmlElement("w:t")
                t.text = "Right-click and choose Update Field to build the table of contents."
                run._r.append(t)
                continue
            run._r.append(el)
        else:
            instr = OxmlElement("w:instrText")
            instr.set(qn("xml:space"), "preserve")
            instr.text = text
            run._r.append(instr)


def add_page_numbers(doc: Document) -> None:
    # Later sections link to the first footer, so the field is added once only.
    for sec in doc.sections[:1]:
        p = sec.footer.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run()
        for tag, text in (("begin", None), (None, "PAGE"), ("end", None)):
            if tag:
                el = OxmlElement("w:fldChar")
                el.set(qn("w:fldCharType"), tag)
                run._r.append(el)
            else:
                instr = OxmlElement("w:instrText")
                instr.text = text
                run._r.append(instr)
        run.font.size = Pt(9)


def landscape(doc: Document) -> None:
    sec = doc.sections[-1]
    sec.orientation = WD_ORIENT.LANDSCAPE
    sec.page_width, sec.page_height = sec.page_height, sec.page_width


def new_document() -> Document:
    doc = Document()
    setup_styles(doc)
    return doc

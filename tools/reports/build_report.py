"""Build deliverables/Amanah-Project-Report.docx and .pdf from docs/reports (R1).

Order: main.md chapters 1-5, then cryptography (6), threat model (7), risk
assessment (8), software security (9), GDPR (10), testing (11), then main.md
chapters 12+ and references, then appendices (policies, risk register, API).
Word (via COM) refreshes the table of contents and exports the PDF.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from docx.enum.section import WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.shared import Cm, Pt, RGBColor

import mdocx
from mdocx import ROOT, add_field, add_page_numbers, add_table, add_toc, new_document, render  # noqa: F401

REPORTS = ROOT / "docs" / "reports"
OUT = ROOT / "deliverables"
LOGO = ROOT / "deliverables" / "figures" / "logo.png"


def project_info() -> dict[str, str]:
    info: dict[str, str] = {}
    for line in (ROOT / "docs" / "project-info.md").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|$", line)
        if m and m.group(1) not in ("Field", "---"):
            info[m.group(1)] = m.group(2)
    return info


def fill_placeholders(text: str, info: dict[str, str], extra: dict[str, str]) -> str:
    def val(key: str, placeholder: str) -> str:
        v = info.get(key, "")
        return v if v and "[TODO]" not in v else placeholder

    team = [val("Team member 1 (name, roll no.)", ""), val("Team member 2 (name, roll no.)", "")]
    team_s = ", ".join(t for t in team if t) or "[TEAM NAMES]"
    subs = {
        "[TEAM NAMES]": team_s,
        "[INSTRUCTOR]": val("Instructor", "[INSTRUCTOR]"),
        "[UNIVERSITY]": val("University", "[UNIVERSITY]"),
        "[DATE]": val("Presentation date", val("Semester / year", "[DATE]")),
        **extra,
    }
    for k, v in subs.items():
        text = text.replace(k, v)
    return text


def read(name: str, info: dict[str, str], extra: dict[str, str]) -> str:
    path = REPORTS / name
    if not path.exists():
        print(f"warning: {name} missing", file=sys.stderr)
        return ""
    return fill_placeholders(path.read_text(encoding="utf-8"), info, extra)


def split_abstract(md: str) -> tuple[str, str]:
    """Abstract (front matter) vs the numbered chapters that follow it."""
    m = re.search(r"^# 1\b", md, re.M)
    return (md[: m.start()], md[m.start() :]) if m else ("", md)


def set_page_numbering(section, fmt: str, start: int | None = None, title_page: bool = False) -> None:  # type: ignore[no-untyped-def]
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    sect_pr = section._sectPr
    pg = sect_pr.find(qn("w:pgNumType"))
    if pg is None:
        pg = OxmlElement("w:pgNumType")
        sect_pr.append(pg)
    pg.set(qn("w:fmt"), fmt)
    if start is not None:
        pg.set(qn("w:start"), str(start))
    if title_page:
        section.different_first_page_header_footer = True


def strip_title_block(md: str) -> tuple[str, str]:
    """main.md starts with a title block before the abstract; drop it (the title
    page is built separately) and return (abstract_and_ch1_5, ch12_onwards)."""
    lines = md.replace("\r\n", "\n").split("\n")
    start = next((i for i, l in enumerate(lines) if re.match(r"^#+\s*Abstract", l, re.I)), 0)
    body = "\n".join(lines[start:])
    m = re.search(r"^# 12\b", body, re.M)
    if not m:
        return body, ""
    return body[: m.start()], body[m.start() :]


def title_page(doc, info: dict[str, str]) -> None:  # type: ignore[no-untyped-def]
    """Banner, title, course, class, submitted to, submitted by, date (project-info.md)."""

    def line(text: str, size: int, bold: bool = False, color: RGBColor | None = None, space: int = 6) -> None:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(space)
        p.paragraph_format.line_spacing = 1.15
        r = p.add_run(text)
        r.font.size = Pt(size)
        r.bold = bold
        if color:
            r.font.color.rgb = color

    def v(key: str, ph: str) -> str:
        x = info.get(key, "")
        return x if x and "[TODO]" not in x else ph

    BANNER = ROOT / "docs" / "assets" / "seecs-banner.png"
    if BANNER.exists():
        doc.add_picture(str(BANNER), width=Cm(15.5))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    for _ in range(2):
        doc.add_paragraph()
    if LOGO.exists():
        doc.add_picture(str(LOGO), width=Cm(2.8))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    line("Amanah", 32, True, RGBColor(0x0B, 0x0B, 0x0F), 2)
    line("Zero-Knowledge Secure File Sharing System", 16, False, RGBColor(0x2F, 0x6B, 0xFF), 6)
    line("Project Report", 14, True, None, 28)
    line(v("Course", "CS-484 Information Security"), 13, True)
    section = v("Class / section", "").split(" (")[0]
    if section:
        line(section, 12)
    doc.add_paragraph()
    line(f"Submitted to: {v('Instructor', '[INSTRUCTOR]')}", 12)
    team = [v(k, "") for k in ("Team member 1 (name, roll no.)", "Team member 2 (name, roll no.)")]
    team_s = ", ".join(f"{t.rsplit(',', 1)[0].strip()} ({t.rsplit(',', 1)[1].strip()})" for t in team if "," in t)
    line(f"Submitted by: {team_s or '[TEAM]'}", 12)
    doc.add_paragraph()
    line(v("Semester / year", "[DATE]"), 12)
    line("Source code: https://github.com/MirHsnG/amanah", 11, False, RGBColor(0x2F, 0x6B, 0xFF))


def risk_register_appendix(doc) -> None:  # type: ignore[no-untyped-def]
    path = REPORTS / "risk-register.json"
    if not path.exists():
        return
    data = json.loads(path.read_text(encoding="utf-8"))
    doc.add_heading("Appendix B: Full risk register", level=1)
    rows = [["ID", "Threat", "Vulnerability", "L×I", "Treatment", "Controls", "Res. L×I", "Status"]]
    for r in data["risks"]:
        rows.append([
            r["id"], r["threat"], r["vulnerability"], f"{r['l']}×{r['i']}={r['l'] * r['i']}",
            r["treatment"], r["controls_added"], f"{r['rl']}×{r['ri']}={r['rl'] * r['ri']}", r["status"],
        ])  # fmt: skip
    add_table(doc, rows)
    doc.add_paragraph("Table B.1: Risk register (also delivered as Amanah-Risk-Register.xlsx).", style="Table Caption")


def api_appendix(doc) -> None:  # type: ignore[no-untyped-def]
    sds = (ROOT / "docs" / "SDS.md").read_text(encoding="utf-8")
    m = re.search(r"^## 9\. API\n(.*?)^## 10\.", sds, re.S | re.M)
    if not m:
        return
    doc.add_heading("Appendix C: API summary", level=1)
    section = re.sub(r"^### ", "## ", m.group(1), flags=re.M)
    render(doc, section, ROOT / "docs")


def set_pdf_metadata(pdf_path: Path) -> None:
    """Authorship metadata in the PDF itself (G-8)."""
    import pymupdf

    doc = pymupdf.open(str(pdf_path))
    meta = doc.metadata or {}
    meta.update({"author": "Hasan Anser; Muhammad Abdullah Masood", "title": pdf_path.stem.replace("-", " "),
                 "subject": "CS-484 Information Security", "creator": "", "producer": ""})  # fmt: skip
    doc.set_metadata(meta)
    tmp = pdf_path.with_suffix(".tmp.pdf")
    doc.save(str(tmp), garbage=3, deflate=True)
    doc.close()
    tmp.replace(pdf_path)


def word_finish(docx_path: Path, pdf_path: Path) -> None:
    """Update the TOC with Word and export a PDF. Falls back to docx2pdf."""
    try:
        import win32com.client  # type: ignore[import-not-found]

        word = win32com.client.DispatchEx("Word.Application")
        word.Visible = False
        try:
            d = word.Documents.Open(str(docx_path))
            d.BuiltInDocumentProperties("Author").Value = "Hasan Anser; Muhammad Abdullah Masood"
            d.BuiltInDocumentProperties("Title").Value = "Amanah: Zero-Knowledge Secure File Sharing System - Project Report"
            d.Fields.Update()
            for toc in d.TablesOfContents:
                toc.Update()
            d.Save()
            d.ExportAsFixedFormat(str(pdf_path), 17)  # wdExportFormatPDF
            d.Close(False)
        finally:
            word.Quit()
        set_pdf_metadata(pdf_path)
    except Exception as exc:  # noqa: BLE001
        print(f"Word automation failed ({exc}); trying docx2pdf", file=sys.stderr)
        from docx2pdf import convert

        convert(str(docx_path), str(pdf_path))


def main() -> None:
    info = project_info()
    trace = (REPORTS / "traceability.md").read_text(encoding="utf-8") if (REPORTS / "traceability.md").exists() else ""
    extra = json.loads((REPORTS / "numbers.json").read_text(encoding="utf-8")) if (REPORTS / "numbers.json").exists() else {}
    # The full requirement-to-test table (100+ rows) lives in the repository;
    # the report gives the summary to stay within the page budget.
    rows = [l for l in trace.splitlines() if l.startswith("| ") and not l.startswith("| Requirement") and not l.startswith("| ---")]
    extra["<!-- TRACEABILITY TABLE -->"] = (
        f"The traceability script maps {len(rows)} requirement and invariant IDs to at least one test each, "
        "generated from the test markers. The full table is in the repository at `docs/reports/traceability.md`."
    )
    main_md = read("main.md", info, extra)
    head, tail = strip_title_block(main_md)

    doc = new_document()
    title_page(doc, info)

    # Front matter: roman page numbers, title page unnumbered.
    abstract, chapters = split_abstract(head)
    abstract = re.sub(r"^#+\s*Abstract", "# Abstract", abstract, flags=re.M)
    doc.add_page_break()
    render(doc, abstract, REPORTS)
    doc.add_heading("Contents", level=1)
    add_toc(doc)
    abbr = read("abbreviations.md", info, extra)
    if abbr:
        # Two term/meaning pairs per row: half the length of a one-column list.
        rows = [r for r in abbr.splitlines() if r.startswith("|") and not re.match(r"^\|\s*-", r)]
        pairs = [[c.strip() for c in r.strip().strip("|").split("|")][:2] for r in rows[1:]]
        half = (len(pairs) + 1) // 2
        table = [["Term", "Meaning", "Term", "Meaning"]]
        for i in range(half):
            right = pairs[i + half] if i + half < len(pairs) else ["", ""]
            table.append(pairs[i] + right)
        doc.add_heading("Abbreviations", level=1)
        add_table(doc, table)
    doc.add_section(WD_SECTION.NEW_PAGE)
    # Look the sections up after adding: python-docx moves the body-level
    # section properties to the new (last) section.
    front, body_section = doc.sections[0], doc.sections[1]
    set_page_numbering(front, "lowerRoman", title_page=True)
    set_page_numbering(body_section, "decimal", start=1)
    body_section.different_first_page_header_footer = False
    head = chapters
    render(doc, head, REPORTS)
    for name in ("cryptography.md", "threat-model.md", "risk-assessment.md", "software-security.md", "gdpr.md", "testing.md"):
        render(doc, read(name, info, extra), REPORTS)
    render(doc, tail, REPORTS)

    pol = read("policies.md", info, extra)
    if pol:
        doc.add_page_break()
        pol = re.sub(r"^# .*$", "# Appendix A: Security policies (ISMS)", pol, count=1, flags=re.M)
        render(doc, pol, REPORTS)
    # The full register is delivered as Amanah-Risk-Register.xlsx (page limit).
    add_page_numbers(doc)

    cp = doc.core_properties
    cp.author = "Hasan Anser; Muhammad Abdullah Masood"
    cp.last_modified_by = "Hasan Anser"
    cp.title = "Amanah: Zero-Knowledge Secure File Sharing System - Project Report"
    cp.subject = "CS-484 Information Security"
    cp.comments = ""
    OUT.mkdir(parents=True, exist_ok=True)
    docx_path = OUT / "Amanah-Project-Report.docx"
    doc.save(str(docx_path))
    print(f"wrote {docx_path}")
    if "--no-pdf" not in sys.argv:
        word_finish(docx_path.resolve(), (OUT / "Amanah-Project-Report.pdf").resolve())
        print("wrote PDF")
    if mdocx.missing:
        print("missing figures:", *sorted(set(mdocx.missing)), sep="\n  ")


if __name__ == "__main__":
    main()

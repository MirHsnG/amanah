"""Short PDFs from Markdown: demo script (P2) and Q&A sheet (P3)."""

from __future__ import annotations

import sys

from docx.shared import Cm, Pt

from build_report import word_finish
from mdocx import ROOT, add_page_numbers, new_document, render

DOCS = {
    "demo-script.md": "Amanah-Demo-Script",
    "qa-prep.md": "Amanah-QA-Prep",
    "speaking-notes.md": "Amanah-Speaking-Notes",
}


def build(name: str, out_name: str) -> None:
    doc = new_document()
    doc.styles["Heading 1"].paragraph_format.page_break_before = False
    doc.styles["Normal"].paragraph_format.line_spacing = 1.2
    doc.styles["Normal"].font.size = Pt(10.5)
    for sec in doc.sections:
        sec.left_margin = sec.right_margin = Cm(2.0)
        sec.top_margin = sec.bottom_margin = Cm(1.8)
    if name == "speaking-notes.md":
        # One slide per page, and the spoken script stands out in blue bold.
        doc.styles["Heading 2"].paragraph_format.page_break_before = True
    render(doc, (ROOT / "docs" / "reports" / name).read_text(encoding="utf-8"), ROOT / "docs" / "reports")
    if name == "speaking-notes.md":
        from docx.shared import RGBColor

        for par in doc.paragraphs:
            runs = [r for r in par.runs if r.text.strip()]
            if runs and all(r.bold for r in runs) and par.text.strip().startswith(("\u201c", '"')):
                for r in runs:
                    r.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)
                    r.font.size = Pt(12)
                par.paragraph_format.left_indent = Cm(0.6)
    add_page_numbers(doc)
    cp = doc.core_properties
    cp.author = "Hasan Anser; Muhammad Abdullah Masood"
    cp.last_modified_by = "Hasan Anser"
    cp.title = out_name.replace("-", " ")
    docx = ROOT / "deliverables" / f"{out_name}.docx"
    doc.save(str(docx))
    word_finish(docx.resolve(), docx.with_suffix(".pdf").resolve())
    print("wrote", docx.with_suffix(".pdf"))


if __name__ == "__main__":
    for md, out in DOCS.items():
        if len(sys.argv) == 1 or md in sys.argv:
            build(md, out)

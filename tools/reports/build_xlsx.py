"""deliverables/Amanah-Risk-Register.xlsx from docs/reports/risk-register.json (R3)."""

from __future__ import annotations

import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[2]
BANDS = [(20, 25, "DC2626", "Critical"), (10, 16, "F97316", "High"), (5, 9, "FACC15", "Medium"), (1, 4, "4ADE80", "Low")]
HEAD = PatternFill("solid", fgColor="2F6BFF")
THIN = Border(*(Side(style="thin", color="D1D5DB"),) * 4)


def band(score: int) -> str:
    return next(name for lo, hi, _, name in BANDS if lo <= score <= hi) if 1 <= score <= 25 else "?"


def header(ws, cols: list[str], widths: list[int]) -> None:  # type: ignore[no-untyped-def]
    ws.append(cols)
    for c, w in zip(range(1, len(cols) + 1), widths, strict=True):
        cell = ws.cell(row=1, column=c)
        cell.fill = HEAD
        cell.font = Font(bold=True, color="FFFFFF")
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.freeze_panes = "A2"


def colour_scores(ws, col_letters: list[str], last: int) -> None:  # type: ignore[no-untyped-def]
    for letter in col_letters:
        rng = f"{letter}2:{letter}{last}"
        for lo, hi, color, _ in BANDS:
            ws.conditional_formatting.add(
                rng, CellIsRule(operator="between", formula=[str(lo), str(hi)], fill=PatternFill("solid", fgColor=color))
            )


def main() -> None:
    data = json.loads((ROOT / "docs" / "reports" / "risk-register.json").read_text(encoding="utf-8"))
    wb = Workbook()
    ws = wb.active
    ws.title = "Risk register"
    cols = ["ID", "Asset", "Threat", "Vulnerability", "Existing controls", "L", "I", "Inherent score", "Inherent band",
            "Treatment", "Controls added (IDs)", "Residual L", "Residual I", "Residual score", "Residual band", "Owner", "Status"]  # fmt: skip
    header(ws, cols, [7, 18, 30, 30, 30, 5, 5, 9, 10, 14, 34, 8, 8, 9, 10, 14, 16])
    for r in data["risks"]:
        n = ws.max_row + 1
        ws.append([
            r["id"], r["asset"], r["threat"], r["vulnerability"], r["existing_controls"], r["l"], r["i"],
            f"=F{n}*G{n}", band(r["l"] * r["i"]), r["treatment"], r["controls_added"], r["rl"], r["ri"],
            f"=L{n}*M{n}", band(r["rl"] * r["ri"]), r.get("owner", "System owner"), r.get("status", ""),
        ])  # fmt: skip
    last = ws.max_row
    for row in ws.iter_rows(min_row=2, max_row=last):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            cell.border = THIN
    colour_scores(ws, ["H", "N"], last)
    ws.auto_filter.ref = f"A1:Q{last}"

    wa = wb.create_sheet("Assets")
    header(wa, ["Asset", "Owner", "Confidentiality", "Integrity", "Availability", "Description"], [26, 16, 14, 12, 13, 60])
    for a in data.get("assets", []):
        wa.append([a["asset"], a.get("owner", "System owner"), a["c"], a["i"], a["a"], a.get("description", "")])
    for row in wa.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            cell.border = THIN

    wm = wb.create_sheet("Method")
    for line in [
        ["Likelihood (L)", "1 Rare · 2 Unlikely · 3 Possible · 4 Likely · 5 Almost certain"],
        ["Impact (I)", "1 Negligible · 2 Minor · 3 Moderate · 4 Major · 5 Severe"],
        ["Score", "L × I"],
        ["Bands", "1–4 Low (green) · 5–9 Medium (yellow) · 10–16 High (orange) · 20–25 Critical (red)"],
        ["Treatments", "Mitigate · Accept · Transfer · Avoid"],
        ["Inherent vs residual", "Inherent = before Amanah's controls (as a normal upload site); residual = after"],
        ["Sources", "ISO/IEC 27005:2022; NIST SP 800-30 Rev. 1"],
    ]:
        wm.append(line)
    wm.column_dimensions["A"].width = 22
    wm.column_dimensions["B"].width = 90
    for c in wm["A"]:
        c.font = Font(bold=True)
    out = ROOT / "deliverables" / "Amanah-Risk-Register.xlsx"
    wb.save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()

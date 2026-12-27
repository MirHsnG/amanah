"""Requirement -> test traceability (REPORTS R8.3).

Collects `@pytest.mark.covers("ID", ...)` markers from backend/tests and
requirement-prefixed Vitest test names from frontend/src, and writes
docs/reports/traceability.md (a Markdown table inserted into chapter 11).
"""

from __future__ import annotations

import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ID = r"(?:FR|NFR|INV|AC|UC|T)-[A-Z0-9]+(?:-[0-9]+)?|D-\d+"


def python_tests() -> dict[str, set[str]]:
    out: dict[str, set[str]] = defaultdict(set)
    for f in sorted((ROOT / "backend" / "tests").glob("test_*.py")):
        pending: list[str] = []
        for line in f.read_text(encoding="utf-8").splitlines():
            m = re.search(r"@pytest\.mark\.covers\((.*)\)", line)
            if m:
                pending = re.findall(r'"([^"]+)"', m.group(1))
                continue
            m = re.match(r"\s*def (test_\w+)", line)
            if m and pending:
                for rid in pending:
                    out[rid].add(f"{f.name}::{m.group(1)}")
                pending = []
    return out


def vitest_tests() -> dict[str, set[str]]:
    out: dict[str, set[str]] = defaultdict(set)
    for f in sorted((ROOT / "frontend" / "src").rglob("*.test.ts*")):
        for m in re.finditer(r"\bit\(\s*['\"`]([^'\"`]+)['\"`]", f.read_text(encoding="utf-8")):
            name = m.group(1)
            ids = re.findall(ID, name.split(":")[0])
            for rid in ids:
                out[rid].add(f"{f.name}: {name.split(':', 1)[-1].strip()}")
    return out


def sort_key(rid: str) -> tuple[int, str, int]:
    order = ["INV", "FR", "NFR", "AC", "UC", "T", "D"]
    prefix = rid.split("-")[0]
    num = re.findall(r"\d+", rid)
    return (order.index(prefix) if prefix in order else 9, rid.rsplit("-", 1)[0], int(num[-1]) if num else 0)


def main() -> dict[str, int]:
    py, vt = python_tests(), vitest_tests()
    ids = sorted(set(py) | set(vt), key=sort_key)
    lines = [
        "| Requirement | Backend tests (pytest) | Frontend tests (Vitest) |",
        "| --- | --- | --- |",
    ]
    for rid in ids:
        b = "; ".join(sorted(py.get(rid, set()))) or "–"
        f = "; ".join(sorted(vt.get(rid, set()))) or "–"
        lines.append(f"| {rid} | {b} | {f} |")
    lines.append("")
    lines.append("*Table 11.3: Requirement-to-test traceability, generated from test markers.*")
    (ROOT / "docs" / "reports" / "traceability.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    stats = {
        "requirements": len(ids),
        "backend_tests": len({t for s in py.values() for t in s}),
        "frontend_tests": len({t for s in vt.values() for t in s}),
    }
    print(stats)
    return stats


if __name__ == "__main__":
    main()

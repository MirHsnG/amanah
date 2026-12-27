"""5x5 risk heat maps before and after controls (REPORTS R3.4)."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "deliverables" / "figures"


def band_color(score: int) -> str:
    if score >= 20:
        return "#DC2626"  # critical
    if score >= 10:
        return "#F97316"  # high
    if score >= 5:
        return "#FACC15"  # medium
    return "#4ADE80"  # low


def draw(risks: list[dict], lkey: str, ikey: str, title: str, path: Path) -> None:
    fig, ax = plt.subplots(figsize=(6.2, 5.6), dpi=200)
    cells: dict[tuple[int, int], list[str]] = {}
    for r in risks:
        cells.setdefault((int(r[lkey]), int(r[ikey])), []).append(r["id"].replace("R-", ""))
    for lik in range(1, 6):
        for imp in range(1, 6):
            ax.add_patch(plt.Rectangle((imp - 0.5, lik - 0.5), 1, 1, color=band_color(lik * imp), alpha=0.85))
            ids = cells.get((lik, imp))
            if ids:
                ax.text(imp, lik, "\n".join(", ".join(ids[i : i + 3]) for i in range(0, len(ids), 3)),
                        ha="center", va="center", fontsize=7, color="#0B0B0F")  # fmt: skip
    ax.set_xlim(0.5, 5.5)
    ax.set_ylim(0.5, 5.5)
    ax.set_xticks(range(1, 6), ["Negligible", "Minor", "Moderate", "Major", "Severe"], fontsize=7)
    ax.set_yticks(range(1, 6), ["Rare", "Unlikely", "Possible", "Likely", "Almost\ncertain"], fontsize=7)
    ax.set_xlabel("Impact", fontsize=9)
    ax.set_ylabel("Likelihood", fontsize=9)
    ax.set_title(title, fontsize=11, color="#0B0B0F")
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.set_aspect("equal")
    fig.tight_layout()
    fig.savefig(path, facecolor="white")
    plt.close(fig)


def main() -> None:
    data = json.loads((ROOT / "docs" / "reports" / "risk-register.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    draw(data["risks"], "l", "i", "Inherent risk (before controls)", OUT / "heatmap-inherent.png")
    draw(data["risks"], "rl", "ri", "Residual risk (after controls)", OUT / "heatmap-residual.png")
    print("heat maps written")


if __name__ == "__main__":
    main()

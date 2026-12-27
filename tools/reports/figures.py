"""Static figures: the Amanah logo mark used on the title page and slides."""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Circle, FancyBboxPatch, Polygon  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "deliverables" / "figures"


def logo() -> None:
    fig, ax = plt.subplots(figsize=(2, 2), dpi=300)
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    ax.axis("off")
    ax.add_patch(FancyBboxPatch((0.6, 0.6), 8.8, 8.8, boxstyle="round,pad=0,rounding_size=2.2", color="#2F6BFF"))
    shield = Polygon([(5, 8.4), (8, 7.2), (7.6, 4.2), (5, 1.8), (2.4, 4.2), (2, 7.2)], closed=True, color="white")
    ax.add_patch(shield)
    ax.add_patch(Circle((5, 5.6), 0.95, color="#2F6BFF"))
    ax.add_patch(Polygon([(4.55, 5.2), (5.45, 5.2), (5.75, 3.4), (4.25, 3.4)], closed=True, color="#2F6BFF"))
    OUT.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUT / "logo.png", transparent=True, bbox_inches="tight", pad_inches=0)
    plt.close(fig)


if __name__ == "__main__":
    logo()
    print("logo written")

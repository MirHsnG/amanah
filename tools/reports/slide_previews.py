"""Export each slide of the deck to PNG (for visual checks)."""

import sys
from pathlib import Path

import win32com.client  # type: ignore[import-not-found]

pptx = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
out.mkdir(parents=True, exist_ok=True)
app = win32com.client.DispatchEx("PowerPoint.Application")
try:
    pres = app.Presentations.Open(str(pptx), WithWindow=False)
    for i, slide in enumerate(pres.Slides, 1):
        slide.Export(str(out / f"slide-{i:02d}.png"), "PNG", 1600, 900)
    pres.Close()
finally:
    app.Quit()
print("exported", len(list(out.glob("*.png"))))

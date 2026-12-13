"""Build docs/ShopSense_AI_Presentation.pdf from slides.html via WeasyPrint.

Reproducible build pack (Issue #14, PR #32 review S8):
  - Source: docs/presentation/slides.html + presentation.css
  - Fonts: docs/report/fonts/ (Newsreader, Source Serif 4, Archivo, IBM Plex Mono)
  - Output: docs/ShopSense_AI_Presentation.pdf (fonts embedded by WeasyPrint)

Requires: pip install weasyprint  (+ GTK3 runtime on Windows:
  winget install --source winget -e --id tschoonj.GTKForWindows)
Usage (repo root):  python docs/presentation/build_pdf.py
"""
from pathlib import Path

from weasyprint import HTML

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
HTML_PATH = HERE / "slides.html"
OUT = ROOT / "docs" / "ShopSense_AI_Presentation.pdf"


def main() -> None:
    HTML(filename=str(HTML_PATH), base_url=str(HERE)).write_pdf(str(OUT))
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

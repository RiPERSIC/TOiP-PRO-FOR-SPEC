"""Экспорт SVG-диаграмм в PDF через headless Microsoft Edge.

PlantUML -tpdf требует Batik и падает без него, поэтому PDF собирается
из уже готовых SVG: SVG встраивается в HTML-страницу точного размера,
Chromium печатает её без полей и колонтитулов.

Запуск из корня репозитория:
    python docs/diagrams/export_pdf.py
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
EDGE_CANDIDATES = [
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]
DIAGRAMS = ("use-case", "activity", "class")

HTML = """<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>{name}</title>
<style>
  @page {{ size: {width}px {height}px; margin: 0; }}
  html, body {{ margin: 0; padding: 0; background: #fff; }}
  svg {{ display: block; width: {width}px; height: {height}px; }}
</style>
</head>
<body>
{svg}
</body>
</html>
"""


def find_edge() -> Path:
    for path in EDGE_CANDIDATES:
        if path.exists():
            return path
    found = shutil.which("msedge")
    if found:
        return Path(found)
    raise SystemExit("msedge.exe не найден; укажите путь в EDGE_CANDIDATES")


def svg_size(svg: str) -> tuple[int, int]:
    width = re.search(r'\bwidth="([0-9.]+)px"', svg)
    height = re.search(r'\bheight="([0-9.]+)px"', svg)
    if not width or not height:
        raise SystemExit("в SVG не найдены атрибуты width/height в px")
    return round(float(width.group(1))), round(float(height.group(1)))


def export(edge: Path, name: str) -> Path:
    svg_path = HERE / f"{name}.svg"
    pdf_path = HERE / f"{name}.pdf"
    svg = svg_path.read_text(encoding="utf-8")
    width, height = svg_size(svg)
    # внешний XML-пролог в HTML не нужен
    svg = re.sub(r"<\?xml[^>]*\?>\s*", "", svg)
    html = HTML.format(name=name, width=width, height=height, svg=svg)

    with tempfile.TemporaryDirectory(prefix="toir-diagram-") as tmp:
        html_path = Path(tmp) / f"{name}.html"
        html_path.write_text(html, encoding="utf-8")
        if pdf_path.exists():
            pdf_path.unlink()
        cmd = [
            str(edge),
            "--headless=new",
            "--disable-gpu",
            "--no-pdf-header-footer",
            "--run-all-compositor-stages-before-draw",
            "--virtual-time-budget=3000",
            f"--print-to-pdf={pdf_path}",
            html_path.as_uri(),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        if result.returncode != 0 and not pdf_path.exists():
            raise SystemExit(f"{name}: Edge завершился с кодом {result.returncode}\n{result.stderr}")
    if not pdf_path.exists() or pdf_path.stat().st_size < 10_000:
        size = pdf_path.stat().st_size if pdf_path.exists() else 0
        raise SystemExit(f"{name}: PDF не создан или слишком мал ({size} байт)")
    print(f"{pdf_path.name}: {width}x{height}px, {pdf_path.stat().st_size} байт")
    return pdf_path


def main() -> int:
    edge = find_edge()
    for name in DIAGRAMS:
        export(edge, name)
    return 0


if __name__ == "__main__":
    sys.exit(main())

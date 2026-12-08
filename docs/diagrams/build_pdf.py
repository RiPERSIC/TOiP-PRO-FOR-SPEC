"""Сборка PDF из PlantUML-SVG через Microsoft Edge (headless).

Прямой `plantuml -tpdf` в стандартной сборке требует Batik/FOP и может терять
кириллицу. Этот скрипт печатает уже отрендеренный PlantUML-SVG в PDF, сохраняя
вектор и шрифты Windows.

Запуск из каталога docs/diagrams:
    python build_pdf.py
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAGES = {
    "use-case": ("A4 landscape", "Диаграмма вариантов использования"),
    "activity": ("A4 portrait", "Диаграмма деятельности — жизненный цикл заявки"),
    "class": ("A4 landscape", "Диаграмма классов — модель данных"),
}
EDGE_CANDIDATES = [
    Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
]
HTML = """<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>{title}</title>
<style>
  @page {{ size: {page}; margin: 10mm; }}
  html, body {{ margin: 0; padding: 0; width: 100%; height: 100%; background: #fff; }}
  body {{ display: flex; align-items: center; justify-content: center; }}
  svg {{ width: auto !important; height: auto !important; max-width: 100% !important; max-height: 100% !important; }}
</style></head><body>
{svg}
</body></html>
"""


def find_edge() -> Path:
    for path in EDGE_CANDIDATES:
        if path.exists():
            return path
    found = shutil.which("msedge")
    if found:
        return Path(found)
    raise SystemExit("Не найден Microsoft Edge (msedge.exe).")


def main() -> int:
    edge = find_edge()
    profile = Path(tempfile.gettempdir()) / "toir-edge-profile"
    for name, (page, title) in PAGES.items():
        svg_path = HERE / f"{name}.svg"
        if not svg_path.exists():
            raise SystemExit(f"Нет файла {svg_path}; сначала выполните plantuml -tsvg.")
        svg = svg_path.read_text(encoding="utf-8")
        if svg.startswith("<?xml"):
            svg = svg.split("?>", 1)[1].lstrip()
        html_path = HERE / f".{name}.html"
        html_path.write_text(
            HTML.format(page=page, title=title, svg=svg),
            encoding="utf-8",
        )
        pdf_path = HERE / f"{name}.pdf"
        cmd = [
            str(edge),
            "--headless=new",
            "--disable-gpu",
            "--no-pdf-header-footer",
            f"--user-data-dir={profile}",
            f"--print-to-pdf={pdf_path}",
            html_path.as_uri(),
        ]
        subprocess.run(cmd, check=True, timeout=180)
        html_path.unlink(missing_ok=True)
        print(f"{name}: {pdf_path.stat().st_size} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())

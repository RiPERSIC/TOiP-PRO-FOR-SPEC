"""Экспорт презентации ТОиР-Проф в PDF и PNG через PowerPoint COM.

Запуск:
    python docs/presentation/export_deck.py
    python docs/presentation/export_deck.py --png-dir C:/Windows/Temp/opencode/slides

Требуется установленный Microsoft PowerPoint 2016+.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PPTX = HERE / "TOIR-Prof-presentation.pptx"
PDF = HERE / "TOIR-Prof-presentation.pdf"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--png-dir", type=Path, help="каталог для PNG всех слайдов")
    args = parser.parse_args()

    import win32com.client as win32

    if not PPTX.exists():
        raise SystemExit(f"нет файла {PPTX}; сначала запустите build_deck.py")

    app = win32.DispatchEx("PowerPoint.Application")
    presentation = None
    try:
        presentation = app.Presentations.Open(str(PPTX), WithWindow=False)
        if PDF.exists():
            PDF.unlink()
        presentation.SaveAs(str(PDF), 32)  # ppSaveAsPDF
        print(f"{PDF.name}: {presentation.Slides.Count} слайдов, {PDF.stat().st_size} байт")
        if args.png_dir:
            args.png_dir.mkdir(parents=True, exist_ok=True)
            for index, slide in enumerate(presentation.Slides, start=1):
                target = args.png_dir / f"slide-{index:02d}.png"
                slide.Export(str(target), "PNG", 1600, 900)
            print(f"PNG: {presentation.Slides.Count} файлов в {args.png_dir}")
    finally:
        if presentation is not None:
            presentation.Close()
        app.Quit()
    return 0


if __name__ == "__main__":
    sys.exit(main())

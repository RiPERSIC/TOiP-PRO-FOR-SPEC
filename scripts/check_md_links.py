"""Проверка относительных ссылок в Markdown.

Сканирует все .md вне docs/archive, node_modules, .git, runtime и dist.
Внешние URL, mailto и якоря не проверяются. Битые ссылки печатаются с
файлом и строкой; код возврата 1, если есть ошибки вне исключений.

Запуск из корня репозитория:
    python scripts/check_md_links.py
    python scripts/check_md_links.py --all
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
SKIP_DIRS = {"archive", "node_modules", ".git", "runtime", "dist", "bin", "obj", ".venv", "venv"}
LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
EXCLUDE = {"docs/requirements/IMPLEMENTATION-CHECKLIST.md"}


def markdown_files() -> list[Path]:
    files = []
    for path in ROOT.rglob("*.md"):
        parts = set(path.relative_to(ROOT).parts[:-1])
        if parts & SKIP_DIRS:
            continue
        files.append(path)
    return sorted(files)


def normalize_target(raw: str) -> str | None:
    target = raw.strip()
    if target.startswith("<") and target.endswith(">"):
        target = target[1:-1]
    if not target or target.startswith(("#", "http://", "https://", "mailto:", "tel:", "ftp://")):
        return None
    target = target.split("#", 1)[0].split("?", 1)[0]
    if not target:
        return None
    return unquote(target)


def check(all_links: bool) -> int:
    broken: list[tuple[Path, int, str, Path]] = []
    checked = 0
    for md in markdown_files():
        rel_md = md.relative_to(ROOT).as_posix()
        if not all_links and rel_md in EXCLUDE:
            continue
        for lineno, line in enumerate(md.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            for match in LINK_RE.finditer(line):
                target = normalize_target(match.group(1))
                if target is None:
                    continue
                checked += 1
                destination = (md.parent / target).resolve()
                if not destination.exists():
                    broken.append((md, lineno, match.group(1), destination))
    print(f"Проверено ссылок: {checked}; файлов: {len(markdown_files())}")
    if broken:
        print(f"Битых ссылок: {len(broken)}")
        for md, lineno, raw, destination in broken:
            try:
                shown = destination.relative_to(ROOT)
            except ValueError:
                shown = destination
            print(f"{md.relative_to(ROOT)}:{lineno}: {raw} -> {shown}")
        return 1
    print("Битых относительных ссылок нет.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--all", action="store_true", help="включая IMPLEMENTATION-CHECKLIST.md")
    return check(parser.parse_args().all)


if __name__ == "__main__":
    sys.exit(main())

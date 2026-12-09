"""Автономная проверка веб-клиента ТОиР-Проф: «сидим на сайте» из Python.

Запуск из корня стенда (стенд должен быть поднят через start.cmd):

    python qa/web_scan.py
    python qa/web_scan.py --url http://localhost:5173 --headed
    python qa/web_scan.py --browser msedge --report artifacts/web-scan.json

Скрипт сам открывает браузер, входит демо-администратором, проходит по всем
вкладкам бокового меню, проверяет ключевые блоки и фильтр цехов в аналитике,
после чего печатает итоговую сводку. Код возврата 0 — всё прошло, 1 — есть
ошибки.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from qa.web_checks import (  # noqa: E402
    ARTIFACTS,
    DEFAULT_EMAIL,
    DEFAULT_PASSWORD,
    DEFAULT_URL,
    WebScan,
)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Браузерная проверка веб-клиента ТОиР-Проф")
    parser.add_argument(
        "--url",
        default=os.environ.get("TOIR_WEB_URL", DEFAULT_URL),
        help=f"адрес веб-клиента (по умолчанию {DEFAULT_URL})",
    )
    parser.add_argument(
        "--email",
        default=os.environ.get("TOIR_WEB_EMAIL", DEFAULT_EMAIL),
        help="логин (по умолчанию демо-администратор)",
    )
    parser.add_argument(
        "--password",
        default=os.environ.get("TOIR_WEB_PASSWORD", DEFAULT_PASSWORD),
        help="пароль (по умолчанию демо-пароль стенда)",
    )
    parser.add_argument(
        "--browser",
        choices=["auto", "chromium", "chrome", "msedge"],
        default="auto",
        help="какой браузер запускать (auto: Edge → Chrome → встроенный Chromium)",
    )
    parser.add_argument("--headed", action="store_true", help="показывать окно браузера")
    parser.add_argument(
        "--timeout",
        type=float,
        default=20.0,
        help="таймаут ожидания элементов, секунды (по умолчанию 20)",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=ARTIFACTS / "report.json",
        help="куда записать JSON-отчёт",
    )
    parser.add_argument(
        "--no-report",
        action="store_true",
        help="не сохранять JSON-отчёт",
    )
    return parser.parse_args(argv)


def print_report(report) -> None:
    print()
    print("=" * 78)
    print(f"Проверка веб-клиента: {report.url}")
    print("=" * 78)
    for check in report.checks:
        status = " OK " if check.ok else "FAIL"
        print(f"[{status}] {check.name} — {check.details} ({check.duration:.2f} с)")
    if report.console_errors:
        print()
        print("Ошибки консоли браузера:")
        for error in report.console_errors[:10]:
            print(f"  ! {error}")
        if len(report.console_errors) > 10:
            print(f"  … ещё {len(report.console_errors) - 10}")

    total = len(report.checks)
    print()
    if report.ok:
        print(f"ИТОГ: {report.passed} из {total} проверок пройдено за {report.duration:.1f} с — ошибок нет.")
    else:
        failed = report.failed
        print(
            f"ИТОГ: {report.passed} из {total} проверок пройдено за {report.duration:.1f} с; "
            f"провалено {len(failed)}."
        )
        for check in failed:
            print(f"  FAIL: {check.name} — {check.details}")
        if report.console_errors:
            print(f"  Плюс {len(report.console_errors)} ошибок консоли браузера.")
        if any("429" in error for error in report.console_errors):
            print(
                "  Подсказка: API ограничивает 100 запросов в минуту на пользователя. "
                "Подождите минуту и повторите проверку."
            )
    print("=" * 78)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    scan = WebScan(
        url=args.url,
        email=args.email,
        password=args.password,
        headless=not args.headed,
        browser=args.browser,
        timeout=args.timeout,
    )
    try:
        with scan:
            report = scan.run()
    except KeyboardInterrupt:
        print("\nПрервано пользователем.", file=sys.stderr)
        return 130
    except Exception as error:
        print(f"Не удалось запустить браузерную проверку: {error}", file=sys.stderr)
        return 1

    print_report(report)

    if not args.no_report:
        try:
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(
                json.dumps(report.as_dict(), ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            print(f"JSON-отчёт: {args.report}")
        except OSError as error:
            print(f"Не удалось сохранить отчёт: {error}", file=sys.stderr)

    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

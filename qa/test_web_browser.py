"""Pytest-обёртка браузерных проверок веб-клиента.

По умолчанию пропускается: нужен поднятый стенд и Playwright. Запуск:

    python -m pytest qa/test_web_browser.py --web --tb=short

или через ``test-python.cmd -Web``. Адрес и учётные данные берутся из
``TOIR_WEB_URL`` / ``TOIR_WEB_EMAIL`` / ``TOIR_WEB_PASSWORD``.
"""

from __future__ import annotations

import os

import pytest

pytest.importorskip("playwright.sync_api", reason="Установите playwright из qa/requirements-web.txt")

from qa.web_checks import DEFAULT_EMAIL, DEFAULT_PASSWORD, DEFAULT_URL, WebScan  # noqa: E402


@pytest.mark.web
def test_web_client_smoke() -> None:
    scan = WebScan(
        url=os.environ.get("TOIR_WEB_URL", DEFAULT_URL),
        email=os.environ.get("TOIR_WEB_EMAIL", DEFAULT_EMAIL),
        password=os.environ.get("TOIR_WEB_PASSWORD", DEFAULT_PASSWORD),
        headless=os.environ.get("TOIR_WEB_HEADED", "") != "1",
        browser=os.environ.get("TOIR_WEB_BROWSER", "auto"),
    )
    with scan:
        report = scan.run()

    lines = [
        f"{'OK' if check.ok else 'FAIL'} · {check.name} — {check.details}"
        for check in report.checks
    ]
    if report.console_errors:
        lines.append("Ошибки консоли: " + "; ".join(report.console_errors[:5]))
    summary = "\n".join(lines)
    assert report.ok, f"Браузерная проверка нашла проблемы:\n{summary}"
    assert report.passed == len(report.checks)

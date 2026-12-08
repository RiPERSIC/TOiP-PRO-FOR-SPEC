"""Пересъёмка веб-скриншотов ТОиР-Проф через Playwright + Microsoft Edge.

Требования:
    pip install playwright
    playwright install msedge   # или установленный Edge через channel="msedge"

Перед запуском стенд должен быть поднят (start.cmd), демо-данные загружены.
Запуск из корня репозитория:
    python docs/screenshots/capture_web.py
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAGES = {
    "web-dashboard.png": "/",
    "web-analytics.png": "/analytics",
    "web-work-orders.png": "/work-orders",
    "web-equipment.png": "/equipment",
    "web-reports.png": "/reports",
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://localhost:5173")
    parser.add_argument("--email", default="admin@toir-prof.ru")
    parser.add_argument("--password", default="toir2027")
    parser.add_argument("--out", type=Path, default=HERE)
    args = parser.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise SystemExit("нет playwright: pip install playwright && playwright install msedge")

    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(
            viewport={"width": 1440, "height": 1000},
            device_scale_factor=1,
            locale="ru-RU",
        )
        page = context.new_page()
        page.goto(f"{args.base_url}/login", wait_until="networkidle")
        page.fill("#login-email", args.email)
        page.fill("#login-password", args.password)
        page.click("button[type=submit]")
        page.wait_for_selector('aside[aria-label="Основная навигация"]', timeout=20_000)

        for name, route in PAGES.items():
            page.goto(f"{args.base_url}{route}", wait_until="networkidle")
            page.wait_for_timeout(1200)  # дождаться графиков и таблиц
            page.screenshot(path=str(args.out / name), full_page=False)
            print(f"{name}: {page.url}")

        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

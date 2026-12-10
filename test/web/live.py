#!/usr/bin/env python3
"""Живой прогон в обычном окне Edge/Chrome через CDP.

Скрипт открывает настоящий браузер (не headless), подключается к нему по
протоколу DevTools и выполняет те же проверки, что и run.py. Окно остаётся
открытым после прогона, чтобы можно было посмотреть результат.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
DEFAULT_URL = os.getenv(
    "TOIR_WEB_URL", "https://toip-pro-for-spec-web.onrender.com"
).rstrip("/")


def find_browser(name: str) -> str:
    win_roots = [
        os.environ.get("ProgramFiles(x86)"),
        os.environ.get("ProgramFiles"),
        os.environ.get("LOCALAPPDATA"),
    ]
    win_rel = {
        "edge": r"Microsoft\Edge\Application\msedge.exe",
        "chrome": r"Google\Chrome\Application\chrome.exe",
    }
    if sys.platform == "win32":
        for root in win_roots:
            if not root:
                continue
            candidate = Path(root) / win_rel[name]
            if candidate.exists():
                return str(candidate)

    if sys.platform == "darwin":
        mac = {
            "edge": "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "chrome": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        }
        if Path(mac[name]).exists():
            return mac[name]

    commands = {
        "edge": ["microsoft-edge", "microsoft-edge-stable"],
        "chrome": ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"],
    }[name]
    for command in commands:
        found = shutil.which(command)
        if found:
            return found
    raise SystemExit(
        f"Не найден {name}. Установите Edge/Chrome или укажите --browser другим именем."
    )


def wait_cdp(port: int, timeout: float = 60.0) -> dict:
    deadline = time.time() + timeout
    last_error: Exception | None = None
    url = f"http://127.0.0.1:{port}/json/version"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                return json.load(response)
        except Exception as exc:  # noqa: BLE001 - браузер стартует не сразу
            last_error = exc
            time.sleep(0.5)
    raise SystemExit(
        f"Браузер не открыл порт отладки {port} за {timeout:.0f} с.\n"
        f"Последняя ошибка: {last_error}"
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Открыть настоящий браузер и прогнать проверки с кликами."
    )
    parser.add_argument(
        "--browser", choices=["auto", "edge", "chrome"], default="auto",
        help="какой браузер открыть (по умолчанию Edge, иначе Chrome)",
    )
    parser.add_argument("--port", type=int, default=9222, help="порт отладки CDP")
    parser.add_argument("--url", default=DEFAULT_URL, help="адрес сайта")
    parser.add_argument(
        "--profile", default=str(HERE / ".live-profile"),
        help="каталог профиля браузера (по умолчанию временный рядом с тестами)",
    )
    parser.add_argument(
        "--keep-profile", action="store_true",
        help="не очищать профиль перед запуском",
    )
    parser.add_argument(
        "--attach", action="store_true",
        help="не запускать браузер, а подключиться к уже открытому с --remote-debugging-port",
    )
    parser.add_argument(
        "--close", action="store_true",
        help="закрыть браузер после проверок (по умолчанию окно остаётся)",
    )
    parser.add_argument(
        "--slowmo", type=int, default=0, help="задержка между действиями, мс",
    )
    args, extra = parser.parse_known_args()

    browser_name = args.browser
    if browser_name == "auto":
        try:
            executable = find_browser("edge")
            browser_name = "edge"
        except SystemExit:
            executable = find_browser("chrome")
            browser_name = "chrome"
    else:
        executable = find_browser(browser_name)

    profile = Path(args.profile).expanduser().resolve()
    process = None
    if not args.attach:
        if not args.keep_profile and profile.exists():
            shutil.rmtree(profile, ignore_errors=True)
        profile.mkdir(parents=True, exist_ok=True)
        print(f"Открываю {browser_name}: {executable}")
        print(f"Профиль: {profile}")
        print(f"Сайт: {args.url}")
        process = subprocess.Popen(
            [
                executable,
                f"--remote-debugging-port={args.port}",
                f"--user-data-dir={profile}",
                "--no-first-run",
                "--no-default-browser-check",
                args.url,
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    else:
        print(f"Подключаюсь к уже открытому браузеру на порту {args.port}")

    info = wait_cdp(args.port)
    print(f"Подключение установлено: {info.get('Browser', 'Chromium')}")
    print("=" * 72)

    os.environ["TOIR_CDP_URL"] = f"http://127.0.0.1:{args.port}"
    os.environ["TOIR_WEB_URL"] = args.url
    os.environ["TOIR_SLOWMO"] = str(args.slowmo)
    os.environ.pop("TOIR_HEADED", None)

    code = pytest.main([str(HERE), "-s", "-v", "--tb=short", *extra])

    print("=" * 72)
    if process is not None and args.close:
        print("Закрываю браузер ...")
        process.terminate()
        time.sleep(1)
    else:
        print("Окно браузера оставлено открытым — можно посмотреть результат.")
        print("Закройте его вручную, когда закончите.")
    print("Готово. Код выхода:", code)
    return int(code)


if __name__ == "__main__":
    raise SystemExit(main())

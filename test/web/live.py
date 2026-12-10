#!/usr/bin/env python3
"""Живой прогон в обычном окне Edge/Chrome.

Скрипт открывает настоящий браузер (не headless), подключается к нему через
порт отладки и выполняет те же проверки, что и run.py. Окно остаётся
открытым после прогона, чтобы можно было посмотреть результат.
"""

import argparse
import os
import time
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
DEFAULT_URL = os.getenv(
    "TOIR_WEB_URL", "https://toip-pro-for-spec-web.onrender.com"
).rstrip("/")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Открыть настоящий браузер и прогнать проверки с кликами."
    )
    parser.add_argument(
        "--browser",
        choices=["auto", "edge", "chrome"],
        default="auto",
        help="какой браузер открыть (по умолчанию Edge, иначе Chrome)",
    )
    parser.add_argument("--port", type=int, default=9222, help="порт отладки браузера")
    parser.add_argument("--url", default=DEFAULT_URL, help="адрес сайта")
    parser.add_argument(
        "--profile",
        default=str(HERE / ".live-profile"),
        help="каталог профиля браузера (по умолчанию рядом с тестами)",
    )
    parser.add_argument(
        "--keep-profile",
        action="store_true",
        help="не очищать профиль перед запуском",
    )
    parser.add_argument(
        "--attach",
        action="store_true",
        help="не запускать браузер, а подключиться к уже открытому с портом отладки",
    )
    parser.add_argument(
        "--close",
        action="store_true",
        help="закрыть браузер после проверок (по умолчанию окно остаётся)",
    )
    parser.add_argument(
        "--slowmo",
        type=int,
        default=0,
        help="задержка между действиями, мс",
    )
    args, extra = parser.parse_known_args()

    # Настройки читаются при импорте, поэтому переменные окружения нужно
    # выставить до импорта browser/settings — иначе pytest уйдёт в headless.
    os.environ["TOIR_DEBUGGER_ADDRESS"] = f"127.0.0.1:{args.port}"
    os.environ["TOIR_BROWSER"] = args.browser
    os.environ["TOIR_WEB_URL"] = args.url
    os.environ["TOIR_SLOWMO"] = str(args.slowmo)
    os.environ.pop("TOIR_HEADED", None)

    from browser import (  # noqa: PLC0415 - импорт после настройки окружения
        cleanup_profile,
        find_browser,
        launch_browser,
        port_in_use,
        stop_process,
    )

    name, executable = find_browser(args.browser)
    profile = Path(args.profile).expanduser().resolve()
    process = None

    if args.attach:
        if not port_in_use(args.port):
            raise SystemExit(
                f"На порту {args.port} нет открытого браузера. "
                "Запустите его с --remote-debugging-port или уберите --attach."
            )
        print(f"Подключаюсь к уже открытому браузеру на порту {args.port}")
    else:
        if port_in_use(args.port):
            raise SystemExit(
                f"Порт {args.port} уже занят. Укажите другой: --port 9223"
            )
        if not args.keep_profile:
            cleanup_profile(profile)
        print(f"Открываю {name}: {executable}")
        print(f"Профиль: {profile}")
        print(f"Сайт: {args.url}")
        process, profile, args.port = launch_browser(
            name,
            executable,
            False,
            args.url,
            port=args.port,
            profile=profile,
        )

    print("=" * 72)

    code = pytest.main([str(HERE), "-s", "-v", "--tb=short", *extra])

    print("=" * 72)
    if process is not None and args.close:
        print("Закрываю браузер ...")
        stop_process(process)
        if not args.keep_profile:
            cleanup_profile(profile)
        time.sleep(0.5)
    else:
        print("Окно браузера оставлено открытым — можно посмотреть результат.")
        print("Закройте его вручную, когда закончите.")
    print("Готово. Код выхода:", code)
    return int(code)


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Запуск браузерных проверок ТОиР-Проф без PowerShell и bat-файлов."""

import os
import sys
import time

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))


def main() -> int:
    args = sys.argv[1:]

    if "--headed" in args:
        args.remove("--headed")
        os.environ["TOIR_HEADED"] = "1"

    if "--slowmo" in args:
        index = args.index("--slowmo")
        if index + 1 >= len(args):
            print("После --slowmo укажите задержку в миллисекундах, например --slowmo 500")
            return 2
        os.environ["TOIR_SLOWMO"] = args[index + 1]
        del args[index : index + 2]

    url = os.getenv("TOIR_WEB_URL", "https://toip-pro-for-spec-web.onrender.com")
    headed = os.getenv("TOIR_HEADED", "").strip().lower() in {"1", "true", "yes"}
    print("=" * 72)
    print("ТОиР-Проф · проверка веб-интерфейса в браузере")
    print("Сайт:", url)
    print("Окно браузера:", "да" if headed else "нет (headless)")
    if os.getenv("TOIR_SLOWMO"):
        print("Замедление:", os.getenv("TOIR_SLOWMO"), "мс")
    print("Запуск:", time.strftime("%d.%m.%Y %H:%M:%S"))
    print("=" * 72)
    code = pytest.main([HERE, "-s", "-v", "--tb=short", *args])
    print("\nГотово. Код выхода:", code)
    return int(code)


if __name__ == "__main__":
    raise SystemExit(main())

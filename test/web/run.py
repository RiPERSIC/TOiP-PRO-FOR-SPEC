#!/usr/bin/env python3
"""Запуск браузерных проверок ТОиР-Проф без PowerShell и bat-файлов."""

import os
import sys
import time

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))


def main() -> int:
    url = os.getenv("TOIR_WEB_URL", "https://toip-pro-for-spec-web.onrender.com")
    print("=" * 72)
    print("ТОиР-Проф · проверка веб-интерфейса в браузере")
    print("Сайт:", url)
    print("Запуск:", time.strftime("%d.%m.%Y %H:%M:%S"))
    print("=" * 72)
    code = pytest.main([HERE, "-s", "-v", "--tb=short", *sys.argv[1:]])
    print("\nГотово. Код выхода:", code)
    return int(code)


if __name__ == "__main__":
    raise SystemExit(main())

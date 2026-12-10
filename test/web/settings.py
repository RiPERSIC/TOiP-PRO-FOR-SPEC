"""Настройки браузерных проверок (читаются из переменных окружения)."""

import os

BASE_URL = os.getenv(
    "TOIR_WEB_URL", "https://toip-pro-for-spec-web.onrender.com"
).rstrip("/")
EMAIL = os.getenv("TOIR_EMAIL", "admin@toir-prof.ru")
PASSWORD = os.getenv("TOIR_PASSWORD", "toir2027")
HEADLESS = os.getenv("TOIR_HEADED", "").strip().lower() not in {"1", "true", "yes"}
SLOWMO = int(os.getenv("TOIR_SLOWMO", "0") or "0")

# auto — сначала Edge, затем Chrome; можно зафиксировать edge или chrome.
BROWSER = os.getenv("TOIR_BROWSER", "auto").strip().lower()

# Если задан адрес отладки, Selenium подключается к уже открытому браузеру.
DEBUGGER_ADDRESS = os.getenv("TOIR_DEBUGGER_ADDRESS", "").strip()

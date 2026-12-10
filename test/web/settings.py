"""Настройки браузерных проверок (читаются из переменных окружения)."""

import os

BASE_URL = os.getenv(
    "TOIR_WEB_URL", "https://toip-pro-for-spec-web.onrender.com"
).rstrip("/")
EMAIL = os.getenv("TOIR_EMAIL", "admin@toir-prof.ru")
PASSWORD = os.getenv("TOIR_PASSWORD", "toir2027")
HEADLESS = os.getenv("TOIR_HEADED", "").strip().lower() not in {"1", "true", "yes"}
SLOWMO = int(os.getenv("TOIR_SLOWMO", "0") or "0")
CDP_URL = os.getenv("TOIR_CDP_URL", "").strip()

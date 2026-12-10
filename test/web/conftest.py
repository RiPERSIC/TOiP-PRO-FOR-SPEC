"""Общие фикстуры браузерных проверок ТОиР-Проф.

Проверки открывают реальный сайт в настоящем Edge/Chrome, входят через форму
и кликают по интерфейсу. По умолчанию используется опубликованный стенд;
адрес можно переопределить переменной окружения TOIR_WEB_URL.
"""

import re
import time
from collections import deque
from pathlib import Path

import pytest
from selenium.common.exceptions import WebDriverException

from browser import BrowserSession
from settings import BASE_URL, BROWSER, DEBUGGER_ADDRESS, HEADLESS, SLOWMO

# Лимит API — 100 запросов в минуту на пользователя. Держимся ниже, чтобы
# длинный прогон не упирался в 429 и не ждал ответа впустую.
RATE_LIMIT = 75
RATE_WINDOW = 60.0

# Забирает из sessionStorage накопленные страницей запросы и очищает список.
_DRAIN_JS = """
const key = '__toir_api';
let raw = null;
try { raw = sessionStorage.getItem(key); } catch (e) {}
let items = [];
try { items = raw ? JSON.parse(raw) : []; } catch (e) { items = []; }
try { sessionStorage.setItem(key, '[]'); } catch (e) {}
return items;
"""


class ApiRateGuard:
    """Считает запросы к /api/v1 и делает паузу перед превышением лимита."""

    def __init__(self, driver) -> None:
        self.driver = driver
        self.times: deque[float] = deque()
        self.urls: list[str] = []
        self.total = 0

    def drain(self) -> list[str]:
        """Достаёт новые запросы со страницы и возвращает их URL."""
        try:
            entries = self.driver.execute_script(_DRAIN_JS) or []
        except WebDriverException:
            return []

        new_urls: list[str] = []
        now = time.time()
        for entry in entries:
            try:
                url = str(entry.get("url", ""))
                at = float(entry.get("at", 0)) / 1000.0
            except Exception:  # noqa: BLE001 - запись могла быть повреждена
                continue
            if "/api/v1/" not in url or "/api/v1/events" in url:
                continue
            self.times.append(at or now)
            self.urls.append(url)
            new_urls.append(url)
            self.total += 1

        self._trim(now)
        return new_urls

    def _trim(self, now: float | None = None) -> None:
        now = time.time() if now is None else now
        while self.times and now - self.times[0] > RATE_WINDOW:
            self.times.popleft()

    def wait_if_needed(self) -> None:
        self.drain()
        self._trim()
        while len(self.times) >= RATE_LIMIT:
            # Ждём, пока из окна уйдёт столько запросов, чтобы остаться
            # ниже собственного порога (сервер разрешает 100 в минуту).
            excess = len(self.times) - RATE_LIMIT + 1
            oldest = self.times[excess - 1]
            delay = RATE_WINDOW - (time.time() - oldest) + 0.5
            if delay <= 0:
                self.times.popleft()
                continue
            print(
                f"\n[ЛИМИТ API] {len(self.times)} запросов за минуту, "
                f"пауза {delay:.0f} с, чтобы не получить 429 ...",
                flush=True,
            )
            time.sleep(delay)
            self.drain()
            self._trim()


class BrowserLogs:
    """Собирает сообщения браузера, чтобы проверять ошибки JavaScript."""

    def __init__(self, driver) -> None:
        self.driver = driver
        self.items: list[str] = []

    def drain(self) -> list[str]:
        try:
            entries = self.driver.get_log("browser")
        except WebDriverException:
            return self.items
        for entry in entries:
            message = str(entry.get("message", "")).strip()
            if message:
                self.items.append(message)
        return self.items

    def js_errors(self) -> list[str]:
        self.drain()
        return [
            message
            for message in self.items
            if "Uncaught" in message or "Unhandled promise rejection" in message
        ]


def pytest_configure(config):
    print("\n" + "=" * 72)
    print("ТОиР-Проф · браузерные проверки веб-интерфейса (Selenium)")
    print("Сайт:", BASE_URL)
    if DEBUGGER_ADDRESS:
        mode = "подключение к открытому окну браузера"
    elif HEADLESS:
        mode = "без окна (headless)"
    else:
        mode = "с окном браузера"
    print("Режим:", mode)
    print("Браузер:", BROWSER)
    if SLOWMO:
        print("Замедление действий:", f"{SLOWMO} мс")
    print("=" * 72 + "\n", flush=True)


def pytest_terminal_summary(terminalreporter):
    passed = len(terminalreporter.stats.get("passed", []))
    failed = len(terminalreporter.stats.get("failed", []))
    errors = len(terminalreporter.stats.get("error", []))
    skipped = len(terminalreporter.stats.get("skipped", []))
    print("\n" + "-" * 72)
    print(
        f"ИТОГ: пройдено {passed}, провалено {failed}, "
        f"ошибок {errors}, пропущено {skipped}"
    )
    if failed or errors:
        print("Есть проблемы — смотрите список выше и скриншоты в test/web/artifacts.")
    elif passed == 0:
        print("Тесты не запускались.")
    else:
        print("Все проверки прошли: интерфейс кликается и отвечает как ожидается.")
    print("-" * 72)


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    """При падении теста сохраняет снимок экрана рядом с отчётом."""
    outcome = yield
    report = outcome.get_result()
    if report.when != "call" or not report.failed:
        return
    driver = item.funcargs.get("page") or item.funcargs.get("driver")
    if driver is None:
        return
    artifacts = Path(__file__).parent / "artifacts"
    artifacts.mkdir(exist_ok=True)
    name = re.sub(r"[^0-9A-Za-zа-яА-Я_-]+", "_", item.name)[:80] + ".png"
    try:
        driver.save_screenshot(str(artifacts / name))
        print(f"\nСнимок ошибки: {artifacts / name}", flush=True)
    except Exception:  # noqa: BLE001 - снимок не должен маскировать ошибку теста
        pass


@pytest.fixture(scope="session")
def browser_session():
    session = BrowserSession()
    print(
        f"[БРАУЗЕР] запущен: {session.name} ({session.executable})",
        flush=True,
    )
    yield session
    session.close()


@pytest.fixture(scope="session")
def driver(browser_session):
    return browser_session.driver


@pytest.fixture(scope="session")
def guard(driver) -> ApiRateGuard:
    return ApiRateGuard(driver)


@pytest.fixture(scope="session")
def logs(driver) -> BrowserLogs:
    return BrowserLogs(driver)


@pytest.fixture(autouse=True)
def _throttle(guard: ApiRateGuard):
    """Перед каждым тестом проверяем, не пора ли подождать лимит API."""
    guard.wait_if_needed()
    yield


@pytest.fixture(scope="session")
def page(driver):
    """Одна сессия администратора на весь прогон."""
    from ui import login

    login(driver)
    yield driver

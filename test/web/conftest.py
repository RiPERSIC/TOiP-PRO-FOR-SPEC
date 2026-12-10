"""Общие фикстуры браузерных проверок ТОиР-Проф.

Проверки открывают реальный сайт в настоящем браузере, входят через форму и
кликают по интерфейсу. По умолчанию используется опубликованный стенд;
адрес можно переопределить переменной окружения TOIR_WEB_URL.
"""

import re
import time
from collections import deque
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

from settings import BASE_URL, EMAIL, PASSWORD, HEADLESS, SLOWMO, CDP_URL

# Лимит API — 100 запросов в минуту на пользователя. Держимся ниже, чтобы
# длинный прогон не упирался в 429 и не ждал ответа впустую.
RATE_LIMIT = 75
RATE_WINDOW = 60.0


class ApiRateGuard:
    """Считает запросы к /api/v1 и делает паузу перед превышением лимита."""

    def __init__(self) -> None:
        self.times: deque[float] = deque()
        self.total = 0

    def note(self, request) -> None:
        if "/api/v1/" in request.url and request.method != "OPTIONS":
            self.times.append(time.monotonic())
            self.total += 1
            self._trim()

    def _trim(self) -> None:
        now = time.monotonic()
        while self.times and now - self.times[0] > RATE_WINDOW:
            self.times.popleft()

    def wait_if_needed(self) -> None:
        self._trim()
        if len(self.times) < RATE_LIMIT:
            return
        delay = RATE_WINDOW - (time.monotonic() - self.times[0]) + 1.0
        if delay > 0:
            print(
                f"\n[ЛИМИТ API] {len(self.times)} запросов за минуту, "
                f"пауза {delay:.0f} с, чтобы не получить 429 ...",
                flush=True,
            )
            time.sleep(delay)
        self._trim()


def pytest_configure(config):
    print("\n" + "=" * 72)
    print("ТОиР-Проф · браузерные проверки веб-интерфейса")
    print("Сайт:", BASE_URL)
    if CDP_URL:
        mode = "подключение к открытому окну браузера (CDP)"
    elif HEADLESS:
        mode = "без окна (headless)"
    else:
        mode = "с окном браузера"
    print("Режим:", mode)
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
    page = item.funcargs.get("page")
    if page is None:
        return
    artifacts = Path(__file__).parent / "artifacts"
    artifacts.mkdir(exist_ok=True)
    name = re.sub(r"[^0-9A-Za-zа-яА-Я_-]+", "_", item.name)[:80] + ".png"
    try:
        page.screenshot(path=str(artifacts / name), full_page=True)
        print(f"\nСнимок ошибки: {artifacts / name}", flush=True)
    except Exception:  # noqa: BLE001 - снимок не должен маскировать ошибку теста
        pass


@pytest.fixture(scope="session")
def guard() -> ApiRateGuard:
    return ApiRateGuard()


@pytest.fixture(autouse=True)
def _throttle(guard: ApiRateGuard):
    """Перед каждым тестом проверяем, не пора ли подождать лимит API."""
    guard.wait_if_needed()
    yield


@pytest.fixture(scope="session")
def pw():
    with sync_playwright() as playwright:
        yield playwright


@pytest.fixture(scope="session")
def browser(pw):
    if CDP_URL:
        instance = pw.chromium.connect_over_cdp(CDP_URL)
        print(f"[БРАУЗЕР] подключён к открытому окну: {CDP_URL}", flush=True)
        yield instance
        # Браузер пользователя не закрываем: отключаемся от него.
        return

    errors: list[str] = []
    instance = None
    chosen = ""
    for options in (
        {"channel": "msedge"},
        {"channel": "chrome"},
        {},
    ):
        try:
            instance = pw.chromium.launch(
                headless=HEADLESS, slow_mo=SLOWMO, **options
            )
            chosen = options.get("channel", "встроенный chromium")
            break
        except Exception as exc:  # noqa: BLE001 - нужен перебор вариантов
            errors.append(f"{options}: {exc}")
    if instance is None:
        raise RuntimeError(
            "Не удалось запустить браузер. Установите его командой:\n"
            "  python -m playwright install chromium\n"
            "или поставьте Microsoft Edge / Google Chrome.\n"
            + "\n".join(errors)
        )
    print(f"[БРАУЗЕР] запущен: {chosen}", flush=True)
    yield instance
    instance.close()


@pytest.fixture(scope="session")
def console_errors() -> list[str]:
    return []


def attach_console(page, sink: list[str]) -> None:
    page.on(
        "console",
        lambda message: sink.append("console: " + message.text)
        if message.type == "error"
        else None,
    )
    page.on("pageerror", lambda error: sink.append("pageerror: " + str(error)))


@pytest.fixture(scope="session")
def context(browser, guard):
    if CDP_URL:
        if not browser.contexts:
            raise RuntimeError(
                "В подключённом браузере нет ни одного контекста. "
                "Откройте в нём хотя бы одну вкладку."
            )
        ctx = browser.contexts[0]
        ctx.on("request", guard.note)
        yield ctx
        return

    ctx = browser.new_context(
        viewport={"width": 1440, "height": 1000},
        locale="ru-RU",
        timezone_id="Europe/Moscow",
    )
    ctx.on("request", guard.note)
    # Поток SSE не участвует в проверках, а на стенде он упирается в CORS и
    # создаёт лишние повторы. Отвечаем 204 — EventSource прекращает переподключения.
    ctx.route("**/api/v1/events*", lambda route: route.fulfill(status=204))
    yield ctx
    ctx.close()


@pytest.fixture(scope="session")
def page(context, console_errors):
    from ui import login

    if CDP_URL and context.pages:
        page = context.pages[0]
        try:
            page.set_viewport_size({"width": 1440, "height": 1000})
        except Exception:  # noqa: BLE001 - размер окна не критичен для проверок
            pass
    else:
        page = context.new_page()
    page.route("**/api/v1/events*", lambda route: route.fulfill(status=204))
    attach_console(page, console_errors)
    login(page)
    yield page
    if not CDP_URL:
        page.close()

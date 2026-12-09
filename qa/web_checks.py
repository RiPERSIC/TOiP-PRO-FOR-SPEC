"""Сценарии проверки веб-клиента ТОиР-Проф через настоящий браузер.

Модуль используется двумя входами:
- ``qa/web_scan.py`` — автономный прогон с итоговой сводкой;
- ``qa/test_web_browser.py`` — те же проверки внутри pytest.

Playwright управляет Chromium/Edge: вход через форму, переходы по боковому
меню, проверка заголовков и ключевых блоков, регрессия мультиселекта цехов
в «Аналитике». Все проверки идут по живому стенду (по умолчанию
http://localhost:5173).
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse

from playwright.sync_api import Browser, Page, Playwright, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_URL = "http://localhost:5173"
DEFAULT_EMAIL = "admin@toir-prof.ru"
DEFAULT_PASSWORD = "toir2027"
ARTIFACTS = ROOT / "artifacts" / "web-scan"

NAV_ITEMS = [
    ("Дашборд", "/", "Дашборд руководителя"),
    ("Аналитика", "/analytics", "Аналитика"),
    ("Заявки", "/work-orders", "Заявки"),
    ("Оборудование", "/equipment", "Оборудование"),
    ("График ТО", "/schedule", "График планового ТО"),
    ("Справочники", "/references", "Справочники"),
    ("Отчёты", "/reports", "Отчёты"),
    ("Пользователи", "/users", "Пользователи"),
]

REFERENCES_TABS = ["Виды ТО", "Материалы", "Бригады"]


class WebCheckError(AssertionError):
    """Проверка не прошла; текст попадает в итоговую сводку."""


@dataclass
class CheckResult:
    name: str
    ok: bool
    details: str = ""
    duration: float = 0.0


@dataclass
class ScanReport:
    url: str
    started_at: str
    duration: float = 0.0
    checks: list[CheckResult] = field(default_factory=list)
    console_errors: list[str] = field(default_factory=list)
    api_requests: int = 0

    @property
    def passed(self) -> int:
        return sum(1 for check in self.checks if check.ok)

    @property
    def failed(self) -> list[CheckResult]:
        return [check for check in self.checks if not check.ok]

    @property
    def ok(self) -> bool:
        return not self.failed and not self.console_errors

    def as_dict(self) -> dict:
        return {
            "url": self.url,
            "started_at": self.started_at,
            "duration": round(self.duration, 3),
            "summary": {
                "total": len(self.checks),
                "passed": self.passed,
                "failed": len(self.failed),
                "console_errors": len(self.console_errors),
                "api_requests": self.api_requests,
                "ok": self.ok,
            },
            "checks": [
                {
                    "name": check.name,
                    "ok": check.ok,
                    "details": check.details,
                    "duration": round(check.duration, 3),
                }
                for check in self.checks
            ],
            "console_errors": self.console_errors,
        }


def _launch_browser(playwright: Playwright, choice: str, headless: bool) -> Browser:
    """Запускает браузер: Edge/Chrome из системы или встроенный Chromium."""
    attempts: list[str] = []

    def launch(channel: str | None = None) -> Browser:
        if channel:
            return playwright.chromium.launch(channel=channel, headless=headless)
        return playwright.chromium.launch(headless=headless)

    if choice in {"msedge", "edge"}:
        return launch("msedge")
    if choice == "chrome":
        return launch("chrome")
    if choice == "chromium":
        return launch()

    for channel in ("msedge", "chrome"):
        try:
            return launch(channel)
        except Exception as error:  # браузер не установлен — пробуем следующий
            attempts.append(f"{channel}: {error}")
    try:
        return launch()
    except Exception as error:
        attempts.append(f"chromium: {error}")
    raise RuntimeError(
        "Не удалось запустить браузер. Установите Microsoft Edge/Chrome "
        "или выполните `playwright install chromium`.\n" + "\n".join(attempts)
    )


class WebScan:
    """Один браузерный сеанс и набор проверок веб-клиента."""

    def __init__(
        self,
        url: str = DEFAULT_URL,
        email: str = DEFAULT_EMAIL,
        password: str = DEFAULT_PASSWORD,
        *,
        headless: bool = True,
        browser: str = "auto",
        timeout: float = 20.0,
        artifacts: Path = ARTIFACTS,
    ) -> None:
        self.url = url.rstrip("/")
        self.email = email
        self.password = password
        self.headless = headless
        self.browser_choice = browser
        self.timeout = timeout
        self.artifacts = artifacts
        self.playwright: Playwright | None = None
        self.browser: Browser | None = None
        self.page: Page | None = None
        self.console_errors: list[str] = []
        self.requests: list[str] = []
        self._errors_since_mark = 0

    # ---------- инфраструктура ----------

    def __enter__(self) -> "WebScan":
        self.start()
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()

    def start(self) -> None:
        self.playwright = sync_playwright().start()
        self.browser = _launch_browser(self.playwright, self.browser_choice, self.headless)
        context = self.browser.new_context(
            viewport={"width": 1440, "height": 1000},
            locale="ru-RU",
            timezone_id="Europe/Moscow",
        )
        self.page = context.new_page()
        self.page.set_default_timeout(self.timeout * 1000)
        self.page.on("console", self._on_console)
        self.page.on("pageerror", lambda error: self.console_errors.append(f"pageerror: {error}"))
        self.page.on("request", self._on_request)

    def close(self) -> None:
        if self.browser is not None:
            self.browser.close()
            self.browser = None
        if self.playwright is not None:
            self.playwright.stop()
            self.playwright = None

    def _on_console(self, message) -> None:  # noqa: ANN001 — тип Playwright
        if message.type == "error":
            self.console_errors.append(f"{self.page.url if self.page else ''}: {message.text}")

    def _on_request(self, request) -> None:  # noqa: ANN001 — тип Playwright
        if "/api/v1/" in request.url:
            self.requests.append(request.url)

    def mark_errors(self) -> None:
        """Запоминает позицию в журнале: ожидаемые ошибки входа не считаются."""
        self._errors_since_mark = len(self.console_errors)

    def errors_after_mark(self) -> list[str]:
        return self.console_errors[self._errors_since_mark :]

    @property
    def page_required(self) -> Page:
        if self.page is None:
            raise RuntimeError("Браузер не запущен: вызовите start()")
        return self.page

    def _screenshot(self, name: str) -> Path | None:
        try:
            self.artifacts.mkdir(parents=True, exist_ok=True)
            safe = re.sub(r"[^0-9A-Za-zА-Яа-яЁё_-]+", "-", name).strip("-")[:80]
            path = self.artifacts / f"{datetime.now():%Y%m%d-%H%M%S}-{safe}.png"
            self.page_required.screenshot(path=str(path), full_page=True)
            return path
        except Exception:
            return None

    def _wait_settled(self, wait_for_skeletons: bool = True) -> None:
        page = self.page_required
        page.wait_for_load_state("domcontentloaded")
        if wait_for_skeletons:
            try:
                page.wait_for_function(
                    "() => !document.querySelector('.ui-skeleton')", timeout=self.timeout * 1000
                )
            except Exception:
                pass
        try:
            page.wait_for_function(
                "() => !document.querySelector('.ui-spinner')", timeout=5000
            )
        except Exception:
            pass

    # ---------- атомарные действия ----------

    def open_login(self) -> None:
        self.page_required.goto(self.url + "/login", wait_until="domcontentloaded")
        self.page_required.wait_for_selector("#login-email", timeout=self.timeout * 1000)
        self.page_required.wait_for_selector("button[type=submit]")

    def submit_login(self, password: str) -> None:
        page = self.page_required
        page.fill("#login-email", self.email)
        page.fill("#login-password", password)
        page.click("button[type=submit]")

    def login(self) -> str:
        page = self.page_required
        self.open_login()
        self.submit_login(self.password)
        try:
            page.wait_for_url(self.url + "/", timeout=self.timeout * 1000)
            page.wait_for_selector(".page-head h1", timeout=self.timeout * 1000)
        except Exception as error:
            body = page.locator("body").inner_text()[:800]
            raise WebCheckError(f"вход не выполнен: {error}\n{body}") from error
        self._wait_settled()
        role = page.locator(".layout-topbar").inner_text().strip().splitlines()
        return "сессия администратора" + (f" ({role[0]})" if role else "")

    def visit(self, path: str, heading: str) -> None:
        page = self.page_required
        selector = f'nav.layout-sidebar__nav a[href="{path}"]'
        if path == "/":
            selector = 'nav.layout-sidebar__nav a[href="/"]'
        page.locator(selector).first.click()
        try:
            page.wait_for_function(
                "(href) => location.pathname === href",
                arg=path,
                timeout=self.timeout * 1000,
            )
        except Exception:
            # Для «/» pathname совпадает, для остальных ждём по URL.
            page.wait_for_url(re.compile(re.escape(path) + r"($|\?)"), timeout=self.timeout * 1000)
        page.wait_for_selector(".page-head h1", timeout=self.timeout * 1000)
        actual = page.locator(".page-head h1").first.inner_text().strip()
        if actual != heading:
            raise WebCheckError(f"ожидался заголовок «{heading}», получен «{actual}»")
        self._wait_settled()

    # ---------- проверки ----------

    def check_login_form(self) -> str:
        self.open_login()
        title = self.page_required.locator("#login-title").inner_text().strip()
        return f"форма входа, заголовок «{title}»"

    def check_login_rejected(self) -> str:
        page = self.page_required
        self.open_login()
        self.submit_login("wrong-pass-123")
        page.wait_for_selector(".page-login__error", timeout=self.timeout * 1000)
        text = page.locator(".page-login__error").inner_text().strip()
        if "Неверный email или пароль" not in text:
            raise WebCheckError(f"неожиданный текст ошибки: «{text}»")
        self.mark_errors()  # 401 при неверном пароле — ожидаемый ответ API
        return "неверный пароль отклонён"

    def check_dashboard(self) -> str:
        page = self.page_required
        self.visit("/", "Дашборд руководителя")
        kpis = page.locator(".ui-kpi").count()
        if kpis < 6:
            raise WebCheckError(f"KPI-карточек {kpis}, ожидалось не меньше 6")
        cards = page.locator(".dash-card, .ui-card").count()
        return f"6 KPI, карточек на экране: {cards}"

    def check_work_orders(self) -> str:
        page = self.page_required
        self.visit("/work-orders", "Заявки")
        table = page.locator(".ui-datatable").count()
        rows = page.locator(".ui-datatable__table tbody tr").count()
        if table == 0 and rows == 0:
            raise WebCheckError("не найден ни реестр заявок, ни empty-state")
        return f"реестр заявок, строк: {rows}"

    def check_equipment(self) -> str:
        page = self.page_required
        self.visit("/equipment", "Оборудование")
        cards = page.locator(".eq-summary__card").count()
        rows = page.locator(".ui-datatable__table tbody tr").count()
        if rows == 0:
            raise WebCheckError("в реестре оборудования нет строк")
        return f"строк оборудования: {rows}, статусных карточек: {cards}"

    def check_schedule(self) -> str:
        page = self.page_required
        self.visit("/schedule", "График планового ТО")
        calendar = page.locator(".sch-calendar, table").count()
        if calendar == 0:
            raise WebCheckError("не найден календарь или таблица графика ТО")
        return "календарь и таблица графика ТО"

    def check_references(self) -> str:
        page = self.page_required
        self.visit("/references", "Справочники")
        opened = []
        selectors = {
            "Виды ТО": ".ui-datatable__table tbody tr",
            "Материалы": ".ui-datatable__table tbody tr",
            "Бригады": ".ref-brigade",
        }
        for label in REFERENCES_TABS:
            page.get_by_role("tab", name=label, exact=True).click()
            self._wait_settled()
            found = page.locator(selectors[label]).count()
            if found == 0:
                raise WebCheckError(f"вкладка «{label}» пуста: не найдено {selectors[label]}")
            opened.append(f"{label}: {found}")
        return "; ".join(opened)

    def check_reports(self) -> str:
        page = self.page_required
        self.visit("/reports", "Отчёты")
        params = page.locator(".page-reports__params-card").count()
        if params == 0:
            raise WebCheckError("не найдена форма параметров отчёта")
        templates = page.locator(".page-reports__template").count()
        return f"форма отчёта на месте, сохранённых шаблонов: {templates}"

    def check_users(self) -> str:
        page = self.page_required
        self.visit("/users", "Пользователи")
        rows = page.locator(".ui-datatable__table tbody tr").count()
        if rows == 0:
            raise WebCheckError("в списке пользователей нет строк")
        return f"пользователей в таблице: {rows}"

    def check_analytics_workshops(self) -> str:
        """Экран «Аналитика» и регрессия списка цехов под следующей карточкой."""
        page = self.page_required
        self.visit("/analytics", "Аналитика")

        blocks = page.locator(".an-block").count()
        if blocks != 5:
            raise WebCheckError(f"блоков аналитики {blocks}, ожидалось 5")

        control = page.locator(".an-multiselect__control")
        control.click()
        page.wait_for_selector(".an-multiselect__menu input[type=checkbox]")

        checkboxes = page.locator(".an-multiselect__menu input[type=checkbox]")
        if checkboxes.count() != 4:
            raise WebCheckError(f"в списке цехов {checkboxes.count()} чекбоксов, ожидалось 4")
        labels = page.locator(".an-multiselect__option").all_inner_texts()
        if len(labels) != 3:
            raise WebCheckError(f"найдено цехов: {len(labels)}, ожидалось 3")

        # Каждый чекбокс должен реально принимать клик, а не быть перекрытым
        # следующей карточкой (trial не меняет состояние интерфейса).
        for index in range(checkboxes.count()):
            try:
                checkboxes.nth(index).click(trial=True, timeout=5000)
            except Exception as error:
                raise WebCheckError(
                    f"пункт цехов №{index + 1} перекрыт другим элементом: {error}"
                ) from error

        # Оставляем только «Цех №3»: снимаем WS-1 и WS-2.
        checkboxes.nth(1).click()
        checkboxes.nth(2).click()
        control.click()
        page.get_by_role("button", name="Применить", exact=True).click()

        page.wait_for_function(
            "() => document.querySelector('.page-title .subtitle')?.textContent.includes('Цех №3')",
            timeout=self.timeout * 1000,
        )
        self._wait_settled()
        scope = page.locator(".page-title .subtitle").inner_text()
        if "Цех №3" not in scope:
            raise WebCheckError(f"фильтр не применился, подзаголовок: «{scope}»")

        requests = [url for url in self.requests if "/analytics/" in url and "workshopIds=WS-3" in url]
        if not requests:
            raise WebCheckError("запросы аналитики ушли без параметра workshopIds=WS-3")

        return (
            f"5 блоков; 3 цеха доступны для клика, "
            f"фильтр WS-3 ушёл в {len(requests)} запросах"
        )

    # ---------- прогон ----------

    def run(self) -> ScanReport:
        report = ScanReport(
            url=self.url,
            started_at=datetime.now().isoformat(timespec="seconds"),
        )
        started = time.perf_counter()

        def execute(name: str, action: Callable[[], str]) -> bool:
            begin = time.perf_counter()
            try:
                details = action()
                report.checks.append(CheckResult(name, True, details, time.perf_counter() - begin))
                return True
            except Exception as error:
                screenshot = self._screenshot(name)
                details = str(error)
                if screenshot:
                    details += f" (снимок: {screenshot})"
                report.checks.append(CheckResult(name, False, details, time.perf_counter() - begin))
                return False

        execute("Форма входа", self.check_login_form)
        execute("Неверный пароль", self.check_login_rejected)
        self.mark_errors()
        if not execute("Вход администратора", self.login):
            report.duration = time.perf_counter() - started
            report.console_errors = self.errors_after_mark()
            return report

        checks: list[tuple[str, Callable[[], str]]] = [
            ("Экран «Дашборд»", self.check_dashboard),
            ("Экран «Заявки»", self.check_work_orders),
            ("Экран «Оборудование»", self.check_equipment),
            ("Экран «График ТО»", self.check_schedule),
            ("Экран «Справочники»", self.check_references),
            ("Экран «Отчёты»", self.check_reports),
            ("Экран «Пользователи»", self.check_users),
            ("Аналитика: фильтр цехов", self.check_analytics_workshops),
        ]
        for name, action in checks:
            execute(name, action)

        report.console_errors = self.errors_after_mark()
        report.api_requests = len(self.requests)
        report.duration = time.perf_counter() - started
        return report

"""Помощники для браузерных проверок: вход, переходы, таблицы, ожидания."""

import re

from playwright.sync_api import Page

from settings import BASE_URL, EMAIL, PASSWORD

DATA_ROW = ".ui-datatable__table tbody tr"


def login(page: Page, email: str = EMAIL, password: str = PASSWORD) -> None:
    """Входит через настоящую форму на странице /login."""
    print(f"  Вход в систему: {email}", flush=True)
    page.goto(BASE_URL + "/login", wait_until="domcontentloaded")
    page.wait_for_selector("#login-email, .ui-kpi", timeout=60_000)

    if page.locator("#login-email").count() == 0:
        print("  Сессия уже активна, форма входа не нужна", flush=True)
        return

    page.fill("#login-email", email)
    page.fill("#login-password", password)
    page.click("button[type=submit]")
    page.wait_for_url(re.compile(re.escape(BASE_URL) + r"/$"), timeout=90_000)
    page.wait_for_selector(".ui-kpi", timeout=90_000)
    print("  Дашборд открыт после входа", flush=True)


def goto(page: Page, path: str) -> None:
    """Открывает внутреннюю страницу сайта и ждёт загрузки документа."""
    url = BASE_URL + path
    print(f"  Открываю {path}", flush=True)
    page.goto(url, wait_until="domcontentloaded")


def wait_path(page: Page, path: str, timeout: int = 30_000) -> None:
    page.wait_for_function(
        "(expected) => location.pathname === expected", arg=path, timeout=timeout
    )


def h1_text(page: Page) -> str:
    return page.locator("h1").first.inner_text().strip()


def wait_h1(page: Page, text: str, timeout: int = 60_000) -> None:
    page.wait_for_function(
        "(expected) => {"
        "  const h = document.querySelector('h1');"
        "  return h && h.innerText.trim() === expected;"
        "}",
        arg=text,
        timeout=timeout,
    )


def nav(page: Page, label: str) -> None:
    """Кликает пункт бокового меню по его подписи."""
    page.get_by_role("link", name=label, exact=True).click()


def wait_rows(page: Page, minimum: int = 1, timeout: int = 60_000) -> None:
    """Ждёт, пока в таблице появится нужное число непустых строк."""
    page.wait_for_function(
        "(min) => {"
        "  const rows = [...document.querySelectorAll('.ui-datatable__table tbody tr')];"
        "  return rows.filter((row) => (row.innerText || '').trim().length > 3).length >= min;"
        "}",
        arg=minimum,
        timeout=timeout,
    )


def data_rows(page: Page) -> list:
    """Возвращает только строки с данными (без скелетонов загрузки)."""
    rows = page.locator(DATA_ROW)
    result = []
    for index in range(rows.count()):
        row = rows.nth(index)
        if row.inner_text().strip():
            result.append(row)
    return result


def first_row_text(page: Page) -> str:
    rows = data_rows(page)
    if not rows:
        raise AssertionError("В таблице нет строк с данными")
    return rows[0].inner_text().strip()

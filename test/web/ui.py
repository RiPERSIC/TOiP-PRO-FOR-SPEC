"""Помощники Selenium: вход, переходы, клики, таблицы и ожидания."""

import time

from selenium.common.exceptions import WebDriverException
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from settings import BASE_URL, EMAIL, PASSWORD, SLOWMO

DATA_ROW = ".ui-datatable__table tbody tr"


def pause(ms: int | None = None) -> None:
    """Пауза после действия; без аргумента берёт TOIR_SLOWMO."""
    delay = SLOWMO if ms is None else ms
    if delay > 0:
        time.sleep(delay / 1000)


def wait(driver, condition, timeout: int = 60_000, message: str = ""):
    return WebDriverWait(driver, timeout / 1000, poll_frequency=0.25).until(
        condition, message
    )


def find(driver, css: str):
    return driver.find_element(By.CSS_SELECTOR, css)


def find_all(driver, css: str) -> list:
    return driver.find_elements(By.CSS_SELECTOR, css)


def wait_css(driver, css: str, timeout: int = 60_000):
    """Ждёт, пока элемент появится и станет видимым."""
    return wait(
        driver,
        EC.visibility_of_element_located((By.CSS_SELECTOR, css)),
        timeout,
    )


def wait_present(driver, css: str, timeout: int = 60_000):
    return wait(
        driver,
        EC.presence_of_element_located((By.CSS_SELECTOR, css)),
        timeout,
    )


def wait_count(driver, css: str, count: int, timeout: int = 60_000) -> list:
    def counted(current):
        try:
            items = current.find_elements(By.CSS_SELECTOR, css)
        except WebDriverException:
            return False
        return items if len(items) == count else False

    return wait(driver, counted, timeout)


def wait_css_text(driver, css: str, expected: str, timeout: int = 60_000) -> None:
    def has_text(current) -> bool:
        try:
            return any(
                (item.text or "").strip() == expected
                for item in current.find_elements(By.CSS_SELECTOR, css)
            )
        except WebDriverException:
            return False

    wait(driver, has_text, timeout)


def click(element) -> None:
    """Кликает по элементу; при перекрытии — через JS."""
    driver = element.parent
    try:
        driver.execute_script(
            "arguments[0].scrollIntoView({block: 'center', inline: 'center'});",
            element,
        )
    except WebDriverException:
        pass
    try:
        element.click()
    except WebDriverException:
        driver.execute_script("arguments[0].click();", element)
    pause()


def _set_value(driver, element, value: str) -> None:
    """Ставит значение нативно и сообщает React об input/change."""
    driver.execute_script(
        """
        const el = arguments[0];
        const proto = el.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, arguments[1]);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        """,
        element,
        value,
    )


def fill(element, value: str) -> None:
    """Очищает поле и вводит значение как обычный пользователь."""
    driver = element.parent
    try:
        driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", element)
    except WebDriverException:
        pass
    element.click()
    # clear() не всегда сбрасывает состояние React-поля, поэтому очищаем
    # значение нативно и сообщаем об этом обработчикам input/change.
    _set_value(driver, element, "")
    if value:
        element.send_keys(value)
        # На медленном стенде React иногда успевает перерисовать поле после
        # первой порции клавиш. Проверяем результат и при необходимости
        # повторяем ввод, а в крайнем случае ставим значение через JS.
        for _ in range(2):
            if element.get_attribute("value") == value:
                break
            time.sleep(0.3)
            _set_value(driver, element, "")
            element.send_keys(value)
        if element.get_attribute("value") != value:
            _set_value(driver, element, value)
    pause()


def text(element) -> str:
    return (element.text or "").strip()


def texts(driver, css: str) -> list[str]:
    return [text(item) for item in find_all(driver, css)]


def h1_text(driver) -> str:
    items = find_all(driver, "h1")
    return text(items[0]) if items else ""


def wait_path(driver, path: str, timeout: int = 30_000) -> None:
    def matches(current) -> bool:
        try:
            return current.execute_script("return location.pathname;") == path
        except WebDriverException:
            return False

    wait(driver, matches, timeout)


def wait_path_prefix(driver, prefix: str, timeout: int = 30_000) -> None:
    def matches(current) -> bool:
        try:
            return current.execute_script("return location.pathname;").startswith(prefix)
        except WebDriverException:
            return False

    wait(driver, matches, timeout)


def wait_h1(driver, expected: str, timeout: int = 60_000) -> None:
    wait(driver, lambda current: h1_text(current) == expected, timeout)


def body_text(driver) -> str:
    return text(find(driver, "body"))


def goto(driver, path: str) -> None:
    """Открывает внутреннюю страницу сайта."""
    print(f"  Открываю {path}", flush=True)
    driver.get(BASE_URL + path)
    wait(
        driver,
        lambda current: current.execute_script("return document.readyState;")
        != "loading",
        60_000,
    )
    pause()


def login(driver, email: str = EMAIL, password: str = PASSWORD) -> None:
    """Входит через настоящую форму на странице /login."""
    print(f"  Вход в систему: {email}", flush=True)
    driver.get(BASE_URL + "/login")
    wait(
        driver,
        lambda current: bool(
            current.find_elements(By.CSS_SELECTOR, "#login-email, .ui-kpi")
        ),
        90_000,
    )

    if not find_all(driver, "#login-email"):
        print("  Сессия уже активна, форма входа не нужна", flush=True)
        return

    fill(find(driver, "#login-email"), email)
    fill(find(driver, "#login-password"), password)
    click(find(driver, "button[type=submit]"))
    wait_path(driver, "/", 90_000)
    wait_css(driver, ".ui-kpi", 90_000)
    print("  Дашборд открыт после входа", flush=True)


def clear_session(driver) -> None:
    """Сбрасывает cookies и токены, чтобы войти другим пользователем."""
    driver.get(BASE_URL + "/")
    driver.delete_all_cookies()
    try:
        # sessionStorage не трогаем: там счётчик запросов для RateGuard.
        driver.execute_script("window.localStorage.clear();")
    except WebDriverException:
        pass
    driver.get(BASE_URL + "/login")


def nav(driver, label: str) -> None:
    """Кликает пункт бокового меню по его подписи."""
    xpath = (
        "//a[contains(concat(' ', normalize-space(@class), ' '), ' layout-nav-item ')]"
        "[.//*[contains(@class, 'layout-nav-item__label') "
        f"and normalize-space(.)='{label}']]"
    )
    element = wait(
        driver, EC.element_to_be_clickable((By.XPATH, xpath)), 30_000
    )
    click(element)


def click_button(driver, name: str) -> None:
    """Кликает кнопку по тексту, aria-label или title."""
    xpath = (
        f"//button[normalize-space(.)='{name}' "
        f"or @aria-label='{name}' or @title='{name}']"
    )
    element = wait(
        driver, EC.element_to_be_clickable((By.XPATH, xpath)), 30_000
    )
    click(element)


def click_tab(driver, label: str) -> None:
    xpath = f"//*[@role='tab' and normalize-space(.)='{label}']"
    element = wait(
        driver, EC.element_to_be_clickable((By.XPATH, xpath)), 30_000
    )
    click(element)


def click_card(driver, css_class: str, contains: str) -> None:
    """Кликает по карточке с указанным классом и текстом внутри."""
    xpath = (
        "//*[contains(concat(' ', normalize-space(@class), ' '), "
        f"' {css_class} ')][contains(normalize-space(.), '{contains}')]"
    )
    element = wait(
        driver, EC.element_to_be_clickable((By.XPATH, xpath)), 30_000
    )
    click(element)


def data_rows(driver) -> list:
    """Возвращает только строки таблицы с данными (без скелетонов)."""
    try:
        rows = find_all(driver, DATA_ROW)
    except WebDriverException:
        return []
    result = []
    for row in rows:
        try:
            if (row.text or "").strip():
                result.append(row)
        except WebDriverException:
            continue
    return result


def wait_rows(driver, minimum: int = 1, timeout: int = 60_000) -> None:
    """Ждёт, пока в таблице появится нужное число непустых строк."""
    wait(driver, lambda current: len(data_rows(current)) >= minimum, timeout)


def first_row_text(driver) -> str:
    rows = data_rows(driver)
    if not rows:
        raise AssertionError("В таблице нет строк с данными")
    return text(rows[0])

"""Отчёты: построение предпросмотра по кнопке и проверка таблицы."""

from selenium.webdriver.common.by import By

from ui import (
    click_button,
    find,
    find_all,
    goto,
    text,
    texts,
    wait,
    wait_css,
    wait_h1,
)


def _report_has_rows(driver) -> bool:
    for row in driver.find_elements(
        By.CSS_SELECTOR, ".page-reports__table tbody tr"
    ):
        if (row.text or "").strip() and not row.find_elements(
            By.CSS_SELECTOR, ".page-reports__table-empty"
        ):
            return True
    return False


def test_reports_preview(page):
    goto(page, "/reports")
    wait_h1(page, "Отчёты")
    wait_css(page, "#report-type", 60_000)

    print("1. Нажимаю «Сформировать» с параметрами по умолчанию", flush=True)
    click_button(page, "Сформировать")

    wait_css(page, ".page-reports__toolbar-title", 90_000)
    wait(page, _report_has_rows, 60_000)

    title = text(find(page, ".page-reports__toolbar-title"))
    rows = find_all(page, ".page-reports__table tbody tr")
    filled = [row for row in rows if text(row)]
    headers = texts(page, ".page-reports__table thead th")
    print(f"2. Открылся «{title}»", flush=True)
    print(f"   Колонки: {', '.join(headers[:8])}", flush=True)
    print(f"   Строк с данными: {len(filled)}", flush=True)
    assert len(filled) > 0, "Предпросмотр отчёта пуст"

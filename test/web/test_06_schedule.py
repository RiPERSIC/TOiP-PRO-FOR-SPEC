"""График ТО: календарь, переключение месяца и таблица записей."""

from selenium.webdriver.common.by import By

from ui import (
    click_button,
    data_rows,
    first_row_text,
    goto,
    text,
    wait,
    wait_css,
    wait_rows,
)

MONTH = ".page-schedule-calendar__month"


def _month_text(driver) -> str:
    items = driver.find_elements(By.CSS_SELECTOR, MONTH)
    return text(items[0]) if items else ""


def test_schedule_calendar_and_table(page):
    goto(page, "/schedule")
    wait_rows(page, minimum=3)
    wait_css(page, MONTH, 60_000)
    month_before = _month_text(page)
    print(f"1. Открыт график, месяц: {month_before}", flush=True)
    print(f"   Первая запись: {first_row_text(page).splitlines()[0]}", flush=True)

    print("2. Нажимаю «Следующий месяц»", flush=True)
    click_button(page, "Следующий месяц")
    wait(page, lambda current: _month_text(current) != month_before, 30_000)
    month_next = _month_text(page)
    print(f"   Календарь переключился на: {month_next}", flush=True)
    assert month_next != month_before

    print("3. Нажимаю «Сегодня»", flush=True)
    click_button(page, "Сегодня")
    wait(page, lambda current: _month_text(current) == month_before, 30_000)
    print(f"   Вернулись к месяцу: {month_before}", flush=True)

    wait_rows(page, minimum=1)
    print(f"   Записей в таблице: {len(data_rows(page))}", flush=True)

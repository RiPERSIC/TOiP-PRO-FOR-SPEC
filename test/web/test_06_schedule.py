"""График ТО: календарь, переключение месяца и таблица записей."""

from ui import data_rows, first_row_text, goto, wait_rows

MONTH = ".page-schedule-calendar__month"


def test_schedule_calendar_and_table(page):
    goto(page, "/schedule")
    wait_rows(page, minimum=3)
    page.wait_for_selector(MONTH, timeout=60_000)
    month_before = page.locator(MONTH).inner_text().strip()
    print(f"1. Открыт график, месяц: {month_before}", flush=True)
    print(f"   Первая запись: {first_row_text(page).splitlines()[0]}", flush=True)

    print("2. Нажимаю «Следующий месяц»", flush=True)
    page.get_by_role("button", name="Следующий месяц").click()
    page.wait_for_function(
        "(old) => document.querySelector('.page-schedule-calendar__month')"
        " && document.querySelector('.page-schedule-calendar__month').innerText.trim() !== old",
        arg=month_before,
        timeout=30_000,
    )
    month_next = page.locator(MONTH).inner_text().strip()
    print(f"   Календарь переключился на: {month_next}", flush=True)
    assert month_next != month_before
    page.wait_for_timeout(1200)

    print("3. Нажимаю «Сегодня»", flush=True)
    page.get_by_role("button", name="Сегодня").click()
    page.wait_for_function(
        "(old) => document.querySelector('.page-schedule-calendar__month')"
        " && document.querySelector('.page-schedule-calendar__month').innerText.trim() === old",
        arg=month_before,
        timeout=30_000,
    )
    print(f"   Вернулись к месяцу: {month_before}", flush=True)

    wait_rows(page, minimum=1)
    print(f"   Записей в таблице: {len(data_rows(page))}", flush=True)

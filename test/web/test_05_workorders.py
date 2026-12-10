"""Заявки: список и открытие карточки заявки кликом по строке."""

from selenium.webdriver.common.by import By

from ui import (
    click,
    data_rows,
    find,
    goto,
    h1_text,
    pause,
    text,
    wait_h1,
    wait_path_prefix,
    wait_rows,
)


def test_work_orders_open_card(page):
    goto(page, "/work-orders")
    wait_rows(page, minimum=3)
    row = data_rows(page)[0]
    cells = row.find_elements(By.TAG_NAME, "td")
    number = text(cells[0])
    print(f"1. В списке {len(data_rows(page))} заявок, первая: {number}", flush=True)
    assert number, "В первой строке нет номера заявки"
    assert any(ch.isdigit() for ch in number), f"Номер заявки выглядит странно: {number!r}"

    print(f"2. Кликаю строку {number}", flush=True)
    click(cells[1])
    wait_path_prefix(page, "/work-orders/", 30_000)
    wait_h1(page, number)
    pause(800)

    heading = h1_text(page)
    print(f"3. Открыта карточка: {heading}", flush=True)
    assert heading == number
    body = text(find(page, "body"))
    assert "Материалы" in body
    assert "История статусов" in body
    print("   Найдены блоки «Материалы» и «История статусов»", flush=True)

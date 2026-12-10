"""Заявки: список и открытие карточки заявки кликом по строке."""

from ui import data_rows, goto, h1_text, wait_h1, wait_rows


def test_work_orders_open_card(page):
    goto(page, "/work-orders")
    wait_rows(page, minimum=3)
    row = data_rows(page)[0]
    number = row.locator("td").first.inner_text().strip()
    print(f"1. В списке {len(data_rows(page))} заявок, первая: {number}", flush=True)
    assert number, "В первой строке нет номера заявки"
    assert any(ch.isdigit() for ch in number), f"Номер заявки выглядит странно: {number!r}"

    print(f"2. Кликаю строку {number}", flush=True)
    row.locator("td").nth(1).click()
    page.wait_for_function(
        "() => location.pathname.startsWith('/work-orders/')", timeout=30_000
    )
    wait_h1(page, number)
    page.wait_for_timeout(800)

    heading = h1_text(page)
    print(f"3. Открыта карточка: {heading}", flush=True)
    assert heading == number
    body = page.locator("body").inner_text()
    assert "Материалы" in body
    assert "История статусов" in body
    print("   Найдены блоки «Материалы» и «История статусов»", flush=True)

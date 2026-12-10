"""Оборудование: поиск по таблице и переход в карточку кликом по строке."""

from selenium.webdriver.common.by import By

from ui import (
    click,
    click_tab,
    data_rows,
    fill,
    find,
    first_row_text,
    goto,
    h1_text,
    pause,
    text,
    wait,
    wait_path_prefix,
    wait_rows,
)

SEARCH = 'input[placeholder="Номер, название, модель"]'


def _one_search_row(driver) -> bool:
    rows = data_rows(driver)
    return len(rows) == 1 and "EQ-002" in text(rows[0])


def test_equipment_search_and_card(page):
    goto(page, "/equipment")
    wait_rows(page, minimum=10)
    print(f"1. Загружено оборудования: {len(data_rows(page))}", flush=True)

    print("2. Ввожу в поиск «EQ-002»", flush=True)
    fill(find(page, SEARCH), "EQ-002")
    wait(page, _one_search_row, 30_000)
    filtered = first_row_text(page)
    print(f"   Найдена строка: {filtered.splitlines()[0]}", flush=True)
    assert "Вертикально-фрезерный станок" in filtered

    print("3. Очищаю поиск и открываю первую карточку", flush=True)
    fill(find(page, SEARCH), "")
    wait_rows(page, minimum=10)
    first = data_rows(page)[0]
    row_text = text(first)
    assert "EQ-001" in row_text, f"Ожидалась строка EQ-001, получено: {row_text[:120]}"
    click(first)

    wait_path_prefix(page, "/equipment/", 30_000)
    wait(
        page,
        lambda current: "Токарно-винторезный станок" in h1_text(current),
        60_000,
    )
    pause(800)
    heading = h1_text(page)
    print(f"   Карточка открыта: {heading}", flush=True)
    assert "Токарно-винторезный станок" in heading
    assert "EQ-001" in text(find(page, "body"))

    print("4. Кликаю вкладку «История заявок»", flush=True)
    click_tab(page, "История заявок")
    pause(1200)
    rows = data_rows(page)
    empty = page.find_elements(
        By.XPATH, "//*[contains(text(), 'История заявок пуста')]"
    )
    print(
        f"   Строк истории: {len(rows)}, "
        f"пустое состояние: {'да' if empty else 'нет'}",
        flush=True,
    )
    assert rows or empty, "Вкладка истории заявок ничего не показала"

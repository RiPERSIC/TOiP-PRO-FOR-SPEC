"""Оборудование: поиск по таблице и переход в карточку кликом по строке."""

from ui import data_rows, first_row_text, goto, h1_text, wait_rows

SEARCH = 'input[placeholder="Номер, название, модель"]'


def test_equipment_search_and_card(page):
    goto(page, "/equipment")
    wait_rows(page, minimum=10)
    print(f"1. Загружено оборудования: {len(data_rows(page))}", flush=True)

    print("2. Ввожу в поиск «EQ-002»", flush=True)
    page.fill(SEARCH, "EQ-002")
    page.wait_for_function(
        "() => {"
        "  const rows = [...document.querySelectorAll('.ui-datatable__table tbody tr')]"
        "    .filter((row) => row.innerText.trim().length > 3);"
        "  return rows.length === 1 && rows[0].innerText.includes('EQ-002');"
        "}",
        timeout=30_000,
    )
    filtered = first_row_text(page)
    print(f"   Найдена строка: {filtered.splitlines()[0]}", flush=True)
    assert "Вертикально-фрезерный станок" in filtered

    print("3. Очищаю поиск и открываю первую карточку", flush=True)
    page.fill(SEARCH, "")
    wait_rows(page, minimum=10)
    first = data_rows(page)[0]
    text = first.inner_text()
    assert "EQ-001" in text, f"Ожидалась строка EQ-001, получено: {text[:120]}"
    first.click()

    page.wait_for_function(
        "() => location.pathname.startsWith('/equipment/')", timeout=30_000
    )
    page.wait_for_function(
        "() => {"
        "  const h = document.querySelector('h1');"
        "  return h && h.innerText.trim() !== 'Оборудование';"
        "}",
        timeout=60_000,
    )
    page.wait_for_timeout(800)
    heading = h1_text(page)
    print(f"   Карточка открыта: {heading}", flush=True)
    assert "Токарно-винторезный станок" in heading
    assert "EQ-001" in page.locator("body").inner_text()

    print("4. Кликаю вкладку «История заявок»", flush=True)
    page.get_by_role("tab", name="История заявок").click()
    page.wait_for_timeout(1200)
    rows = data_rows(page)
    empty = page.get_by_text("История заявок пуста", exact=False).count()
    print(f"   Строк истории: {len(rows)}, пустое состояние: {'да' if empty else 'нет'}", flush=True)
    assert rows or empty, "Вкладка истории заявок ничего не показала"

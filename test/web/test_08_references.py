"""Справочники: переключение вкладок, таблицы и карточки бригад."""

from ui import data_rows, first_row_text, goto, wait_h1, wait_rows


def _open_table_tab(page, label: str) -> None:
    page.get_by_role("tab", name=label).click()
    page.wait_for_timeout(700)
    wait_rows(page, minimum=1)


def test_references_tabs(page):
    goto(page, "/references")
    wait_h1(page, "Справочники")
    wait_rows(page, minimum=1)
    print(f"1. Виды ТО: строк {len(data_rows(page))}", flush=True)
    print(f"   Первая строка: {first_row_text(page).splitlines()[0]}", flush=True)

    print("2. Переключаюсь на вкладку «Материалы»", flush=True)
    _open_table_tab(page, "Материалы")
    print(f"   Материалов: {len(data_rows(page))}", flush=True)
    print(f"   Первый материал: {first_row_text(page).splitlines()[0]}", flush=True)

    print("3. Переключаюсь на вкладку «Бригады»", flush=True)
    page.get_by_role("tab", name="Бригады").click()
    page.wait_for_selector(".ref-brigade", timeout=60_000)
    page.wait_for_timeout(700)
    cards = page.locator(".ref-brigade")
    count = cards.count()
    names = [text.strip() for text in page.locator(".ref-brigade .ui-card__title").all_inner_texts()]
    print(f"   Карточек бригад: {count} ({', '.join(names)})", flush=True)
    assert count == 3, f"Ожидалось 3 бригады, найдено {count}"
    assert page.get_by_role("tab", name="Бригады").get_attribute("aria-selected") == "true"
    print("   Вкладка «Бригады» активна, карточки отрисованы", flush=True)

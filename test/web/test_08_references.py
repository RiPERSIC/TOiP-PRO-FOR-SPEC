"""Справочники: переключение вкладок, таблицы и карточки бригад."""

from selenium.webdriver.common.by import By

from ui import (
    click_tab,
    data_rows,
    find_all,
    first_row_text,
    goto,
    pause,
    texts,
    wait_css,
    wait_h1,
    wait_rows,
)


def _open_table_tab(page, label: str) -> None:
    click_tab(page, label)
    pause(700)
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
    click_tab(page, "Бригады")
    wait_css(page, ".ref-brigade", 60_000)
    pause(700)
    cards = find_all(page, ".ref-brigade")
    names = texts(page, ".ref-brigade .ui-card__title")
    print(f"   Карточек бригад: {len(cards)} ({', '.join(names)})", flush=True)
    assert len(cards) == 3, f"Ожидалось 3 бригады, найдено {len(cards)}"
    tab = page.find_element(By.XPATH, "//*[@role='tab' and normalize-space(.)='Бригады']")
    assert tab.get_attribute("aria-selected") == "true"
    print("   Вкладка «Бригады» активна, карточки отрисованы", flush=True)

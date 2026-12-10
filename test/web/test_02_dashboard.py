"""Дашборд: KPI, карточки и переходы по клику."""

from ui import goto, h1_text, nav, wait_h1, wait_path

EXPECTED_KPI = {
    "Активные заявки",
    "Всего оборудования",
    "Выполнение графика ТО",
    "Простои, часы",
    "Заявок выполнено",
    "Среднее время выполнения",
}

EXPECTED_CARDS = {
    "Распределение оборудования по статусам",
    "Заявки по цехам",
    "Динамика заявок за 30 дней",
    "Топ-5 оборудования по простоям",
    "Последние заявки",
}


def test_dashboard_kpi_and_clicks(page):
    goto(page, "/")
    page.wait_for_function(
        "() => document.querySelectorAll('.ui-kpi').length === 6", timeout=90_000
    )
    page.wait_for_timeout(500)

    titles = [text.strip() for text in page.locator(".ui-kpi__title").all_inner_texts()]
    values = [text.strip() for text in page.locator(".ui-kpi__value").all_inner_texts()]
    print("1. KPI на экране:", flush=True)
    for title, value in zip(titles, values):
        print(f"   • {title}: {value}", flush=True)
    assert set(titles) == EXPECTED_KPI, f"Неожиданный набор KPI: {titles}"

    cards = [text.strip() for text in page.locator(".ui-card__title").all_inner_texts()]
    print("2. Карточки дашборда:", ", ".join(cards), flush=True)
    missing = EXPECTED_CARDS - set(cards)
    assert not missing, f"На дашборде нет карточек: {missing}"

    print("3. Кликаю KPI «Активные заявки»", flush=True)
    page.locator(".ui-kpi", has_text="Активные заявки").click()
    wait_path(page, "/work-orders")
    wait_h1(page, "Заявки")
    print("   Открылся раздел «Заявки»", flush=True)

    nav(page, "Дашборд")
    wait_h1(page, "Дашборд руководителя")

    print("4. Кликаю KPI «Всего оборудования»", flush=True)
    page.locator(".ui-kpi", has_text="Всего оборудования").click()
    wait_path(page, "/equipment")
    wait_h1(page, "Оборудование")
    print("   Открылся раздел «Оборудование»", flush=True)

    nav(page, "Дашборд")
    wait_h1(page, "Дашборд руководителя")
    print(f"5. Вернулись на дашборд: {h1_text(page)}", flush=True)

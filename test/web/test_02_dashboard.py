"""Дашборд: KPI, карточки и переходы по клику."""

from ui import (
    click_card,
    goto,
    h1_text,
    nav,
    pause,
    texts,
    wait_count,
    wait_h1,
    wait_path,
)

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
    wait_count(page, ".ui-kpi", 6, 90_000)
    pause(500)

    titles = texts(page, ".ui-kpi__title")
    values = texts(page, ".ui-kpi__value")
    print("1. KPI на экране:", flush=True)
    for title, value in zip(titles, values):
        print(f"   • {title}: {value}", flush=True)
    assert set(titles) == EXPECTED_KPI, f"Неожиданный набор KPI: {titles}"

    cards = texts(page, ".ui-card__title")
    print("2. Карточки дашборда:", ", ".join(cards), flush=True)
    missing = EXPECTED_CARDS - set(cards)
    assert not missing, f"На дашборде нет карточек: {missing}"

    print("3. Кликаю KPI «Активные заявки»", flush=True)
    click_card(page, "ui-kpi", "Активные заявки")
    wait_path(page, "/work-orders", 30_000)
    wait_h1(page, "Заявки")
    print("   Открылся раздел «Заявки»", flush=True)

    nav(page, "Дашборд")
    wait_h1(page, "Дашборд руководителя")

    print("4. Кликаю KPI «Всего оборудования»", flush=True)
    click_card(page, "ui-kpi", "Всего оборудования")
    wait_path(page, "/equipment", 30_000)
    wait_h1(page, "Оборудование")
    print("   Открылся раздел «Оборудование»", flush=True)

    nav(page, "Дашборд")
    wait_h1(page, "Дашборд руководителя")
    print(f"5. Вернулись на дашборд: {h1_text(page)}", flush=True)

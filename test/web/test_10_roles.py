"""Роль мастера: урезанное меню, только свой цех и запрет чужого раздела."""

from playwright.sync_api import expect

from settings import BASE_URL
from ui import goto, h1_text, login, nav, wait_h1, wait_path, wait_rows

MASTER_EMAIL = "sidorov@toir-prof.ru"
MASTER_PASSWORD = "toir2027"


def test_master_scope(browser):
    context = browser.new_context(
        viewport={"width": 1440, "height": 1000},
        locale="ru-RU",
        timezone_id="Europe/Moscow",
    )
    context.route("**/api/v1/events*", lambda route: route.fulfill(status=204))
    page = context.new_page()
    try:
        login(page, MASTER_EMAIL, MASTER_PASSWORD)
        expect(page.locator(".layout-profile__name")).to_have_text("Сидоров С.С.")

        labels = [
            text.strip()
            for text in page.locator(".layout-nav-item__label").all_inner_texts()
        ]
        print(f"1. Меню мастера: {', '.join(labels)}", flush=True)
        assert labels == ["Дашборд", "Заявки", "Оборудование", "График ТО"]
        for forbidden in ("Аналитика", "Справочники", "Отчёты", "Пользователи"):
            assert forbidden not in labels, f"Мастеру показан раздел «{forbidden}»"

        print("2. Открываю «Оборудование»", flush=True)
        nav(page, "Оборудование")
        wait_h1(page, "Оборудование")
        wait_rows(page, minimum=1)
        rows = page.locator(".ui-datatable__table tbody tr")
        texts = [row.inner_text() for row in rows.all() if row.inner_text().strip()]
        print(f"   Видно единиц оборудования: {len(texts)}", flush=True)
        assert texts, "Мастер не видит ни одной единицы оборудования"
        foreign = [text for text in texts if "Цех №3" not in text]
        assert not foreign, "Мастер видит оборудование чужого цеха:\n" + "\n".join(foreign)
        print("   Все строки относятся к Цеху №3", flush=True)

        print("3. Пробую открыть чужой раздел /users напрямую", flush=True)
        goto(page, "/users")
        wait_path(page, "/")
        wait_h1(page, "Дашборд руководителя")
        print(f"   Произошёл возврат на: {h1_text(page)}", flush=True)
    finally:
        context.close()

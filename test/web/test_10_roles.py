"""Роль мастера: урезанное меню, только свой цех и запрет чужого раздела."""

from settings import EMAIL, PASSWORD
from ui import (
    clear_session,
    data_rows,
    goto,
    h1_text,
    login,
    nav,
    text,
    texts,
    wait_css_text,
    wait_h1,
    wait_path,
    wait_rows,
)

MASTER_EMAIL = "sidorov@toir-prof.ru"
MASTER_PASSWORD = "toir2027"


def test_master_scope(page):
    try:
        clear_session(page)
        login(page, MASTER_EMAIL, MASTER_PASSWORD)
        wait_css_text(page, ".layout-profile__name", "Сидоров С.С.", 30_000)

        labels = texts(page, ".layout-nav-item__label")
        print(f"1. Меню мастера: {', '.join(labels)}", flush=True)
        assert labels == ["Дашборд", "Заявки", "Оборудование", "График ТО"]
        for forbidden in ("Аналитика", "Справочники", "Отчёты", "Пользователи"):
            assert forbidden not in labels, f"Мастеру показан раздел «{forbidden}»"

        print("2. Открываю «Оборудование»", flush=True)
        nav(page, "Оборудование")
        wait_h1(page, "Оборудование")
        wait_rows(page, minimum=1)
        rows = data_rows(page)
        row_texts = [text(row) for row in rows]
        print(f"   Видно единиц оборудования: {len(row_texts)}", flush=True)
        assert row_texts, "Мастер не видит ни одной единицы оборудования"
        foreign = [row for row in row_texts if "Цех №3" not in row]
        assert not foreign, "Мастер видит оборудование чужого цеха:\n" + "\n".join(foreign)
        print("   Все строки относятся к Цеху №3", flush=True)

        print("3. Пробую открыть чужой раздел /users напрямую", flush=True)
        goto(page, "/users")
        wait_path(page, "/", 30_000)
        wait_h1(page, "Дашборд руководителя")
        print(f"   Произошёл возврат на: {h1_text(page)}", flush=True)
    finally:
        try:
            clear_session(page)
            login(page, EMAIL, PASSWORD)
        except Exception as exc:  # noqa: BLE001 - возврат админа не должен скрыть ошибку
            print(f"  Не удалось вернуть администратора: {exc}", flush=True)

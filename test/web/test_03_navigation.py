"""Навигация по всем разделам бокового меню."""

from ui import goto, h1_text, nav, wait_h1, wait_path

SECTIONS = [
    ("Дашборд", "/", "Дашборд руководителя"),
    ("Аналитика", "/analytics", "Аналитика"),
    ("Заявки", "/work-orders", "Заявки"),
    ("Оборудование", "/equipment", "Оборудование"),
    ("График ТО", "/schedule", "График планового ТО"),
    ("Справочники", "/references", "Справочники"),
    ("Отчёты", "/reports", "Отчёты"),
    ("Пользователи", "/users", "Пользователи"),
]


def test_all_menu_sections(page, guard, console_errors):
    goto(page, "/")
    wait_h1(page, "Дашборд руководителя")

    for index, (label, path, heading) in enumerate(SECTIONS, start=1):
        guard.wait_if_needed()
        print(f"{index}. Клик по меню «{label}»", flush=True)
        nav(page, label)
        wait_path(page, path)
        wait_h1(page, heading)
        page.wait_for_timeout(700)
        print(f"   OK: {h1_text(page)} ({path})", flush=True)

    crashes = [item for item in console_errors if item.startswith("pageerror:")]
    print(f"Ошибок JS: {len(crashes)}; сообщений консоли: {len(console_errors)}", flush=True)
    assert not crashes, "В браузере произошли необработанные ошибки:\n" + "\n".join(crashes)

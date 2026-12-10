"""Навигация по всем разделам бокового меню."""

from ui import goto, h1_text, nav, pause, wait_h1, wait_path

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


def test_all_menu_sections(page, guard, logs):
    goto(page, "/")
    wait_h1(page, "Дашборд руководителя")

    for index, (label, path, heading) in enumerate(SECTIONS, start=1):
        guard.wait_if_needed()
        print(f"{index}. Клик по меню «{label}»", flush=True)
        nav(page, label)
        wait_path(page, path, 30_000)
        wait_h1(page, heading)
        pause(700)
        print(f"   OK: {h1_text(page)} ({path})", flush=True)

    crashes = logs.js_errors()
    print(
        f"Ошибок JS: {len(crashes)}; сообщений консоли: {len(logs.items)}",
        flush=True,
    )
    for message in logs.items[:5]:
        print(f"   {message}", flush=True)
    assert not crashes, "В браузере произошли необработанные ошибки:\n" + "\n".join(
        crashes
    )

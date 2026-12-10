"""Отчёты: построение предпросмотра по кнопке и проверка таблицы."""

from ui import goto, wait_h1


def test_reports_preview(page):
    goto(page, "/reports")
    wait_h1(page, "Отчёты")
    page.wait_for_selector("#report-type", timeout=60_000)

    print("1. Нажимаю «Сформировать» с параметрами по умолчанию", flush=True)
    page.get_by_role("button", name="Сформировать", exact=True).click()

    page.wait_for_selector(".page-reports__toolbar-title", timeout=90_000)
    page.wait_for_function(
        "() => [...document.querySelectorAll('.page-reports__table tbody tr')]"
        ".some((row) => row.innerText.trim() && !row.querySelector('.page-reports__table-empty'))",
        timeout=60_000,
    )

    title = page.locator(".page-reports__toolbar-title").inner_text().strip()
    rows = page.locator(".page-reports__table tbody tr")
    filled = [row for row in rows.all() if row.inner_text().strip()]
    headers = [text.strip() for text in page.locator(".page-reports__table thead th").all_inner_texts()]
    print(f"2. Открылся «{title}»", flush=True)
    print(f"   Колонки: {', '.join(headers[:8])}", flush=True)
    print(f"   Строк с данными: {len(filled)}", flush=True)
    assert len(filled) > 0, "Предпросмотр отчёта пуст"

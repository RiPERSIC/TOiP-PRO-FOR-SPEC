"""Аналитика: фильтр по цехам и проверка, что он уходит во все блоки."""

from ui import goto, h1_text, wait_h1

BLOCKS = [
    "Сводка по заявкам",
    "Анализ простоев",
    "Анализ материалов",
    "Выполнение графика ТО",
    "Эффективность бригад",
]


def test_workshop_filter_applies_to_all_blocks(page):
    goto(page, "/analytics")
    wait_h1(page, "Аналитика")
    page.wait_for_selector(".an-multiselect__control", timeout=60_000)
    page.wait_for_timeout(2500)

    titles = [text.strip() for text in page.locator(".ui-card__title").all_inner_texts()]
    print(f"1. Блоки аналитики: {', '.join(titles)}", flush=True)
    missing = [name for name in BLOCKS if name not in titles]
    assert not missing, f"Не загрузились блоки: {missing}"

    print("2. Открываю список цехов", flush=True)
    page.locator(".an-multiselect__control").click()
    page.wait_for_selector(".an-multiselect__menu", state="visible", timeout=10_000)
    options = page.locator(".an-multiselect__option")
    assert options.count() == 3, f"Ожидалось 3 цеха, найдено {options.count()}"
    labels = [options.nth(i).inner_text().replace("\n", " · ") for i in range(3)]
    print("   Цеха: " + " | ".join(labels), flush=True)

    print("3. Снимаю галочки с Цеха №1 и Цеха №2, оставляю только Цех №3", flush=True)
    options.nth(0).locator("input").click()
    options.nth(1).locator("input").click()
    assert options.nth(2).locator("input").is_checked(), "Цех №3 должен остаться выбранным"
    current = page.locator(".an-multiselect__value").inner_text().strip()
    print(f"   В поле фильтра: {current}", flush=True)
    assert "Цех №3" in current

    requests = []
    page.on(
        "request",
        lambda request: requests.append(request.url)
        if "/api/v1/analytics/" in request.url
        else None,
    )

    print("4. Нажимаю «Применить»", flush=True)
    page.get_by_role("button", name="Применить", exact=True).click()
    page.wait_for_timeout(7000)

    print(f"5. Запросов к аналитике после клика: {len(requests)}", flush=True)
    for url in requests[:8]:
        print("   " + url.split("/api/v1/")[-1], flush=True)
    assert len(requests) >= 4, "После применения фильтра блоки не перезапросили данные"
    without = [url for url in requests if "workshopIds=WS-3" not in url]
    assert not without, "Не все запросы содержат workshopIds=WS-3:\n" + "\n".join(without)

    assert h1_text(page) == "Аналитика"
    print("6. Фильтр применён: все блоки запросили только Цех №3", flush=True)

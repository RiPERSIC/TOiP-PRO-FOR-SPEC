"""Аналитика: фильтр по цехам и проверка, что он уходит во все блоки."""

import time

from selenium.webdriver.common.by import By

from ui import (
    click,
    click_button,
    find,
    find_all,
    goto,
    h1_text,
    pause,
    text,
    texts,
    wait,
    wait_count,
    wait_css,
    wait_h1,
)

BLOCKS = [
    "Сводка по заявкам",
    "Анализ простоев",
    "Анализ материалов",
    "Выполнение графика ТО",
    "Эффективность бригад",
]


def _analytics_requests(guard) -> list[str]:
    return [url for url in guard.drain() if "/api/v1/analytics/" in url]


def test_workshop_filter_applies_to_all_blocks(page, guard):
    goto(page, "/analytics")
    wait_h1(page, "Аналитика")
    wait_css(page, ".an-multiselect__control", 60_000)
    pause(2500)

    titles = texts(page, ".ui-card__title")
    print(f"1. Блоки аналитики: {', '.join(titles)}", flush=True)
    missing = [name for name in BLOCKS if name not in titles]
    assert not missing, f"Не загрузились блоки: {missing}"

    print("2. Открываю список цехов", flush=True)
    click(find(page, ".an-multiselect__control"))
    wait_css(page, ".an-multiselect__menu", 10_000)
    options = wait_count(page, ".an-multiselect__option", 3, 10_000)
    labels = [option.text.replace("\n", " · ") for option in options]
    print("   Цеха: " + " | ".join(labels), flush=True)

    print("3. Снимаю галочки с Цеха №1 и Цеха №2, оставляю только Цех №3", flush=True)
    click(find_all(page, ".an-multiselect__option")[0].find_element(By.CSS_SELECTOR, "input"))
    click(find_all(page, ".an-multiselect__option")[1].find_element(By.CSS_SELECTOR, "input"))
    third = find_all(page, ".an-multiselect__option")[2].find_element(
        By.CSS_SELECTOR, "input"
    )
    assert third.is_selected(), "Цех №3 должен остаться выбранным"
    current = text(find(page, ".an-multiselect__value"))
    print(f"   В поле фильтра: {current}", flush=True)
    assert "Цех №3" in current

    guard.drain()
    print("4. Нажимаю «Применить»", flush=True)
    click_button(page, "Применить")

    requests: list[str] = []
    deadline = time.time() + 30
    while time.time() < deadline and len(requests) < 4:
        time.sleep(0.5)
        requests.extend(_analytics_requests(guard))
    time.sleep(3)
    requests.extend(_analytics_requests(guard))

    print(f"5. Запросов к аналитике после клика: {len(requests)}", flush=True)
    for url in requests[:8]:
        print("   " + url.split("/api/v1/")[-1], flush=True)
    assert len(requests) >= 4, "После применения фильтра блоки не перезапросили данные"
    without = [url for url in requests if "workshopIds=WS-3" not in url]
    assert not without, "Не все запросы содержат workshopIds=WS-3:\n" + "\n".join(without)

    assert h1_text(page) == "Аналитика"
    print("6. Фильтр применён: все блоки запросили только Цех №3", flush=True)

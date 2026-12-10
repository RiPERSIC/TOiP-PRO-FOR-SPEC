"""Проверка входа: неверный пароль и успешный вход через форму."""

from settings import BASE_URL, EMAIL, PASSWORD


def test_login_form_rejects_wrong_password(browser):
    context = browser.new_context(
        viewport={"width": 1440, "height": 1000},
        locale="ru-RU",
        timezone_id="Europe/Moscow",
    )
    page = context.new_page()
    try:
        print("1. Открываю страницу входа", flush=True)
        page.goto(BASE_URL + "/login", wait_until="domcontentloaded")
        page.wait_for_selector("#login-email", timeout=60_000)
        assert page.locator("#login-title").inner_text().strip() == "Вход в систему"

        print("2. Ввожу неверный пароль и нажимаю «Войти»", flush=True)
        page.fill("#login-email", EMAIL)
        page.fill("#login-password", "wrong-password-123")
        page.click("button[type=submit]")

        error_box = page.locator(".page-login__error")
        error_box.wait_for(state="visible", timeout=30_000)
        message = error_box.inner_text().strip()
        print(f"   Сообщение формы: {message}", flush=True)
        assert "Неверный" in message, f"Ожидалось сообщение о неверной паре, получено: {message}"
        assert page.url.rstrip("/").endswith("/login"), "После ошибки форма должна остаться открытой"

        print("3. Ввожу верный пароль и нажимаю «Войти»", flush=True)
        page.fill("#login-password", PASSWORD)
        page.click("button[type=submit]")
        page.wait_for_url(BASE_URL + "/", timeout=90_000)
        page.wait_for_selector(".ui-kpi", timeout=90_000)

        heading = page.locator("h1").first.inner_text().strip()
        print(f"4. Вход выполнен, открыт экран: {heading}", flush=True)
        assert heading == "Дашборд руководителя"
    finally:
        context.close()

"""Проверка входа: неверный пароль и успешный вход через форму."""

from settings import EMAIL, PASSWORD
from ui import clear_session, click, fill, find, h1_text, wait_css, wait_path


def test_login_form_rejects_wrong_password(driver):
    print("1. Открываю страницу входа", flush=True)
    clear_session(driver)
    wait_css(driver, "#login-email", 60_000)
    assert find(driver, "#login-title").text.strip() == "Вход в систему"

    print("2. Ввожу неверный пароль и нажимаю «Войти»", flush=True)
    fill(find(driver, "#login-email"), EMAIL)
    fill(find(driver, "#login-password"), "wrong-password-123")
    click(find(driver, "button[type=submit]"))

    error_box = wait_css(driver, ".page-login__error", 30_000)
    message = error_box.text.strip()
    print(f"   Сообщение формы: {message}", flush=True)
    assert "Неверный" in message, f"Ожидалось сообщение о неверной паре, получено: {message}"
    assert driver.current_url.rstrip("/").endswith("/login"), (
        "После ошибки форма должна остаться открытой"
    )

    print("3. Ввожу верный пароль и нажимаю «Войти»", flush=True)
    fill(find(driver, "#login-password"), PASSWORD)
    click(find(driver, "button[type=submit]"))
    wait_path(driver, "/", 90_000)
    wait_css(driver, ".ui-kpi", 90_000)

    heading = h1_text(driver)
    print(f"4. Вход выполнен, открыт экран: {heading}", flush=True)
    assert heading == "Дашборд руководителя"

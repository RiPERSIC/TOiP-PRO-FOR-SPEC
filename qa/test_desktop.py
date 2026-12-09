"""Native Windows UI tests: real Avalonia process, UI Automation controls and live C# API."""
import os
import re
import subprocess
import sys
import time

import pytest

from qa.conftest import ROOT

pytestmark = pytest.mark.desktop


def wait_for(predicate, seconds=12):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            value = predicate()
            if value:
                return value
        except Exception:
            pass
        time.sleep(.1)
    raise AssertionError("Desktop condition was not met before timeout")


class Desktop:
    def __init__(self, process, app, backend):
        self.process, self.app, self.backend = process, app, backend

    def window(self):
        return self.app.top_window()

    def control(self, automation_id):
        return self.window().child_window(auto_id=automation_id).wrapper_object()

    def click(self, automation_id):
        wait_for(lambda: self.control(automation_id).is_enabled())
        self.control(automation_id).click_input()

    def login(self, password="toir2027"):
        self.control("login_api").set_edit_text(self.backend.base)
        self.control("login_email").set_edit_text("admin@toir-prof.ru")
        self.control("login_password").set_edit_text(password)
        self.click("login_submit")

    def navigate(self, route, title):
        self.click(route)
        wait_for(lambda: self.control("page_title").window_text() == title)
        wait_for(lambda: self.control("shell_refresh").is_enabled())

    def text(self):
        return "\n".join(c.window_text() for c in self.window().descendants(control_type="Text"))


@pytest.fixture(scope="session")
def desktop_build():
    if sys.platform != "win32":
        pytest.fail("--desktop requires Windows and an unlocked interactive desktop")
    subprocess.run(["dotnet", "build", "desktop/Toir.Prof.Desktop.sln", "-c", "Release", "--nologo"], cwd=ROOT, check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    return ROOT / "desktop/src/Toir.Prof.Desktop/bin/Release/net10.0/Toir.Prof.Desktop.exe"


@pytest.fixture
def desktop(app, desktop_build, tmp_path, request):
    from pywinauto import Application
    env = os.environ.copy()
    env.update(TOIR_API_URL=app.base, TOIR_DESKTOP_DATA_DIR=str(tmp_path / "desktop-profile"))
    process = subprocess.Popen([str(desktop_build)], cwd=ROOT, env=env)
    value = None
    try:
        ui = Application(backend="uia").connect(process=process.pid, timeout=15)
        value = Desktop(process, ui, app)
        wait_for(lambda: value.control("login_email").is_visible())
        yield value
    finally:
        # Snapshot only this test process; no other desktop windows or user profile files are touched.
        artifacts = ROOT / "artifacts/desktop"
        artifacts.mkdir(parents=True, exist_ok=True)
        try:
            name = re.sub(r"[^a-zA-Z0-9_-]", "_", request.node.name)[:180]
            if value is not None:
                value.window().capture_as_image().save(artifacts / (name + ".png"))
        except Exception:
            pass
        process.terminate()
        try: process.wait(10)
        except subprocess.TimeoutExpired: process.kill(); process.wait()


def login(desktop):
    desktop.login()
    wait_for(lambda: desktop.control("page_title").window_text() == "Дашборд")


def test_desktop_rejects_bad_password_then_logs_in_and_out(desktop):
    desktop.login("Wrong2027!")
    wait_for(lambda: "Неверный" in desktop.text())
    login(desktop)
    desktop.click("logout")
    wait_for(lambda: desktop.control("login_email").is_visible())


@pytest.mark.parametrize("route,title", [
    ("dashboard", "Дашборд"), ("work-orders", "Заявки на ремонт"), ("equipment", "Оборудование"),
    ("schedule", "График технического обслуживания"), ("materials", "Материалы"), ("brigades", "Бригады"),
    ("users", "Пользователи"), ("workshops", "Цеха"), ("reports", "Отчёты"),
    ("notifications", "Уведомления"), ("audit", "Аудит"), ("settings", "Настройки"),
])
def test_desktop_navigation_buttons(desktop, route, title):
    login(desktop)
    desktop.navigate(route, title)
    assert "Внутренняя ошибка" not in desktop.text()


def test_desktop_onec_button_performs_real_exchange(desktop):
    login(desktop)
    desktop.navigate("settings", "Настройки")
    desktop.click("onec_sync")
    wait_for(lambda: "Обмен выполнен" in desktop.control("onec_status").window_text())
    with desktop.backend.db() as db:
        assert db.execute("SELECT count(*) FROM onec_material_links").fetchone()[0] == 4
        assert db.execute("SELECT count(*) FROM integration_log WHERE system='1c'").fetchone()[0] == 1


def test_desktop_onec_failure_is_visible_and_retry_works(desktop):
    login(desktop)
    desktop.navigate("settings", "Настройки")
    desktop.backend.mock.mode = "unavailable"
    desktop.click("onec_sync")
    wait_for(lambda: "Ошибка обмена" in desktop.control("onec_status").window_text())
    desktop.backend.mock.mode = "ok"
    desktop.click("onec_sync")
    wait_for(lambda: "Обмен выполнен" in desktop.control("onec_status").window_text())


def test_desktop_equipment_search_and_reset_buttons(desktop):
    login(desktop)
    desktop.navigate("equipment", "Оборудование")
    desktop.control("equipment_search").set_edit_text("not-existing-qa-equipment")
    desktop.click("equipment_find")
    wait_for(lambda: "Оборудование не найдено." in desktop.text())
    desktop.click("equipment_reset")
    wait_for(lambda: desktop.control("equipment_search").get_value() == "")
    wait_for(lambda: "EQ-001" in desktop.text())


def test_desktop_example_service_history_is_visible(desktop):
    desktop.backend.command("--example-data")
    login(desktop)
    desktop.navigate("equipment", "Оборудование")
    desktop.control("equipment_search").set_edit_text("EX-EQ-001")
    desktop.click("equipment_find")
    wait_for(lambda: "EX-EQ-001" in desktop.text())
    history = desktop.window().child_window(title="История ТО", control_type="Button")
    history.wait("visible enabled", timeout=10)
    # The row actions can be horizontally clipped on a narrow window; UIA invokes the actual button.
    history.wrapper_object().invoke()
    wait_for(lambda: "EX-WO-001" in desktop.text())
    assert "Выполнено" in desktop.text()

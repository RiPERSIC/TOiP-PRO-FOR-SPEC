"""Запуск браузера и подключение Selenium WebDriver.

Браузер запускается как обычный процесс с ``--remote-debugging-port``, а
Selenium подключается к нему через ``debuggerAddress``. Так проверки работают
в настоящем Edge/Chrome, а не в отдельном встроенном браузере, и тот же
механизм использует ``live.py`` для окна, которое остаётся открытым.
"""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options as ChromeOptions
from selenium.webdriver.edge.options import Options as EdgeOptions

from settings import BASE_URL, BROWSER, DEBUGGER_ADDRESS, HEADLESS

WINDOW_SIZE = "1440,1000"
PAGE_LOAD_TIMEOUT = 120

# Отключает поток /api/v1/events (он не участвует в кликах, а на стенде
# упирается в CORS и создаёт повторы) и считает запросы к API для RateGuard.
INJECT_SCRIPT = r"""
(() => {
  try {
    const key = '__toir_api';
    const originalFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      let url = '';
      let method = 'GET';
      if (typeof input === 'string') {
        url = input;
      } else if (input && input.url) {
        url = input.url;
        method = input.method || method;
      }
      if (init && init.method) method = init.method;
      if (url.indexOf('/api/v1/events') !== -1) {
        return new Promise(() => {});
      }
      if (url.indexOf('/api/v1/') !== -1 && String(method).toUpperCase() !== 'OPTIONS') {
        try {
          const raw = sessionStorage.getItem(key);
          const list = raw ? JSON.parse(raw) : [];
          list.push({ url: url, at: Date.now() });
          sessionStorage.setItem(key, JSON.stringify(list));
        } catch (e) {}
      }
      return originalFetch(input, init);
    };
  } catch (e) {}
})();
"""


def _windows_paths(name: str) -> list[Path]:
    relative = {
        "edge": r"Microsoft\Edge\Application\msedge.exe",
        "chrome": r"Google\Chrome\Application\chrome.exe",
    }[name]
    roots = [
        os.environ.get("ProgramFiles(x86)"),
        os.environ.get("ProgramFiles"),
        os.environ.get("LOCALAPPDATA"),
    ]
    return [Path(root) / relative for root in roots if root]


def _find_browser(name: str) -> tuple[str, str]:
    if name not in {"edge", "chrome"}:
        raise RuntimeError(f"Неизвестный браузер: {name}. Допустимо: auto, edge, chrome.")

    if sys.platform == "win32":
        for candidate in _windows_paths(name):
            if candidate.exists():
                return name, str(candidate)
    elif sys.platform == "darwin":
        mac = {
            "edge": "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "chrome": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        }[name]
        if Path(mac).exists():
            return name, mac

    commands = {
        "edge": ["microsoft-edge", "microsoft-edge-stable"],
        "chrome": [
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
        ],
    }[name]
    for command in commands:
        found = shutil.which(command)
        if found:
            return name, found

    raise RuntimeError(
        f"Не найден {name}. Установите Microsoft Edge или Google Chrome "
        "либо укажите другой браузер в TOIR_BROWSER."
    )


def find_browser(name: str | None = None) -> tuple[str, str]:
    """Возвращает (имя, путь к исполняемому файлу) установленного браузера."""
    requested = (name or BROWSER or "auto").strip().lower()
    if requested != "auto":
        return _find_browser(requested)

    errors: list[str] = []
    for candidate in ("edge", "chrome"):
        try:
            return _find_browser(candidate)
        except RuntimeError as exc:
            errors.append(str(exc))
    raise RuntimeError("Не найден ни Edge, ни Chrome.\n" + "\n".join(errors))


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        return sock.connect_ex(("127.0.0.1", port)) == 0


def wait_debugger(port: int, process=None, timeout: float = 90.0) -> dict:
    """Ждёт, пока браузер откроет порт отладки, и возвращает сведения о нём."""
    deadline = time.time() + timeout
    last_error: Exception | None = None
    url = f"http://127.0.0.1:{port}/json/version"
    while time.time() < deadline:
        if process is not None and process.poll() is not None:
            raise RuntimeError(
                f"Браузер завершился с кодом {process.returncode}, не открыв порт {port}."
            )
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                return json.load(response)
        except Exception as exc:  # noqa: BLE001 - браузер стартует не сразу
            last_error = exc
            time.sleep(0.5)
    raise RuntimeError(
        f"Браузер не открыл порт отладки {port} за {timeout:.0f} с.\n"
        f"Последняя ошибка: {last_error}"
    )


def stop_process(process: subprocess.Popen | None) -> None:
    """Останавливает браузер вместе со всеми дочерними процессами."""
    if process is None or process.poll() is not None:
        return
    if sys.platform == "win32":
        subprocess.run(
            ["taskkill", "/PID", str(process.pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()


def cleanup_profile(profile: Path | None) -> None:
    if profile is None:
        return
    for _ in range(6):
        shutil.rmtree(profile, ignore_errors=True)
        if not profile.exists():
            return
        time.sleep(0.5)


def launch_browser(
    name: str,
    executable: str,
    headless: bool,
    start_url: str = "about:blank",
    port: int | None = None,
    profile: Path | None = None,
) -> tuple[subprocess.Popen, Path, int]:
    """Запускает Edge/Chrome с портом отладки и отдельным профилем."""
    port = free_port() if port is None else port
    if profile is None:
        profile = Path(tempfile.mkdtemp(prefix="toir-web-"))
    else:
        profile = Path(profile)
        profile.mkdir(parents=True, exist_ok=True)
    arguments = [
        executable,
        f"--remote-debugging-port={port}",
        f"--user-data-dir={profile}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        f"--window-size={WINDOW_SIZE}",
        "--lang=ru-RU",
    ]
    if headless:
        arguments.append("--headless=new")
    if sys.platform.startswith("linux"):
        arguments.append("--disable-dev-shm-usage")
    arguments.append(start_url)

    process = subprocess.Popen(
        arguments,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        wait_debugger(port, process)
    except Exception:
        stop_process(process)
        cleanup_profile(profile)
        raise
    return process, profile, port


def _options(name: str):
    options = EdgeOptions() if name == "edge" else ChromeOptions()
    options.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    return options


def connect(name: str, address: str):
    """Подключается Selenium к уже запущенному браузеру."""
    options = _options(name)
    options.debugger_address = address
    driver_class = webdriver.Edge if name == "edge" else webdriver.Chrome
    return driver_class(options=options)


class BrowserSession:
    """Браузер на весь прогон: запуск, подключение и уборка."""

    def __init__(self) -> None:
        self.name, self.executable = find_browser()
        self.process: subprocess.Popen | None = None
        self.profile: Path | None = None
        self.driver = None
        self.attached = bool(DEBUGGER_ADDRESS)

        try:
            if self.attached:
                address = DEBUGGER_ADDRESS
            else:
                self.process, self.profile, port = launch_browser(
                    self.name, self.executable, HEADLESS
                )
                address = f"127.0.0.1:{port}"

            self.driver = connect(self.name, address)
            self.driver.set_page_load_timeout(PAGE_LOAD_TIMEOUT)
            if not HEADLESS and not self.attached:
                try:
                    self.driver.set_window_size(1440, 1000)
                except Exception:  # noqa: BLE001 - размер окна не критичен
                    pass
            self.driver.execute_cdp_cmd(
                "Page.addScriptToEvaluateOnNewDocument", {"source": INJECT_SCRIPT}
            )
            self.driver.get(BASE_URL + "/login")
        except BaseException:
            self.close()
            raise

    def close(self) -> None:
        driver, self.driver = self.driver, None
        if driver is not None:
            try:
                driver.quit()
            except Exception:  # noqa: BLE001 - браузер мог уже закрыться
                pass
        if self.process is not None:
            stop_process(self.process)
            self.process = None
        if self.profile is not None:
            cleanup_profile(self.profile)
            self.profile = None

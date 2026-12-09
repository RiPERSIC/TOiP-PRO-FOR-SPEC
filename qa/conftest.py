import os
import socket
import subprocess
import threading
import time
from pathlib import Path

import psycopg
from psycopg import sql
import pytest
import requests

from qa.onec_demo import DemoServer

ROOT = Path(__file__).resolve().parents[1]
DLL = ROOT / "backend/src/Toir.Api/bin/Release/net10.0/Toir.Api.dll"


def pytest_addoption(parser):
    parser.addoption("--desktop", action="store_true", help="Run native Windows UI tests")
    parser.addoption("--web", action="store_true", help="Run browser checks against the running web client")


def pytest_collection_modifyitems(config, items):
    for item in items:
        if "desktop" in item.keywords and not config.getoption("--desktop"):
            item.add_marker(pytest.mark.skip(reason="Use --desktop on interactive Windows to run UI tests"))
        if "web" in item.keywords and not config.getoption("--web"):
            item.add_marker(pytest.mark.skip(reason="Use web-check.cmd or --web with the stand running"))


def connection_string(value):
    if value.startswith(("postgres://", "postgresql://")):
        return value
    keys = {"host": "host", "port": "port", "database": "dbname", "username": "user", "password": "password"}
    options = dict(part.split("=", 1) for part in value.split(";") if "=" in part)
    return psycopg.conninfo.make_conninfo(**{keys[k.strip().lower()]: v for k, v in options.items() if k.strip().lower() in keys})


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Stand:
    def __init__(self, dsn, env, base, mock):
        self.dsn, self.env, self.base, self.mock = dsn, env, base, mock
        self.tokens = {}

    def command(self, flag):
        # Never pass database credentials as process arguments or include them in test reports.
        result = subprocess.run(["dotnet", str(DLL), flag], cwd=ROOT / "backend", env=self.env,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", timeout=60)
        assert result.returncode == 0, f"Backend command {flag} failed (see local test process logs)"
        return result.stdout

    def db(self):
        return psycopg.connect(self.dsn, autocommit=True)

    def token(self, name="admin"):
        if name not in self.tokens:
            response = requests.post(self.base + "/auth/login", json={"email": name + "@toir-prof.ru", "password": "toir2027"}, timeout=15)
            assert response.status_code == 200
            self.tokens[name] = response.json()["data"]["accessToken"]
        return self.tokens[name]

    def request(self, method, path, *, user="admin", status=200, **kwargs):
        headers = kwargs.pop("headers", {})
        if user is not None:
            headers["Authorization"] = "Bearer " + self.token(user)
        response = requests.request(method, self.base + path, headers=headers, timeout=30, **kwargs)
        assert response.status_code == status, f"{method} {path}: {response.status_code} {response.text[:600]}"
        return response.json().get("data")


@pytest.fixture(scope="session")
def stand(tmp_path_factory):
    raw = os.environ.get("QA_DATABASE_URL", "")
    if not raw:
        pytest.fail("Set QA_DATABASE_URL to a disposable database named toir_test_* or use test-python.cmd")
    dsn = connection_string(raw)
    with psycopg.connect(dsn, autocommit=True) as db:
        name = db.execute("SELECT current_database()").fetchone()[0]
        if not name.startswith("toir_test_"):
            pytest.fail("Refusing to reset a non-test database: name must start with toir_test_")
    subprocess.run(["dotnet", "build", "backend/ToirProf.slnx", "-c", "Release", "--nologo"], cwd=ROOT, check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    mock = DemoServer(("127.0.0.1", 0))
    thread = threading.Thread(target=mock.serve_forever, daemon=True)
    thread.start()
    port = free_port()
    env = os.environ.copy()
    env.update(DATABASE_URL=raw, TOIR_ROOT=str(ROOT / "backend"), JWT_SECRET="python-qa-isolated-test-secret-at-least-32-chars",
               RATE_LIMIT="10000", LOGIN_RATE_LIMIT="10000", DISABLE_HOUSEKEEPING="1", REQUIRE_HTTPS="false",
               ONEC_URL=f"http://127.0.0.1:{mock.server_port}", ONEC_USER="", ONEC_PASSWORD="", ASPNETCORE_ENVIRONMENT="Development")
    value = Stand(dsn, env, f"http://127.0.0.1:{port}/api/v1", mock)
    value.command("--migrate")
    logs = tmp_path_factory.mktemp("stand") / "api.log"
    with logs.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(["dotnet", str(DLL), "--urls", f"http://127.0.0.1:{port}"], env=env, cwd=ROOT / "backend", stdout=log, stderr=log)
        try:
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    pytest.fail("Isolated API stopped during startup: " + str(logs))
                try:
                    if requests.get(f"http://127.0.0.1:{port}/health", timeout=1).status_code == 200:
                        break
                except requests.RequestException:
                    pass
                time.sleep(.15)
            else:
                pytest.fail("Isolated API startup timed out: " + str(logs))
            yield value
        finally:
            process.terminate()
            try: process.wait(10)
            except subprocess.TimeoutExpired: process.kill(); process.wait()
            mock.shutdown()
            thread.join(5)
            mock.server_close()


@pytest.fixture
def app(stand):
    with stand.db() as db:
        tables = [r[0] for r in db.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations'")]
        db.execute(sql.SQL("TRUNCATE {} RESTART IDENTITY CASCADE").format(sql.SQL(",").join(map(sql.Identifier, tables))))
    stand.mock.reset()
    stand.tokens.clear()
    stand.command("--seed")
    return stand

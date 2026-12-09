from datetime import datetime, timedelta, timezone
from decimal import Decimal
import time

import psycopg
import pytest
import requests


def create_order(app, equipment="EQ-001", **extra):
    body = dict(equipmentId=equipment, type="emergency", priority="high", description="Проверка ремонта Python", reason="Износ ремня")
    body.update(extra)
    return app.request("POST", "/work-orders", json=body, status=201)


def test_login_logout_and_session_revocation(app):
    token = app.token()
    assert app.request("GET", "/auth/me")["role"] == "admin"
    app.request("POST", "/auth/logout")
    response = requests.get(app.base + "/auth/me", headers={"Authorization": "Bearer " + token}, timeout=10)
    assert response.status_code == 401


def test_wrong_password_is_rejected(app):
    app.request("POST", "/auth/login", user=None, status=401, json={"email": "admin@toir-prof.ru", "password": "wrong"})


@pytest.mark.parametrize("path", ["/equipment", "/materials", "/work-orders", "/maintenance-schedule", "/brigades", "/workshops", "/notifications", "/analytics/dashboard"])
def test_authenticated_read_routes(app, path):
    assert app.request("GET", path) is not None
    app.request("GET", path, user=None, status=401)


def test_master_scope_and_admin_only_users(app):
    data = app.request("GET", "/equipment", user="ivanov")
    assert data["items"] and all(item["workshopId"] == "WS-1" for item in data["items"])
    app.request("GET", "/users", user="ivanov", status=403)
    app.request("GET", "/equipment/EQ-006", user="ivanov", status=404)


def test_create_assign_start_usage_complete_close(app):
    order = create_order(app)
    oid = order["id"]
    app.request("POST", f"/work-orders/{oid}/assign", json={"brigadeId": "BR-1"})
    assert app.request("POST", f"/work-orders/{oid}/start")["status"] == "in_progress"
    with app.db() as db:
        old_quantity, old_price = db.execute("SELECT quantity,price FROM materials WHERE id='M-001'").fetchone()
    app.request("POST", f"/work-orders/{oid}/materials", status=201, json={"materialId": "M-001", "quantity": 2})
    app.request("POST", f"/work-orders/{oid}/cancel", status=409, json={"reason": "Нельзя отменить начатую"})
    app.request("POST", f"/work-orders/{oid}/complete", json={"report": "Ремень заменён, проверка выполнена", "materials": []})
    assert app.request("POST", f"/work-orders/{oid}/close")["status"] in ("closed", "done")
    with app.db() as db:
        assert db.execute("SELECT quantity FROM materials WHERE id='M-001'").fetchone()[0] == old_quantity - 2
        assert db.execute("SELECT quantity,unit_price FROM material_usages WHERE work_order_id=%s", (oid,)).fetchone() == (Decimal(2), old_price)
        assert db.execute("SELECT count(*) FROM audit_log WHERE entity_id=%s", (oid,)).fetchone()[0] >= 5


def test_insufficient_stock_rolls_back_completion(app):
    oid = create_order(app)["id"]
    app.request("POST", f"/work-orders/{oid}/assign", json={"brigadeId": "BR-1"})
    app.request("POST", f"/work-orders/{oid}/start")
    with app.db() as db:
        before = db.execute("SELECT quantity FROM materials WHERE id='M-001'").fetchone()[0]
    app.request("POST", f"/work-orders/{oid}/complete", status=409, json={"report": "Проверка отката", "materials": [{"materialId": "M-001", "quantity": 999999}]})
    with app.db() as db:
        assert db.execute("SELECT status FROM work_orders WHERE id=%s", (oid,)).fetchone()[0] == "in_progress"
        assert db.execute("SELECT quantity FROM materials WHERE id='M-001'").fetchone()[0] == before
        assert db.execute("SELECT count(*) FROM material_usages WHERE work_order_id=%s", (oid,)).fetchone()[0] == 0


def test_create_idempotency_and_conflict(app):
    body = dict(equipmentId="EQ-001", type="current", priority="medium", description="Повтор Python")
    key = {"Idempotency-Key": "qa-create-order"}
    a = app.request("POST", "/work-orders", status=201, json=body, headers=key)
    b = app.request("POST", "/work-orders", status=201, json=body, headers=key)
    assert a["id"] == b["id"]
    app.request("POST", "/work-orders", status=409, json={**body, "description": "Другая операция"}, headers=key)


@pytest.mark.parametrize("statement,values", [
    ("UPDATE materials SET quantity=-1 WHERE id=%s", ("M-001",)),
    ("UPDATE equipment SET workshop_id=%s WHERE id='EQ-001'", ("missing-workshop",)),
    ("UPDATE equipment SET started_on=%s WHERE id='EQ-001'", (datetime.now().date() + timedelta(days=30),)),
    ("UPDATE work_orders SET status='closed' WHERE id=%s", ("WO-001",)),
])
def test_database_constraints_are_enforced(app, statement, values):
    with app.db() as db:
        # Use a known order created by this test rather than relying on seeded work-order ids.
        if "work_orders" in statement:
            values = (create_order(app)["id"],)
        with pytest.raises(psycopg.IntegrityError):
            db.execute(statement, values)


def test_physical_connections_close_after_requests(app):
    for _ in range(8):
        app.request("GET", "/auth/me")
    deadline = time.monotonic() + 3
    with app.db() as db:
        while time.monotonic() < deadline:
            count = db.execute("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND application_name='ToirProf.Api'").fetchone()[0]
            if count == 0:
                break
            time.sleep(.05)
    assert count == 0, "API left PostgreSQL connections open (pooling must be disabled)"


@pytest.mark.parametrize("format,signature", [("pdf", b"%PDF"), ("xlsx", b"PK"), ("csv", b"\xef\xbb\xbf")])
def test_real_report_downloads(app, format, signature):
    export = app.request("POST", "/export/report", status=201, json={"type": "equipment", "format": format, "entityId": "EQ-001"})
    url = app.base.split("/api/v1")[0] + export["url"]
    response = requests.get(url, timeout=15)
    assert response.status_code == 200 and response.content.startswith(signature)


def test_optional_example_data_is_idempotent_and_visible_through_api(app):
    with app.db() as db:
        assert db.execute("SELECT count(*) FROM equipment WHERE id LIKE 'EX-%'").fetchone()[0] == 0
    app.command("--example-data")
    app.command("--example-data")
    data = app.request("GET", "/equipment?search=EX-EQ&pageSize=100")
    assert data["total"] == 30
    with app.db() as db:
        assert db.execute("SELECT count(*) FROM users WHERE id LIKE 'EX-%'").fetchone()[0] == 12
        assert db.execute("SELECT count(*) FROM work_orders WHERE id LIKE 'EX-WO-%' AND status='closed'").fetchone()[0] == 60
        assert db.execute("SELECT count(*) FROM schedules WHERE id LIKE 'EX-%'").fetchone()[0] == 120
        assert db.execute("SELECT count(*) FROM material_usages WHERE id LIKE 'EX-%'").fetchone()[0] == 60
        assert db.execute("SELECT count(*) FROM example_data_batches").fetchone()[0] == 1
    detail = app.request("GET", "/equipment/EX-EQ-001")
    assert len(detail["workOrders"]) == 3
    assert len(detail["schedule"]) == 4
    assert sum(x["status"] == "done" for x in detail["schedule"]) == 2
    assert all(x["maintenanceTypeName"] for x in detail["schedule"])
    assert app.request("GET", "/work-orders?equipmentId=EX-EQ-001")["items"]


def test_example_collision_rolls_back_without_overwriting_existing_data(app):
    import subprocess
    from qa.conftest import DLL, ROOT
    item = app.request("POST", "/equipment", status=201, json={"inventoryNumber": "EX-EQ-001", "name": "Моя техника", "model": "TEST", "workshopId": "WS-1", "commissioningDate": "2020-01-01"})
    result = subprocess.run(["dotnet", str(DLL), "--example-data"], cwd=ROOT / "backend", env=app.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    assert result.returncode != 0
    with app.db() as db:
        assert db.execute("SELECT name FROM equipment WHERE id=%s", (item["id"],)).fetchone()[0] == "Моя техника"
        assert db.execute("SELECT count(*) FROM workshops WHERE id LIKE 'EX-%'").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM example_data_batches").fetchone()[0] == 0

import copy
import pytest


def test_catalog_import_and_log(app):
    result = app.request("POST", "/integrations/1c/sync")
    assert result["status"] == "success" and result["received"] == 4
    with app.db() as db:
        assert db.execute("SELECT count(*) FROM onec_material_links").fetchone()[0] == 4
        assert db.execute("SELECT quantity FROM materials WHERE code='EX-MAT-1'").fetchone()[0] == 0
    status = app.request("GET", "/integrations/1c/status")
    assert status["configured"] and status["history"][0]["result"]["status"] == "success"


@pytest.mark.parametrize("role", [None, "ivanov", "egorov", "kuznetsov"])
def test_exchange_permissions(app, role):
    expected = 401 if role is None else 403
    app.request("POST", "/integrations/1c/sync", user=role, status=expected)
    app.request("GET", "/integrations/1c/status", user=role, status=expected)


def test_engineer_can_exchange(app):
    assert app.request("POST", "/integrations/1c/sync", user="belov")["status"] == "success"


def test_simultaneous_exchange_is_rejected(app):
    with app.db() as db:
        db.execute("SELECT pg_advisory_lock(82734195)")
        try:
            app.request("POST", "/integrations/1c/sync", status=409)
        finally:
            db.execute("SELECT pg_advisory_unlock(82734195)")


def test_examples_can_be_added_after_catalog_import(app):
    app.request("POST", "/integrations/1c/sync")
    app.command("--example-data")
    app.command("--example-data")
    with app.db() as db:
        assert db.execute("SELECT quantity FROM materials WHERE code='EX-MAT-1'").fetchone()[0] == 140
    result = app.request("POST", "/integrations/1c/sync")
    assert result["sent"] >= 60 and result["pending"] == 0


def test_writeoffs_exactly_once_and_stock_history_unchanged(app):
    app.command("--example-data")
    with app.db() as db:
        before = db.execute("SELECT quantity,price FROM materials WHERE id='EX-MAT-1'").fetchone()
        historical_price = db.execute("SELECT unit_price FROM material_usages WHERE id='EX-USE-001-0'").fetchone()[0]
    first = app.request("POST", "/integrations/1c/sync")
    assert first["sent"] >= 60 and app.mock.count() == first["sent"]
    second = app.request("POST", "/integrations/1c/sync")
    assert second["sent"] == 0 and app.mock.count() == first["sent"]
    with app.db() as db:
        quantity, price = db.execute("SELECT quantity,price FROM materials WHERE id='EX-MAT-1'").fetchone()
        assert quantity == before[0] and float(price) == 410.5
        assert db.execute("SELECT unit_price FROM material_usages WHERE id='EX-USE-001-0'").fetchone()[0] == historical_price


def test_unavailable_service_preserves_queue_and_records_failure(app):
    app.command("--example-data")
    app.mock.mode = "unavailable"
    result = app.request("POST", "/integrations/1c/sync", status=502)
    assert result["status"] == "failed"
    state = app.request("GET", "/integrations/1c/status")
    assert state["pending"] >= 60 and state["history"][0]["result"]["status"] == "failed"
    with app.db() as db:
        assert db.execute("SELECT count(*) FROM onec_deliveries").fetchone()[0] == 0
    app.mock.mode = "ok"
    assert app.request("POST", "/integrations/1c/sync")["sent"] >= 60


def test_lost_receipt_retry_does_not_duplicate_remote_documents(app):
    app.command("--example-data")
    app.mock.mode = "bad_receipt"
    app.request("POST", "/integrations/1c/sync", status=502)
    remote_count = app.mock.count()
    assert remote_count >= 60
    with app.db() as db:
        assert db.execute("SELECT count(*) FROM onec_deliveries").fetchone()[0] == 0
    app.mock.mode = "ok"
    assert app.request("POST", "/integrations/1c/sync")["sent"] == remote_count
    assert app.mock.count() == remote_count


def test_partial_acknowledgement_stays_pending_until_retry(app):
    app.command("--example-data")
    app.mock.mode = "partial"
    first = app.request("POST", "/integrations/1c/sync")
    assert first["status"] == "partial" and first["sent"] == 1 and first["pending"] > 0
    count = app.mock.count()
    app.mock.mode = "ok"
    assert app.request("POST", "/integrations/1c/sync")["pending"] == 0
    assert app.mock.count() == count


@pytest.mark.parametrize("fault", ["duplicate", "negative_price", "unit_conflict"])
def test_invalid_catalog_is_atomic(app, fault):
    app.command("--example-data")
    before = None
    with app.db() as db:
        before = db.execute("SELECT name,price,quantity FROM materials WHERE id='EX-MAT-1'").fetchone()
    if fault == "duplicate":
        app.mock.catalog.append(copy.deepcopy(app.mock.catalog[0]))
    elif fault == "negative_price":
        app.mock.catalog[-1]["price"] = -1
    else:
        app.mock.catalog[-1]["unit"] = "тонна"
    app.request("POST", "/integrations/1c/sync", status=502)
    with app.db() as db:
        assert db.execute("SELECT name,price,quantity FROM materials WHERE id='EX-MAT-1'").fetchone() == before
        assert db.execute("SELECT count(*) FROM onec_material_links").fetchone()[0] == 0
    assert app.mock.count() == 0

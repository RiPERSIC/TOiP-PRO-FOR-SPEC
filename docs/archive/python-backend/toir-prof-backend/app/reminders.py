"""Idempotent maintenance and low-stock reminders; no external messages are sent."""
from .db import connect,many


def tick():
    with connect() as db:
        db.execute("DELETE FROM export_files WHERE expires_at<now()")
        db.execute("DELETE FROM rate_buckets WHERE bucket<floor(extract(epoch FROM now())/60)-5")
        # Retain successful idempotency results for 7 days.
        db.execute("DELETE FROM idempotency_keys WHERE created_at<now()-interval '7 days'")
        db.execute("""INSERT INTO notifications(user_id,message,entity_id,kind,title,severity,dedupe_key)
          SELECT u.id,'Приближается ТО оборудования '||e.inventory_number||' на '||s.planned_date,s.id,
          'schedule','Плановое ТО','warning','schedule:'||s.id||':'||s.planned_date
          FROM schedules s JOIN equipment e ON e.id=s.equipment_id CROSS JOIN users u
          WHERE s.status NOT IN ('completed','cancelled') AND s.planned_date BETWEEN CURRENT_DATE AND CURRENT_DATE+3
          AND u.active AND (u.role IN ('admin','engineer','manager') OR (u.role='master' AND u.workshop_id=e.workshop_id)
          OR (u.role='brigade_member' AND u.brigade_id=s.brigade_id)) ON CONFLICT(user_id,dedupe_key) DO NOTHING""")
        db.execute("""INSERT INTO notifications(user_id,message,entity_id,kind,title,severity,dedupe_key)
          SELECT u.id,'Низкий остаток: '||m.name||' ('||m.quantity||' '||m.unit||')',m.id,
          'material','Склад','warning','stock:'||m.id||':'||CURRENT_DATE
          FROM materials m CROSS JOIN users u WHERE m.quantity<=m.min_quantity AND m.active AND u.active
          AND u.role IN ('admin','engineer','master') ON CONFLICT(user_id,dedupe_key) DO NOTHING""")


if __name__=='__main__': tick()

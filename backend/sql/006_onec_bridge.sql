-- Real 1C pulls the hosted API. Durable payloads and receipts survive API restarts.
CREATE TABLE onec_links (
 kind text NOT NULL CHECK(kind IN ('workshops','equipment','employees','brigades','materials')),
 external_id text NOT NULL CHECK(length(external_id) BETWEEN 1 AND 80),
 local_id text NOT NULL, PRIMARY KEY(kind,external_id), UNIQUE(kind,local_id)
);
CREATE TABLE onec_employees (
 id text PRIMARY KEY, code text UNIQUE NOT NULL, name text NOT NULL,
 workshop_id text REFERENCES workshops, brigade_id text REFERENCES brigades,
 active boolean NOT NULL DEFAULT true,
 user_id text UNIQUE REFERENCES users ON DELETE SET NULL
);
CREATE TABLE onec_outbox (
 id text PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('writeoff','procurement','labor','downtime')),
 payload jsonb NOT NULL, status text NOT NULL DEFAULT 'pending'
 CHECK(status IN ('pending','draft','posted','registered','failed')),
 remote_id text, message text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 acknowledged_at timestamptz,
 CHECK(status NOT IN ('draft','posted','registered') OR remote_id IS NOT NULL)
);
CREATE INDEX onec_outbox_pending_idx ON onec_outbox(status,created_at);
CREATE TABLE onec_labor (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 work_order_id text NOT NULL REFERENCES work_orders,
 employee_id text NOT NULL REFERENCES onec_employees,
 hours numeric(10,3) NOT NULL CHECK(hours>0 AND hours<=744),
 note text NOT NULL DEFAULT '', actor_id text NOT NULL REFERENCES users,
 UNIQUE(work_order_id,employee_id)
);
CREATE TABLE onec_state (
 id integer PRIMARY KEY CHECK(id=1), last_seen timestamptz,
 configuration text, last_import timestamptz, request_at timestamptz
);
INSERT INTO onec_state(id) VALUES(1);

CREATE FUNCTION onec_order_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='closed' AND (TG_OP='INSERT' OR OLD.status<>'closed') THEN
  INSERT INTO onec_outbox(id,kind,payload)
  SELECT 'writeoff:'||u.id,'writeoff',jsonb_build_object(
   'usageId',u.id,'orderId',NEW.id,'orderNumber',NEW.number,
   'materialId',u.material_id,'externalMaterialId',l.external_id,
   'materialCode',m.code,'quantity',u.quantity,'unit',m.unit,
   'price',u.unit_price,'occurredAt',u.created_at)
  FROM material_usages u JOIN materials m ON m.id=u.material_id
  LEFT JOIN onec_links l ON l.kind='materials' AND l.local_id=m.id
  WHERE u.work_order_id=NEW.id ON CONFLICT DO NOTHING;
 END IF;
 -- Versioned full snapshots include cancellation/closure; a stale version never replaces a newer one.
 INSERT INTO onec_outbox(id,kind,payload) VALUES(
  'downtime:'||NEW.id||':'||extract(epoch FROM clock_timestamp())::text,'downtime',
  jsonb_build_object('orderId',NEW.id,'number',NEW.number,'equipmentId',NEW.equipment_id,
   'status',NEW.status,'plannedStart',NEW.planned_start,'plannedEnd',NEW.planned_end,
   'actualStart',NEW.actual_start,'actualEnd',NEW.actual_end,'updatedAt',clock_timestamp()));
 RETURN NEW;
END $$;
CREATE TRIGGER onec_orders AFTER INSERT OR UPDATE ON work_orders FOR EACH ROW EXECUTE FUNCTION onec_order_event();
-- Historical completed facts are explicitly queued during upgrade; no synthetic business data.
INSERT INTO onec_outbox(id,kind,payload)
 SELECT 'writeoff:'||u.id,'writeoff',jsonb_build_object('usageId',u.id,'orderId',w.id,
 'orderNumber',w.number,'materialId',m.id,'materialCode',m.code,'quantity',u.quantity,
 'unit',m.unit,'price',u.unit_price,'occurredAt',u.created_at)
 FROM material_usages u JOIN materials m ON m.id=u.material_id
 JOIN work_orders w ON w.id=u.work_order_id WHERE w.status='closed'
 AND NOT EXISTS(SELECT 1 FROM onec_deliveries d WHERE d.usage_id=u.id);

-- Explicit date trigger required by Appendix 5, plus cancellation, status and audit rules.
CREATE FUNCTION equipment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.status='decommissioned' AND NEW.status<>OLD.status THEN
  RAISE EXCEPTION 'Decommissioned equipment cannot be reactivated' USING ERRCODE='23514';
 END IF;
 IF NEW.started_on>CURRENT_DATE THEN
  RAISE EXCEPTION 'Equipment start cannot be in the future' USING ERRCODE='23514';
 END IF;
 IF NEW.status='decommissioned' AND NEW.decommissioned_on IS NULL THEN NEW.decommissioned_on=CURRENT_DATE; END IF;
 NEW.updated_at=clock_timestamp(); RETURN NEW;
END $$;
CREATE TRIGGER equipment_guard BEFORE INSERT OR UPDATE ON equipment FOR EACH ROW EXECUTE FUNCTION equipment_guard();

CREATE FUNCTION order_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allowed boolean;
BEGIN
 IF NEW.created_at>clock_timestamp() OR NEW.planned_start<NEW.created_at OR NEW.planned_end<=NEW.planned_start
 OR (NEW.actual_start IS NOT NULL AND NEW.actual_start<NEW.created_at)
 OR (NEW.actual_end IS NOT NULL AND (NEW.actual_start IS NULL OR NEW.actual_end<=NEW.actual_start)) THEN
  RAISE EXCEPTION 'Invalid work order dates' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.status='cancelled' AND OLD.actual_start IS NOT NULL THEN
   RAISE EXCEPTION 'Cannot cancel a started order' USING ERRCODE='23514';
  END IF;
  IF NEW.status<>OLD.status THEN
   allowed=CASE OLD.status
    WHEN 'created' THEN NEW.status IN ('assigned','cancelled')
    WHEN 'assigned' THEN NEW.status IN ('in_progress','cancelled')
    WHEN 'in_progress' THEN NEW.status IN ('awaiting_parts','completed')
    WHEN 'awaiting_parts' THEN NEW.status='in_progress'
    WHEN 'completed' THEN NEW.status='closed' ELSE false END;
   IF NOT allowed THEN RAISE EXCEPTION 'Invalid work order transition' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 NEW.updated_at=clock_timestamp(); RETURN NEW;
END $$;
CREATE TRIGGER order_date_and_state_guard BEFORE INSERT OR UPDATE ON work_orders FOR EACH ROW EXECUTE FUNCTION order_guard();

CREATE FUNCTION protect_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status<>'created' THEN RAISE EXCEPTION 'Only created orders can be deleted' USING ERRCODE='23514'; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER order_delete_guard BEFORE DELETE ON work_orders FOR EACH ROW EXECUTE FUNCTION protect_delete();

CREATE FUNCTION usage_stock_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_state text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Material usages are immutable' USING ERRCODE='23514'; END IF;
 SELECT status INTO order_state FROM work_orders WHERE id=NEW.work_order_id FOR UPDATE;
 IF order_state<>'in_progress' THEN RAISE EXCEPTION 'Usage requires an in-progress order' USING ERRCODE='23514'; END IF;
 UPDATE materials SET quantity=quantity-NEW.quantity WHERE id=NEW.material_id AND active AND quantity>=NEW.quantity RETURNING price INTO NEW.unit_price;
 IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient material stock' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER usage_stock_guard BEFORE INSERT OR UPDATE OR DELETE ON material_usages FOR EACH ROW EXECUTE FUNCTION usage_stock_guard();

CREATE FUNCTION audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE oldj jsonb; newj jsonb; item text;
BEGIN
 IF TG_OP<>'INSERT' THEN oldj=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN newj=to_jsonb(NEW); END IF;
 item=coalesce(newj->>'id',oldj->>'id')::text;
 INSERT INTO audit_log(actor_id,entity,entity_id,action,old_data,new_data,ip)
 VALUES(nullif(current_setting('app.actor_id',true),'')::text,TG_TABLE_NAME,item,TG_OP,
 oldj-'password_hash',newj-'password_hash',nullif(current_setting('app.ip',true),''));
 RETURN coalesce(NEW,OLD);
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['equipment','work_orders','materials','material_usages','schedules','maintenance_types','users','brigades','workshops'] LOOP
 EXECUTE format('CREATE TRIGGER audit_change AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_change()',t);
 END LOOP;
END $$;

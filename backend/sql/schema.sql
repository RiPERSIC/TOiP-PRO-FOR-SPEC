CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE roles (code text PRIMARY KEY, name text NOT NULL);
CREATE TABLE workshops (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, code text UNIQUE NOT NULL, name text NOT NULL);
CREATE TABLE brigades (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, code text UNIQUE NOT NULL, name text NOT NULL,
 specialization text NOT NULL, workshop_id text REFERENCES workshops ON DELETE RESTRICT,
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE users (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, email text UNIQUE NOT NULL CHECK(email=lower(email)),
 phone text UNIQUE, full_name text NOT NULL, position text, password_hash text NOT NULL,
 role text NOT NULL REFERENCES roles(code), workshop_id text REFERENCES workshops ON DELETE RESTRICT,
 brigade_id text REFERENCES brigades ON DELETE RESTRICT, active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(role <> 'master' OR workshop_id IS NOT NULL),
 CHECK(role <> 'brigade_member' OR brigade_id IS NOT NULL)
);
CREATE TABLE equipment (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, inventory_number text UNIQUE NOT NULL,
 name text NOT NULL, model text NOT NULL DEFAULT '', serial_number text,
 workshop_id text NOT NULL REFERENCES workshops ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','in_repair','idle','decommissioned')),
 running_hours numeric(14,2) NOT NULL DEFAULT 0 CONSTRAINT equipment_running_hours_check CHECK(running_hours>=0),
 commissioned_on date NOT NULL, started_on date NOT NULL, decommissioned_on date,
 manufacturer text, warranty_until date, passport_url text, location text,
 created_by text REFERENCES users ON DELETE RESTRICT, updated_by text REFERENCES users ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 deleted_at timestamptz, CHECK(started_on >= commissioned_on),
 CHECK(decommissioned_on IS NULL OR decommissioned_on > commissioned_on)
);
CREATE TABLE maintenance_types (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, code text UNIQUE NOT NULL, name text NOT NULL,
 description text NOT NULL DEFAULT '', period_days integer CHECK(period_days > 0),
 period_hours numeric(12,2) CONSTRAINT maintenance_types_period_hours_check CHECK(period_hours > 0),
 duration_hours numeric(12,2) NOT NULL CHECK(duration_hours > 0), requires_stop boolean NOT NULL DEFAULT true,
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE maintenance_norms (
 equipment_id text REFERENCES equipment ON DELETE RESTRICT,
 maintenance_type_id text REFERENCES maintenance_types ON DELETE RESTRICT,
 duration_hours numeric(12,2) NOT NULL CHECK(duration_hours>0), PRIMARY KEY(equipment_id,maintenance_type_id)
);
CREATE TABLE schedules (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, equipment_id text NOT NULL REFERENCES equipment ON DELETE RESTRICT,
 maintenance_type_id text NOT NULL REFERENCES maintenance_types ON DELETE RESTRICT, planned_date date NOT NULL,
 brigade_id text REFERENCES brigades ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','assigned','in_progress','completed','cancelled')),
 cancel_reason text, note text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(equipment_id,maintenance_type_id,planned_date)
);
CREATE SEQUENCE order_number_seq;
CREATE TABLE work_orders (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 number text UNIQUE NOT NULL DEFAULT ('Z-' || extract(year FROM CURRENT_DATE)::text || '-' || lpad(nextval('order_number_seq')::text,6,'0')),
 equipment_id text NOT NULL REFERENCES equipment ON DELETE RESTRICT,
 maintenance_type_id text REFERENCES maintenance_types ON DELETE RESTRICT,
 schedule_id text UNIQUE REFERENCES schedules ON DELETE RESTRICT,
 created_by text NOT NULL REFERENCES users ON DELETE RESTRICT, brigade_id text REFERENCES brigades ON DELETE RESTRICT,
 type text NOT NULL CHECK(type IN ('planned','emergency','current')),
 priority text NOT NULL CHECK(priority IN ('low','medium','high','critical')),
 description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 500), cause text,
 status text NOT NULL DEFAULT 'created' CHECK(status IN ('created','assigned','in_progress','awaiting_parts','completed','closed','cancelled')),
 planned_start timestamptz NOT NULL, planned_end timestamptz NOT NULL,
 actual_start timestamptz, actual_end timestamptz, report text, cancel_reason text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(type <> 'emergency' OR coalesce(length(trim(cause)),0)>0),
 CHECK(planned_end>planned_start), CHECK(planned_start>=created_at),
 CHECK(actual_start IS NULL OR actual_start>=created_at),
 CHECK(actual_end IS NULL OR (actual_start IS NOT NULL AND actual_end>actual_start)),
 CHECK(status NOT IN ('assigned','in_progress','awaiting_parts','completed','closed') OR brigade_id IS NOT NULL),
 CHECK(status NOT IN ('in_progress','awaiting_parts','completed','closed') OR actual_start IS NOT NULL),
 CHECK(status NOT IN ('completed','closed') OR (actual_end IS NOT NULL AND coalesce(length(trim(report)),0)>0)),
 CONSTRAINT brigade_no_overlap EXCLUDE USING gist
 (brigade_id WITH =, tstzrange(planned_start,planned_end,'[)') WITH &&)
 WHERE (brigade_id IS NOT NULL AND status IN ('assigned','in_progress','awaiting_parts'))
);
CREATE TABLE materials (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, code text UNIQUE NOT NULL, name text NOT NULL,
 unit text NOT NULL, quantity numeric(14,3) NOT NULL CHECK(quantity>=0),
 min_quantity numeric(14,3) NOT NULL CHECK(min_quantity>=0),
 price numeric(14,2) NOT NULL CHECK(price>=0), location text, supplier text,
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE material_usages (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, work_order_id text NOT NULL REFERENCES work_orders ON DELETE CASCADE,
 material_id text NOT NULL REFERENCES materials ON DELETE RESTRICT,
 quantity numeric(14,3) NOT NULL CHECK(quantity>0), unit_price numeric(14,2) NOT NULL CHECK(unit_price>=0),
 comment text NOT NULL DEFAULT '', created_by text NOT NULL REFERENCES users ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(work_order_id,material_id)
);
CREATE TABLE audit_log (
 id bigserial PRIMARY KEY, actor_id text, entity text NOT NULL, entity_id text NOT NULL,
 action text NOT NULL, old_data jsonb, new_data jsonb, ip text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE notifications (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 message text NOT NULL, entity_id text, kind text NOT NULL DEFAULT 'work_order',
 title text NOT NULL DEFAULT 'ТОиР-Проф', severity text NOT NULL DEFAULT 'info',
 dedupe_key text, UNIQUE(user_id,dedupe_key),
 read_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE auth_sessions (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 refresh_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE rate_buckets (key text NOT NULL, bucket bigint NOT NULL, hits integer NOT NULL, PRIMARY KEY(key,bucket));
CREATE TABLE export_files (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, owner_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 token_hash text UNIQUE NOT NULL, content bytea NOT NULL, filename text NOT NULL, media_type text NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE TABLE integration_log (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, actor_id text NOT NULL REFERENCES users ON DELETE RESTRICT,
 system text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE idempotency_keys (
 user_id text NOT NULL REFERENCES users, key text NOT NULL, request_hash text NOT NULL,
 status integer NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(user_id,key)
);
CREATE INDEX equipment_workshop_idx ON equipment(workshop_id,status);
CREATE INDEX orders_equipment_idx ON work_orders(equipment_id,status);
CREATE INDEX orders_brigade_idx ON work_orders(brigade_id,status);
CREATE INDEX schedules_date_idx ON schedules(planned_date,status);
CREATE INDEX audit_entity_idx ON audit_log(entity,entity_id,created_at);
CREATE INDEX usage_order_idx ON material_usages(work_order_id);
CREATE INDEX notifications_user_idx ON notifications(user_id,read_at);

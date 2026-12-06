--
-- PostgreSQL database dump
--

\restrict TZTpleMkT7FEqoyxYtlfaBeCJ02LN6uor55fusAFIJchzZ6FY8R2MTNoEyIW6bY

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_schedule_id_fkey;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_maintenance_type_id_fkey;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_equipment_id_fkey;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_created_by_fkey;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_brigade_id_fkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_workshop_id_fkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_role_fkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_brigade_id_fkey;
ALTER TABLE IF EXISTS ONLY public.schedules DROP CONSTRAINT IF EXISTS schedules_maintenance_type_id_fkey;
ALTER TABLE IF EXISTS ONLY public.schedules DROP CONSTRAINT IF EXISTS schedules_equipment_id_fkey;
ALTER TABLE IF EXISTS ONLY public.schedules DROP CONSTRAINT IF EXISTS schedules_brigade_id_fkey;
ALTER TABLE IF EXISTS ONLY public.notifications DROP CONSTRAINT IF EXISTS notifications_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.material_usages DROP CONSTRAINT IF EXISTS material_usages_work_order_id_fkey;
ALTER TABLE IF EXISTS ONLY public.material_usages DROP CONSTRAINT IF EXISTS material_usages_material_id_fkey;
ALTER TABLE IF EXISTS ONLY public.material_usages DROP CONSTRAINT IF EXISTS material_usages_created_by_fkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_norms DROP CONSTRAINT IF EXISTS maintenance_norms_maintenance_type_id_fkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_norms DROP CONSTRAINT IF EXISTS maintenance_norms_equipment_id_fkey;
ALTER TABLE IF EXISTS ONLY public.integration_log DROP CONSTRAINT IF EXISTS integration_log_actor_id_fkey;
ALTER TABLE IF EXISTS ONLY public.idempotency_keys DROP CONSTRAINT IF EXISTS idempotency_keys_user_id_fkey;
ALTER TABLE IF EXISTS ONLY public.export_files DROP CONSTRAINT IF EXISTS export_files_owner_id_fkey;
ALTER TABLE IF EXISTS ONLY public.equipment DROP CONSTRAINT IF EXISTS equipment_workshop_id_fkey;
ALTER TABLE IF EXISTS ONLY public.equipment DROP CONSTRAINT IF EXISTS equipment_updated_by_fkey;
ALTER TABLE IF EXISTS ONLY public.equipment DROP CONSTRAINT IF EXISTS equipment_created_by_fkey;
ALTER TABLE IF EXISTS ONLY public.brigades DROP CONSTRAINT IF EXISTS brigades_workshop_id_fkey;
ALTER TABLE IF EXISTS ONLY public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_user_id_fkey;
DROP TRIGGER IF EXISTS usage_stock_guard ON public.material_usages;
DROP TRIGGER IF EXISTS order_delete_guard ON public.work_orders;
DROP TRIGGER IF EXISTS order_date_and_state_guard ON public.work_orders;
DROP TRIGGER IF EXISTS equipment_guard ON public.equipment;
DROP TRIGGER IF EXISTS audit_change ON public.workshops;
DROP TRIGGER IF EXISTS audit_change ON public.work_orders;
DROP TRIGGER IF EXISTS audit_change ON public.users;
DROP TRIGGER IF EXISTS audit_change ON public.schedules;
DROP TRIGGER IF EXISTS audit_change ON public.materials;
DROP TRIGGER IF EXISTS audit_change ON public.material_usages;
DROP TRIGGER IF EXISTS audit_change ON public.maintenance_types;
DROP TRIGGER IF EXISTS audit_change ON public.equipment;
DROP TRIGGER IF EXISTS audit_change ON public.brigades;
DROP INDEX IF EXISTS public.usage_order_idx;
DROP INDEX IF EXISTS public.schedules_date_idx;
DROP INDEX IF EXISTS public.orders_equipment_idx;
DROP INDEX IF EXISTS public.orders_brigade_idx;
DROP INDEX IF EXISTS public.notifications_user_idx;
DROP INDEX IF EXISTS public.equipment_workshop_idx;
DROP INDEX IF EXISTS public.audit_entity_idx;
ALTER TABLE IF EXISTS ONLY public.workshops DROP CONSTRAINT IF EXISTS workshops_pkey;
ALTER TABLE IF EXISTS ONLY public.workshops DROP CONSTRAINT IF EXISTS workshops_code_key;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_schedule_id_key;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_pkey;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS work_orders_number_key;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_pkey;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_phone_key;
ALTER TABLE IF EXISTS ONLY public.users DROP CONSTRAINT IF EXISTS users_email_key;
ALTER TABLE IF EXISTS ONLY public.schema_migrations DROP CONSTRAINT IF EXISTS schema_migrations_pkey;
ALTER TABLE IF EXISTS ONLY public.schedules DROP CONSTRAINT IF EXISTS schedules_pkey;
ALTER TABLE IF EXISTS ONLY public.schedules DROP CONSTRAINT IF EXISTS schedules_equipment_id_maintenance_type_id_planned_date_key;
ALTER TABLE IF EXISTS ONLY public.roles DROP CONSTRAINT IF EXISTS roles_pkey;
ALTER TABLE IF EXISTS ONLY public.rate_buckets DROP CONSTRAINT IF EXISTS rate_buckets_pkey;
ALTER TABLE IF EXISTS ONLY public.notifications DROP CONSTRAINT IF EXISTS notifications_user_id_dedupe_key_key;
ALTER TABLE IF EXISTS ONLY public.notifications DROP CONSTRAINT IF EXISTS notifications_pkey;
ALTER TABLE IF EXISTS ONLY public.materials DROP CONSTRAINT IF EXISTS materials_pkey;
ALTER TABLE IF EXISTS ONLY public.materials DROP CONSTRAINT IF EXISTS materials_code_key;
ALTER TABLE IF EXISTS ONLY public.material_usages DROP CONSTRAINT IF EXISTS material_usages_work_order_id_material_id_key;
ALTER TABLE IF EXISTS ONLY public.material_usages DROP CONSTRAINT IF EXISTS material_usages_pkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_types DROP CONSTRAINT IF EXISTS maintenance_types_pkey;
ALTER TABLE IF EXISTS ONLY public.maintenance_types DROP CONSTRAINT IF EXISTS maintenance_types_code_key;
ALTER TABLE IF EXISTS ONLY public.maintenance_norms DROP CONSTRAINT IF EXISTS maintenance_norms_pkey;
ALTER TABLE IF EXISTS ONLY public.integration_log DROP CONSTRAINT IF EXISTS integration_log_pkey;
ALTER TABLE IF EXISTS ONLY public.idempotency_keys DROP CONSTRAINT IF EXISTS idempotency_keys_pkey;
ALTER TABLE IF EXISTS ONLY public.export_files DROP CONSTRAINT IF EXISTS export_files_token_hash_key;
ALTER TABLE IF EXISTS ONLY public.export_files DROP CONSTRAINT IF EXISTS export_files_pkey;
ALTER TABLE IF EXISTS ONLY public.equipment DROP CONSTRAINT IF EXISTS equipment_pkey;
ALTER TABLE IF EXISTS ONLY public.equipment DROP CONSTRAINT IF EXISTS equipment_inventory_number_key;
ALTER TABLE IF EXISTS ONLY public.brigades DROP CONSTRAINT IF EXISTS brigades_pkey;
ALTER TABLE IF EXISTS ONLY public.brigades DROP CONSTRAINT IF EXISTS brigades_code_key;
ALTER TABLE IF EXISTS ONLY public.work_orders DROP CONSTRAINT IF EXISTS brigade_no_overlap;
ALTER TABLE IF EXISTS ONLY public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_refresh_hash_key;
ALTER TABLE IF EXISTS ONLY public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_pkey;
ALTER TABLE IF EXISTS ONLY public.audit_log DROP CONSTRAINT IF EXISTS audit_log_pkey;
ALTER TABLE IF EXISTS public.audit_log ALTER COLUMN id DROP DEFAULT;
DROP TABLE IF EXISTS public.workshops;
DROP TABLE IF EXISTS public.work_orders;
DROP TABLE IF EXISTS public.users;
DROP TABLE IF EXISTS public.schema_migrations;
DROP TABLE IF EXISTS public.schedules;
DROP TABLE IF EXISTS public.roles;
DROP TABLE IF EXISTS public.rate_buckets;
DROP SEQUENCE IF EXISTS public.order_number_seq;
DROP TABLE IF EXISTS public.notifications;
DROP TABLE IF EXISTS public.materials;
DROP TABLE IF EXISTS public.material_usages;
DROP TABLE IF EXISTS public.maintenance_types;
DROP TABLE IF EXISTS public.maintenance_norms;
DROP TABLE IF EXISTS public.integration_log;
DROP TABLE IF EXISTS public.idempotency_keys;
DROP TABLE IF EXISTS public.export_files;
DROP TABLE IF EXISTS public.equipment;
DROP TABLE IF EXISTS public.brigades;
DROP TABLE IF EXISTS public.auth_sessions;
DROP SEQUENCE IF EXISTS public.audit_log_id_seq;
DROP TABLE IF EXISTS public.audit_log;
DROP PROCEDURE IF EXISTS public.workshop_report(IN p_workshop text, IN p_start timestamp with time zone, IN p_end timestamp with time zone, INOUT result jsonb);
DROP FUNCTION IF EXISTS public.usage_stock_guard();
DROP FUNCTION IF EXISTS public.protect_delete();
DROP FUNCTION IF EXISTS public.order_guard();
DROP FUNCTION IF EXISTS public.next_maintenance_date(p_equipment text, p_type text);
DROP FUNCTION IF EXISTS public.equipment_guard();
DROP FUNCTION IF EXISTS public.equipment_downtime_hours(p_equipment text, p_start timestamp with time zone, p_end timestamp with time zone);
DROP FUNCTION IF EXISTS public.audit_change();
DROP EXTENSION IF EXISTS btree_gist;
--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: audit_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.audit_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: equipment_downtime_hours(text, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.equipment_downtime_hours(p_equipment text, p_start timestamp with time zone, p_end timestamp with time zone) RETURNS numeric
    LANGUAGE sql STABLE
    AS $$
 WITH spans AS (
 SELECT range_agg(tstzrange(greatest(actual_start,p_start),least(coalesce(actual_end,now()),p_end),'[)')) AS r
 FROM work_orders WHERE equipment_id=p_equipment AND actual_start IS NOT NULL
 AND actual_start<p_end AND coalesce(actual_end,now())>p_start AND p_end>p_start
 ), pieces AS (SELECT unnest(r) AS r FROM spans)
 SELECT coalesce(sum(extract(epoch FROM upper(r)-lower(r))/3600),0)::numeric FROM pieces
$$;


--
-- Name: equipment_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.equipment_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: next_maintenance_date(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_maintenance_date(p_equipment text, p_type text) RETURNS date
    LANGUAGE sql STABLE
    AS $$
 SELECT coalesce((SELECT max(w.actual_end::date) FROM work_orders w WHERE w.equipment_id=p_equipment
 AND w.maintenance_type_id=p_type AND w.status IN ('completed','closed')),e.commissioned_on)+m.period_days
 FROM equipment e CROSS JOIN maintenance_types m WHERE e.id=p_equipment AND m.id=p_type
$$;


--
-- Name: order_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.order_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: protect_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF OLD.status<>'created' THEN RAISE EXCEPTION 'Only created orders can be deleted' USING ERRCODE='23514'; END IF;
 RETURN OLD;
END $$;


--
-- Name: usage_stock_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.usage_stock_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE order_state text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Material usages are immutable' USING ERRCODE='23514'; END IF;
 SELECT status INTO order_state FROM work_orders WHERE id=NEW.work_order_id FOR UPDATE;
 IF order_state<>'in_progress' THEN RAISE EXCEPTION 'Usage requires an in-progress order' USING ERRCODE='23514'; END IF;
 UPDATE materials SET quantity=quantity-NEW.quantity WHERE id=NEW.material_id AND active AND quantity>=NEW.quantity RETURNING price INTO NEW.unit_price;
 IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient material stock' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


--
-- Name: workshop_report(text, timestamp with time zone, timestamp with time zone, jsonb); Type: PROCEDURE; Schema: public; Owner: -
--

CREATE PROCEDURE public.workshop_report(IN p_workshop text, IN p_start timestamp with time zone, IN p_end timestamp with time zone, INOUT result jsonb DEFAULT NULL::jsonb)
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF p_end<=p_start THEN RAISE EXCEPTION 'Invalid report period' USING ERRCODE='23514'; END IF;
 SELECT jsonb_build_object(
 'equipment_count',(SELECT count(*) FROM equipment WHERE workshop_id=p_workshop AND deleted_at IS NULL),
 'equipment_by_status',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM (SELECT status,count(*) n FROM equipment WHERE workshop_id=p_workshop AND deleted_at IS NULL GROUP BY status) x),
 'orders_created',count(*) FILTER(WHERE w.created_at>=p_start AND w.created_at<p_end),
 'orders_completed',count(*) FILTER(WHERE w.actual_end>=p_start AND w.actual_end<p_end),
 'orders_overdue',count(*) FILTER(WHERE w.planned_end<least(now(),p_end) AND w.status NOT IN ('closed','completed','cancelled')),
 'average_completion_hours',coalesce(avg(extract(epoch FROM w.actual_end-w.actual_start)/3600) FILTER(WHERE w.actual_end>=p_start AND w.actual_end<p_end),0),
 'downtime_hours',(SELECT coalesce(sum(equipment_downtime_hours(id,p_start,p_end)),0) FROM equipment WHERE workshop_id=p_workshop),
 'failure_causes',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT w2.cause,count(*) count FROM work_orders w2 JOIN equipment e2 ON e2.id=w2.equipment_id WHERE e2.workshop_id=p_workshop AND w2.created_at>=p_start AND w2.created_at<p_end AND w2.cause IS NOT NULL GROUP BY w2.cause ORDER BY count(*) DESC LIMIT 10) x),
 'top_materials',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT m.code,m.name,m.unit,sum(u.quantity) quantity,sum(u.quantity*u.unit_price) cost FROM material_usages u JOIN materials m ON m.id=u.material_id JOIN work_orders wo ON wo.id=u.work_order_id JOIN equipment eq ON eq.id=wo.equipment_id WHERE eq.workshop_id=p_workshop AND u.created_at>=p_start AND u.created_at<p_end GROUP BY m.id ORDER BY sum(u.quantity*u.unit_price) DESC LIMIT 5) x)
 ) INTO result FROM work_orders w JOIN equipment e ON e.id=w.equipment_id WHERE e.workshop_id=p_workshop;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    actor_id text,
    entity text NOT NULL,
    entity_id text NOT NULL,
    action text NOT NULL,
    old_data jsonb,
    new_data jsonb,
    ip text,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_log_id_seq OWNED BY public.audit_log.id;


--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_sessions (
    id text NOT NULL,
    user_id text NOT NULL,
    refresh_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone
);


--
-- Name: brigades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brigades (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    specialization text NOT NULL,
    workshop_id text,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: equipment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipment (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    inventory_number text NOT NULL,
    name text NOT NULL,
    model text DEFAULT ''::text NOT NULL,
    serial_number text,
    workshop_id text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    commissioned_on date NOT NULL,
    started_on date NOT NULL,
    decommissioned_on date,
    manufacturer text,
    warranty_until date,
    passport_url text,
    location text,
    created_by text,
    updated_by text,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT equipment_check CHECK ((started_on >= commissioned_on)),
    CONSTRAINT equipment_check1 CHECK (((decommissioned_on IS NULL) OR (decommissioned_on > commissioned_on))),
    CONSTRAINT equipment_status_check CHECK ((status = ANY (ARRAY['active'::text, 'in_repair'::text, 'idle'::text, 'decommissioned'::text])))
);


--
-- Name: export_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_files (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    owner_id text NOT NULL,
    token_hash text NOT NULL,
    content bytea NOT NULL,
    filename text NOT NULL,
    media_type text NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_keys (
    user_id text NOT NULL,
    key text NOT NULL,
    request_hash text NOT NULL,
    status integer NOT NULL,
    response jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: integration_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.integration_log (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    actor_id text NOT NULL,
    system text NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: maintenance_norms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.maintenance_norms (
    equipment_id text NOT NULL,
    maintenance_type_id text NOT NULL,
    duration_hours numeric(12,2) NOT NULL,
    CONSTRAINT maintenance_norms_duration_hours_check CHECK ((duration_hours > (0)::numeric))
);


--
-- Name: maintenance_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.maintenance_types (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    period_days integer,
    duration_hours numeric(12,2) NOT NULL,
    requires_stop boolean DEFAULT true NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT maintenance_types_duration_hours_check CHECK ((duration_hours > (0)::numeric)),
    CONSTRAINT maintenance_types_period_days_check CHECK ((period_days > 0))
);


--
-- Name: material_usages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_usages (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    work_order_id text NOT NULL,
    material_id text NOT NULL,
    quantity numeric(14,3) NOT NULL,
    unit_price numeric(14,2) NOT NULL,
    comment text DEFAULT ''::text NOT NULL,
    created_by text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT material_usages_quantity_check CHECK ((quantity > (0)::numeric)),
    CONSTRAINT material_usages_unit_price_check CHECK ((unit_price >= (0)::numeric))
);


--
-- Name: materials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.materials (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    unit text NOT NULL,
    quantity numeric(14,3) NOT NULL,
    min_quantity numeric(14,3) NOT NULL,
    price numeric(14,2) NOT NULL,
    location text,
    supplier text,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT materials_min_quantity_check CHECK ((min_quantity >= (0)::numeric)),
    CONSTRAINT materials_price_check CHECK ((price >= (0)::numeric)),
    CONSTRAINT materials_quantity_check CHECK ((quantity >= (0)::numeric))
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    user_id text NOT NULL,
    message text NOT NULL,
    entity_id text,
    kind text DEFAULT 'work_order'::text NOT NULL,
    title text DEFAULT 'ТОиР-Проф'::text NOT NULL,
    severity text DEFAULT 'info'::text NOT NULL,
    dedupe_key text,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: order_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: rate_buckets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rate_buckets (
    key text NOT NULL,
    bucket bigint NOT NULL,
    hits integer NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    code text NOT NULL,
    name text NOT NULL
);


--
-- Name: schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schedules (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    equipment_id text NOT NULL,
    maintenance_type_id text NOT NULL,
    planned_date date NOT NULL,
    brigade_id text,
    status text DEFAULT 'planned'::text NOT NULL,
    cancel_reason text,
    note text,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT schedules_status_check CHECK ((status = ANY (ARRAY['planned'::text, 'assigned'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text])))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL,
    checksum text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    email text NOT NULL,
    phone text,
    full_name text NOT NULL,
    "position" text DEFAULT ''::text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL,
    workshop_id text,
    brigade_id text,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT users_check CHECK (((role <> 'master'::text) OR (workshop_id IS NOT NULL))),
    CONSTRAINT users_check1 CHECK (((role <> 'brigade_member'::text) OR (brigade_id IS NOT NULL))),
    CONSTRAINT users_email_check CHECK ((email = lower(email)))
);


--
-- Name: work_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.work_orders (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    number text DEFAULT ((('Z-'::text || (EXTRACT(year FROM CURRENT_DATE))::text) || '-'::text) || lpad((nextval('public.order_number_seq'::regclass))::text, 6, '0'::text)) NOT NULL,
    equipment_id text NOT NULL,
    maintenance_type_id text,
    schedule_id text,
    created_by text NOT NULL,
    brigade_id text,
    type text NOT NULL,
    priority text NOT NULL,
    description text NOT NULL,
    cause text,
    status text DEFAULT 'created'::text NOT NULL,
    planned_start timestamp with time zone NOT NULL,
    planned_end timestamp with time zone NOT NULL,
    actual_start timestamp with time zone,
    actual_end timestamp with time zone,
    report text,
    cancel_reason text,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT work_orders_check CHECK (((type <> 'emergency'::text) OR (COALESCE(length(TRIM(BOTH FROM cause)), 0) > 0))),
    CONSTRAINT work_orders_check1 CHECK ((planned_end > planned_start)),
    CONSTRAINT work_orders_check2 CHECK ((planned_start >= created_at)),
    CONSTRAINT work_orders_check3 CHECK (((actual_start IS NULL) OR (actual_start >= created_at))),
    CONSTRAINT work_orders_check4 CHECK (((actual_end IS NULL) OR ((actual_start IS NOT NULL) AND (actual_end > actual_start)))),
    CONSTRAINT work_orders_check5 CHECK (((status <> ALL (ARRAY['assigned'::text, 'in_progress'::text, 'awaiting_parts'::text, 'completed'::text, 'closed'::text])) OR (brigade_id IS NOT NULL))),
    CONSTRAINT work_orders_check6 CHECK (((status <> ALL (ARRAY['in_progress'::text, 'awaiting_parts'::text, 'completed'::text, 'closed'::text])) OR (actual_start IS NOT NULL))),
    CONSTRAINT work_orders_check7 CHECK (((status <> ALL (ARRAY['completed'::text, 'closed'::text])) OR ((actual_end IS NOT NULL) AND (COALESCE(length(TRIM(BOTH FROM report)), 0) > 0)))),
    CONSTRAINT work_orders_description_check CHECK (((length(TRIM(BOTH FROM description)) >= 1) AND (length(TRIM(BOTH FROM description)) <= 500))),
    CONSTRAINT work_orders_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text]))),
    CONSTRAINT work_orders_status_check CHECK ((status = ANY (ARRAY['created'::text, 'assigned'::text, 'in_progress'::text, 'awaiting_parts'::text, 'completed'::text, 'closed'::text, 'cancelled'::text]))),
    CONSTRAINT work_orders_type_check CHECK ((type = ANY (ARRAY['planned'::text, 'emergency'::text, 'current'::text])))
);


--
-- Name: workshops; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workshops (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    code text NOT NULL,
    name text NOT NULL
);


--
-- Name: audit_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN id SET DEFAULT nextval('public.audit_log_id_seq'::regclass);


--
-- Data for Name: audit_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.audit_log (id, actor_id, entity, entity_id, action, old_data, new_data, ip, created_at) FROM stdin;
1	\N	workshops	WS-1	INSERT	\N	{"id": "WS-1", "code": "Цех №1", "name": "Механосборочный цех"}	\N	2026-12-06 18:01:10.952151+03
2	\N	workshops	WS-2	INSERT	\N	{"id": "WS-2", "code": "Цех №2", "name": "Сварочно-термический цех"}	\N	2026-12-06 18:01:10.952629+03
3	\N	workshops	WS-3	INSERT	\N	{"id": "WS-3", "code": "Цех №3", "name": "Электротехнический цех"}	\N	2026-12-06 18:01:10.95267+03
4	\N	brigades	BR-1	INSERT	\N	{"id": "BR-1", "code": "Бригада №1", "name": "Механики-ремонтники", "active": true, "workshop_id": "WS-1", "specialization": "Механики"}	\N	2026-12-06 18:01:10.953607+03
5	\N	brigades	BR-2	INSERT	\N	{"id": "BR-2", "code": "Бригада №2", "name": "Электрики-сварщики", "active": true, "workshop_id": "WS-2", "specialization": "Сварщики"}	\N	2026-12-06 18:01:10.95372+03
6	\N	brigades	BR-3	INSERT	\N	{"id": "BR-3", "code": "Бригада №3", "name": "Электромонтёры-схемщики", "active": true, "workshop_id": "WS-3", "specialization": "Электрики"}	\N	2026-12-06 18:01:10.953796+03
7	\N	maintenance_types	TO-1	INSERT	\N	{"id": "TO-1", "code": "TO-1", "name": "Ежемесячное ТО", "active": true, "description": "Осмотр, крепления, смазка, температура и вибрация, фильтры и масло", "period_days": 30, "requires_stop": true, "duration_hours": 4.00}	\N	2026-12-06 18:01:10.954619+03
8	\N	maintenance_types	TO-2	INSERT	\N	{"id": "TO-2", "code": "TO-2", "name": "Квартальное ТО", "active": true, "description": "Углублённая диагностика, зазоры, электрооборудование", "period_days": 90, "requires_stop": true, "duration_hours": 8.00}	\N	2026-12-06 18:01:10.954698+03
9	\N	maintenance_types	TO-3	INSERT	\N	{"id": "TO-3", "code": "TO-3", "name": "Полугодовое ТО", "active": true, "description": "Частичная разборка, дефектовка, калибровка", "period_days": 180, "requires_stop": true, "duration_hours": 16.00}	\N	2026-12-06 18:01:10.954737+03
10	\N	maintenance_types	TO-4	INSERT	\N	{"id": "TO-4", "code": "TO-4", "name": "Годовое ТО", "active": true, "description": "Полная разборка, замена изношенных деталей, испытания", "period_days": 365, "requires_stop": true, "duration_hours": 32.00}	\N	2026-12-06 18:01:10.954772+03
11	\N	maintenance_types	TP	INSERT	\N	{"id": "TP", "code": "TP", "name": "Текущий ремонт", "active": true, "description": "Восстановление после отказа", "period_days": null, "requires_stop": true, "duration_hours": 12.00}	\N	2026-12-06 18:01:10.954806+03
12	\N	maintenance_types	KR	INSERT	\N	{"id": "KR", "code": "KR", "name": "Капитальный ремонт", "active": true, "description": "Восстановление ресурса и модернизация", "period_days": null, "requires_stop": true, "duration_hours": 120.00}	\N	2026-12-06 18:01:10.95484+03
13	\N	equipment	EQ-001	INSERT	\N	{"id": "EQ-001", "name": "Токарно-винторезный станок", "model": "16К20", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955014+03:00", "created_by": null, "deleted_at": null, "started_on": "2018-03-15", "updated_at": "2026-12-06T18:01:10.955237+03:00", "updated_by": null, "workshop_id": "WS-1", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2018-03-15", "inventory_number": "EQ-001", "decommissioned_on": null}	\N	2026-12-06 18:01:10.956528+03
14	\N	equipment	EQ-002	INSERT	\N	{"id": "EQ-002", "name": "Вертикально-фрезерный станок", "model": "6Р13Ф3", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955698+03:00", "created_by": null, "deleted_at": null, "started_on": "2019-07-20", "updated_at": "2026-12-06T18:01:10.955705+03:00", "updated_by": null, "workshop_id": "WS-1", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2019-07-20", "inventory_number": "EQ-002", "decommissioned_on": null}	\N	2026-12-06 18:01:10.95665+03
15	\N	equipment	EQ-003	INSERT	\N	{"id": "EQ-003", "name": "Горизонтально-расточной станок", "model": "2М614", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955726+03:00", "created_by": null, "deleted_at": null, "started_on": "2017-11-10", "updated_at": "2026-12-06T18:01:10.955729+03:00", "updated_by": null, "workshop_id": "WS-1", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2017-11-10", "inventory_number": "EQ-003", "decommissioned_on": null}	\N	2026-12-06 18:01:10.956755+03
16	\N	equipment	EQ-004	INSERT	\N	{"id": "EQ-004", "name": "Круглошлифовальный станок", "model": "3У131М", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955738+03:00", "created_by": null, "deleted_at": null, "started_on": "2020-04-05", "updated_at": "2026-12-06T18:01:10.955741+03:00", "updated_by": null, "workshop_id": "WS-1", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2020-04-05", "inventory_number": "EQ-004", "decommissioned_on": null}	\N	2026-12-06 18:01:10.956839+03
17	\N	equipment	EQ-005	INSERT	\N	{"id": "EQ-005", "name": "Координатно-расточной станок", "model": "2Е450", "status": "in_repair", "location": null, "created_at": "2026-12-06T18:01:10.955749+03:00", "created_by": null, "deleted_at": null, "started_on": "2016-09-12", "updated_at": "2026-12-06T18:01:10.955751+03:00", "updated_by": null, "workshop_id": "WS-1", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2016-09-12", "inventory_number": "EQ-005", "decommissioned_on": null}	\N	2026-12-06 18:01:10.956917+03
18	\N	equipment	EQ-006	INSERT	\N	{"id": "EQ-006", "name": "Сварочный автомат", "model": "АДФ-1000", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955758+03:00", "created_by": null, "deleted_at": null, "started_on": "2019-02-02", "updated_at": "2026-12-06T18:01:10.95576+03:00", "updated_by": null, "workshop_id": "WS-2", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2019-02-02", "inventory_number": "EQ-006", "decommissioned_on": null}	\N	2026-12-06 18:01:10.956997+03
19	\N	equipment	EQ-007	INSERT	\N	{"id": "EQ-007", "name": "Полуавтомат сварочный", "model": "ПДГ-500", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955767+03:00", "created_by": null, "deleted_at": null, "started_on": "2020-05-15", "updated_at": "2026-12-06T18:01:10.955769+03:00", "updated_by": null, "workshop_id": "WS-2", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2020-05-15", "inventory_number": "EQ-007", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957035+03
38	\N	schedules	SCH-001	INSERT	\N	{"id": "SCH-001", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.958862+03:00", "equipment_id": "EQ-001", "planned_date": "2027-01-20", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.960002+03
20	\N	equipment	EQ-008	INSERT	\N	{"id": "EQ-008", "name": "Печь муфельная", "model": "СНОЛ-1,6.2,5.2,5/9", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955777+03:00", "created_by": null, "deleted_at": null, "started_on": "2018-08-10", "updated_at": "2026-12-06T18:01:10.955779+03:00", "updated_by": null, "workshop_id": "WS-2", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2018-08-10", "inventory_number": "EQ-008", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957069+03
21	\N	equipment	EQ-009	INSERT	\N	{"id": "EQ-009", "name": "Установка ТВЧ-закалки", "model": "УЗТ-100", "status": "idle", "location": null, "created_at": "2026-12-06T18:01:10.955792+03:00", "created_by": null, "deleted_at": null, "started_on": "2017-11-20", "updated_at": "2026-12-06T18:01:10.955795+03:00", "updated_by": null, "workshop_id": "WS-2", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2017-11-20", "inventory_number": "EQ-009", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957454+03
22	\N	equipment	EQ-010	INSERT	\N	{"id": "EQ-010", "name": "Сварочный выпрямитель", "model": "ВДУ-506", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955807+03:00", "created_by": null, "deleted_at": null, "started_on": "2021-09-05", "updated_at": "2026-12-06T18:01:10.95581+03:00", "updated_by": null, "workshop_id": "WS-2", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2021-09-05", "inventory_number": "EQ-010", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957496+03
23	\N	equipment	EQ-011	INSERT	\N	{"id": "EQ-011", "name": "Трансформатор силовой", "model": "ТМ-400/10", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955822+03:00", "created_by": null, "deleted_at": null, "started_on": "2016-01-15", "updated_at": "2026-12-06T18:01:10.955824+03:00", "updated_by": null, "workshop_id": "WS-3", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2016-01-15", "inventory_number": "EQ-011", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957531+03
24	\N	equipment	EQ-012	INSERT	\N	{"id": "EQ-012", "name": "Частотный преобразователь", "model": "АИР-132М4", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955834+03:00", "created_by": null, "deleted_at": null, "started_on": "2019-08-20", "updated_at": "2026-12-06T18:01:10.955836+03:00", "updated_by": null, "workshop_id": "WS-3", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2019-08-20", "inventory_number": "EQ-012", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957564+03
25	\N	equipment	EQ-013	INSERT	\N	{"id": "EQ-013", "name": "Электродвигатель асинхронный", "model": "4А250М4У3", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955845+03:00", "created_by": null, "deleted_at": null, "started_on": "2020-03-10", "updated_at": "2026-12-06T18:01:10.955847+03:00", "updated_by": null, "workshop_id": "WS-3", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2020-03-10", "inventory_number": "EQ-013", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957597+03
26	\N	equipment	EQ-014	INSERT	\N	{"id": "EQ-014", "name": "Высоковольтный вводной шкаф", "model": "ЯКНО-10", "status": "in_repair", "location": null, "created_at": "2026-12-06T18:01:10.955855+03:00", "created_by": null, "deleted_at": null, "started_on": "2018-11-05", "updated_at": "2026-12-06T18:01:10.955856+03:00", "updated_by": null, "workshop_id": "WS-3", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2018-11-05", "inventory_number": "EQ-014", "decommissioned_on": null}	\N	2026-12-06 18:01:10.95763+03
27	\N	equipment	EQ-015	INSERT	\N	{"id": "EQ-015", "name": "Система управления конвейером", "model": "SCADA-2000", "status": "active", "location": null, "created_at": "2026-12-06T18:01:10.955864+03:00", "created_by": null, "deleted_at": null, "started_on": "2021-12-12", "updated_at": "2026-12-06T18:01:10.955865+03:00", "updated_by": null, "workshop_id": "WS-3", "manufacturer": null, "passport_url": null, "serial_number": null, "warranty_until": null, "commissioned_on": "2021-12-12", "inventory_number": "EQ-015", "decommissioned_on": null}	\N	2026-12-06 18:01:10.957664+03
28	\N	materials	M-001	INSERT	\N	{"id": "M-001", "code": "М-001", "name": "Масло индустриальное И-20", "unit": "л", "price": 150.00, "active": true, "location": "Склад №3", "quantity": 200.000, "supplier": null, "min_quantity": 50.000}	\N	2026-12-06 18:01:10.958429+03
29	\N	materials	M-002	INSERT	\N	{"id": "M-002", "code": "М-002", "name": "Смазка Литол-24", "unit": "кг", "price": 350.00, "active": true, "location": "Склад №3", "quantity": 80.000, "supplier": null, "min_quantity": 20.000}	\N	2026-12-06 18:01:10.958487+03
30	\N	materials	M-003	INSERT	\N	{"id": "M-003", "code": "М-003", "name": "Фильтр масляный (16К20)", "unit": "шт", "price": 500.00, "active": true, "location": "Склад №1", "quantity": 15.000, "supplier": null, "min_quantity": 5.000}	\N	2026-12-06 18:01:10.958525+03
31	\N	materials	M-004	INSERT	\N	{"id": "M-004", "code": "М-004", "name": "Ремень приводной (6Р13Ф3)", "unit": "шт", "price": 1200.00, "active": true, "location": "Склад №1", "quantity": 10.000, "supplier": null, "min_quantity": 3.000}	\N	2026-12-06 18:01:10.958561+03
32	\N	materials	M-005	INSERT	\N	{"id": "M-005", "code": "М-005", "name": "Подшипник 6-205", "unit": "шт", "price": 850.00, "active": true, "location": "Склад №2", "quantity": 50.000, "supplier": null, "min_quantity": 15.000}	\N	2026-12-06 18:01:10.958595+03
33	\N	materials	M-006	INSERT	\N	{"id": "M-006", "code": "М-006", "name": "Электрод сварочный МР-3", "unit": "кг", "price": 200.00, "active": true, "location": "Склад №4", "quantity": 300.000, "supplier": null, "min_quantity": 100.000}	\N	2026-12-06 18:01:10.958631+03
34	\N	materials	M-007	INSERT	\N	{"id": "M-007", "code": "М-007", "name": "Провод ПВС 3х2,5", "unit": "м", "price": 100.00, "active": true, "location": "Склад №2", "quantity": 500.000, "supplier": null, "min_quantity": 100.000}	\N	2026-12-06 18:01:10.958654+03
35	\N	materials	M-008	INSERT	\N	{"id": "M-008", "code": "М-008", "name": "Термопара ТХК", "unit": "шт", "price": 1500.00, "active": true, "location": "Склад №2", "quantity": 20.000, "supplier": null, "min_quantity": 5.000}	\N	2026-12-06 18:01:10.958674+03
36	\N	materials	M-009	INSERT	\N	{"id": "M-009", "code": "М-009", "name": "Масло трансформаторное", "unit": "л", "price": 180.00, "active": true, "location": "Склад №3", "quantity": 150.000, "supplier": null, "min_quantity": 50.000}	\N	2026-12-06 18:01:10.958698+03
37	\N	materials	M-010	INSERT	\N	{"id": "M-010", "code": "М-010", "name": "Изолента ПВХ", "unit": "рул", "price": 80.00, "active": true, "location": "Склад №2", "quantity": 30.000, "supplier": null, "min_quantity": 10.000}	\N	2026-12-06 18:01:10.958718+03
39	\N	schedules	SCH-002	INSERT	\N	{"id": "SCH-002", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.959326+03:00", "equipment_id": "EQ-002", "planned_date": "2027-01-25", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.960166+03
40	\N	schedules	SCH-003	INSERT	\N	{"id": "SCH-003", "note": null, "status": "planned", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:10.959338+03:00", "equipment_id": "EQ-006", "planned_date": "2027-02-05", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.960318+03
41	\N	schedules	SCH-004	INSERT	\N	{"id": "SCH-004", "note": null, "status": "planned", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:10.959344+03:00", "equipment_id": "EQ-008", "planned_date": "2027-02-15", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.960448+03
42	\N	schedules	SCH-005	INSERT	\N	{"id": "SCH-005", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.95935+03:00", "equipment_id": "EQ-001", "planned_date": "2027-03-10", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.960576+03
43	\N	schedules	SCH-006	INSERT	\N	{"id": "SCH-006", "note": null, "status": "planned", "brigade_id": "BR-3", "created_at": "2026-12-06T18:01:10.959357+03:00", "equipment_id": "EQ-011", "planned_date": "2027-03-20", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.960714+03
44	\N	schedules	SCH-007	INSERT	\N	{"id": "SCH-007", "note": null, "status": "planned", "brigade_id": "BR-3", "created_at": "2026-12-06T18:01:10.959366+03:00", "equipment_id": "EQ-013", "planned_date": "2027-03-25", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.960764+03
45	\N	schedules	SCH-008	INSERT	\N	{"id": "SCH-008", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.959373+03:00", "equipment_id": "EQ-003", "planned_date": "2027-04-05", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.96081+03
46	\N	schedules	SCH-009	INSERT	\N	{"id": "SCH-009", "note": null, "status": "planned", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:10.959383+03:00", "equipment_id": "EQ-010", "planned_date": "2027-04-15", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.960852+03
47	\N	schedules	SCH-010	INSERT	\N	{"id": "SCH-010", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.959389+03:00", "equipment_id": "EQ-001", "planned_date": "2027-05-10", "cancel_reason": null, "maintenance_type_id": "TO-3"}	\N	2026-12-06 18:01:10.960894+03
48	\N	schedules	SCH-011	INSERT	\N	{"id": "SCH-011", "note": null, "status": "planned", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:10.959395+03:00", "equipment_id": "EQ-008", "planned_date": "2027-05-20", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.960935+03
49	\N	schedules	SCH-012	INSERT	\N	{"id": "SCH-012", "note": null, "status": "planned", "brigade_id": "BR-3", "created_at": "2026-12-06T18:01:10.959401+03:00", "equipment_id": "EQ-011", "planned_date": "2027-06-05", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.960977+03
50	\N	schedules	SCH-013	INSERT	\N	{"id": "SCH-013", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.959407+03:00", "equipment_id": "EQ-002", "planned_date": "2027-07-10", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.961018+03
51	\N	schedules	SCH-014	INSERT	\N	{"id": "SCH-014", "note": null, "status": "planned", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:10.959413+03:00", "equipment_id": "EQ-006", "planned_date": "2027-08-15", "cancel_reason": null, "maintenance_type_id": "TO-2"}	\N	2026-12-06 18:01:10.961059+03
52	\N	schedules	SCH-015	INSERT	\N	{"id": "SCH-015", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.959419+03:00", "equipment_id": "EQ-001", "planned_date": "2027-09-10", "cancel_reason": null, "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:10.9611+03
53	\N	schedules	SCH-016	INSERT	\N	{"id": "SCH-016", "note": null, "status": "planned", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:10.959425+03:00", "equipment_id": "EQ-008", "planned_date": "2027-10-05", "cancel_reason": null, "maintenance_type_id": "TO-3"}	\N	2026-12-06 18:01:10.961143+03
54	\N	schedules	SCH-017	INSERT	\N	{"id": "SCH-017", "note": null, "status": "planned", "brigade_id": "BR-3", "created_at": "2026-12-06T18:01:10.959431+03:00", "equipment_id": "EQ-011", "planned_date": "2027-11-10", "cancel_reason": null, "maintenance_type_id": "TO-3"}	\N	2026-12-06 18:01:10.961184+03
55	\N	schedules	SCH-018	INSERT	\N	{"id": "SCH-018", "note": null, "status": "planned", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:10.959437+03:00", "equipment_id": "EQ-001", "planned_date": "2027-12-15", "cancel_reason": null, "maintenance_type_id": "TO-4"}	\N	2026-12-06 18:01:10.961226+03
56	\N	users	US-1	INSERT	\N	{"id": "US-1", "role": "admin", "email": "admin@toir-prof.ru", "phone": null, "active": true, "position": "Администратор", "full_name": "Администратор системы", "brigade_id": null, "created_at": "2026-12-06T18:01:11.021378+03:00", "workshop_id": null}	\N	2026-12-06 18:01:11.022129+03
57	\N	users	US-2	INSERT	\N	{"id": "US-2", "role": "manager", "email": "egorov@toir-prof.ru", "phone": null, "active": true, "position": "Руководитель ТОиР", "full_name": "Егоров А.А.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.025776+03:00", "workshop_id": null}	\N	2026-12-06 18:01:11.025897+03
58	\N	users	US-3	INSERT	\N	{"id": "US-3", "role": "manager", "email": "gromov@toir-prof.ru", "phone": null, "active": true, "position": "Руководитель ТОиР", "full_name": "Громов В.В.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.026254+03:00", "workshop_id": null}	\N	2026-12-06 18:01:11.026356+03
59	\N	users	US-4	INSERT	\N	{"id": "US-4", "role": "engineer", "email": "belov@toir-prof.ru", "phone": null, "active": true, "position": "Инженер по ТОиР", "full_name": "Белов И.А.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.02685+03:00", "workshop_id": null}	\N	2026-12-06 18:01:11.026968+03
60	\N	users	US-5	INSERT	\N	{"id": "US-5", "role": "engineer", "email": "zaytsev@toir-prof.ru", "phone": null, "active": true, "position": "Инженер по ТОиР", "full_name": "Зайцев П.Н.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.027412+03:00", "workshop_id": null}	\N	2026-12-06 18:01:11.027548+03
61	\N	users	US-6	INSERT	\N	{"id": "US-6", "role": "master", "email": "ivanov@toir-prof.ru", "phone": null, "active": true, "position": "Мастер цеха", "full_name": "Иванов И.И.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.028064+03:00", "workshop_id": "WS-1"}	\N	2026-12-06 18:01:11.02823+03
62	\N	users	US-7	INSERT	\N	{"id": "US-7", "role": "master", "email": "petrov@toir-prof.ru", "phone": null, "active": true, "position": "Мастер цеха", "full_name": "Петров П.П.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.028595+03:00", "workshop_id": "WS-2"}	\N	2026-12-06 18:01:11.028698+03
63	\N	users	US-8	INSERT	\N	{"id": "US-8", "role": "master", "email": "sidorov@toir-prof.ru", "phone": null, "active": true, "position": "Мастер цеха", "full_name": "Сидоров С.С.", "brigade_id": null, "created_at": "2026-12-06T18:01:11.028995+03:00", "workshop_id": "WS-3"}	\N	2026-12-06 18:01:11.029091+03
64	\N	users	US-9	INSERT	\N	{"id": "US-9", "role": "brigade_member", "email": "kuznetsov@toir-prof.ru", "phone": null, "active": true, "position": "Ремонтник", "full_name": "Кузнецов А.Н.", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:11.029459+03:00", "workshop_id": "WS-1"}	\N	2026-12-06 18:01:11.029668+03
65	\N	users	US-10	INSERT	\N	{"id": "US-10", "role": "brigade_member", "email": "volkov@toir-prof.ru", "phone": null, "active": true, "position": "Ремонтник", "full_name": "Волков В.Н.", "brigade_id": "BR-1", "created_at": "2026-12-06T18:01:11.030108+03:00", "workshop_id": "WS-1"}	\N	2026-12-06 18:01:11.030321+03
66	\N	users	US-11	INSERT	\N	{"id": "US-11", "role": "brigade_member", "email": "morozov@toir-prof.ru", "phone": null, "active": true, "position": "Ремонтник", "full_name": "Морозов П.А.", "brigade_id": "BR-2", "created_at": "2026-12-06T18:01:11.030737+03:00", "workshop_id": "WS-2"}	\N	2026-12-06 18:01:11.03092+03
67	\N	users	US-12	INSERT	\N	{"id": "US-12", "role": "brigade_member", "email": "lebedev@toir-prof.ru", "phone": null, "active": true, "position": "Ремонтник", "full_name": "Лебедев Н.В.", "brigade_id": "BR-3", "created_at": "2026-12-06T18:01:11.031306+03:00", "workshop_id": "WS-3"}	\N	2026-12-06 18:01:11.031428+03
68	\N	work_orders	DEMO-CLOSED-1	INSERT	\N	{"id": "DEMO-CLOSED-1", "type": "planned", "cause": null, "number": "Z-2026-000001", "report": "Обслуживание выполнено, оборудование исправно", "status": "closed", "priority": "medium", "actual_end": "2026-12-01T21:01:11.031524+03:00", "brigade_id": "BR-1", "created_at": "2026-11-30T18:01:11.031524+03:00", "created_by": "US-4", "updated_at": "2026-12-06T18:01:11.033038+03:00", "description": "Демонстрационная история выполненного обслуживания", "planned_end": "2026-12-01T22:01:11.031524+03:00", "schedule_id": null, "actual_start": "2026-12-01T18:01:11.031524+03:00", "equipment_id": "EQ-002", "cancel_reason": null, "planned_start": "2026-12-01T18:01:11.031524+03:00", "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:11.034134+03
69	\N	work_orders	DEMO-CLOSED-2	INSERT	\N	{"id": "DEMO-CLOSED-2", "type": "planned", "cause": null, "number": "Z-2026-000002", "report": "Обслуживание выполнено, оборудование исправно", "status": "closed", "priority": "medium", "actual_end": "2026-12-01T21:01:11.031524+03:00", "brigade_id": "BR-2", "created_at": "2026-11-30T18:01:11.031524+03:00", "created_by": "US-4", "updated_at": "2026-12-06T18:01:11.034674+03:00", "description": "Демонстрационная история выполненного обслуживания", "planned_end": "2026-12-01T22:01:11.031524+03:00", "schedule_id": null, "actual_start": "2026-12-01T18:01:11.031524+03:00", "equipment_id": "EQ-006", "cancel_reason": null, "planned_start": "2026-12-01T18:01:11.031524+03:00", "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:11.034988+03
70	\N	work_orders	DEMO-CLOSED-3	INSERT	\N	{"id": "DEMO-CLOSED-3", "type": "planned", "cause": null, "number": "Z-2026-000003", "report": "Обслуживание выполнено, оборудование исправно", "status": "closed", "priority": "medium", "actual_end": "2026-12-01T21:01:11.031524+03:00", "brigade_id": "BR-3", "created_at": "2026-11-30T18:01:11.031524+03:00", "created_by": "US-4", "updated_at": "2026-12-06T18:01:11.035451+03:00", "description": "Демонстрационная история выполненного обслуживания", "planned_end": "2026-12-01T22:01:11.031524+03:00", "schedule_id": null, "actual_start": "2026-12-01T18:01:11.031524+03:00", "equipment_id": "EQ-013", "cancel_reason": null, "planned_start": "2026-12-01T18:01:11.031524+03:00", "maintenance_type_id": "TO-1"}	\N	2026-12-06 18:01:11.035836+03
71	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:01:41.800243+03
72	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:05:13.828023+03
73	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:06:08.735864+03
74	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:10:06.172288+03
75	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:10:19.845791+03
76	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:10:34.362843+03
77	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:12:20.104008+03
78	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:12:56.72203+03
79	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:14:04.628665+03
80	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:15:38.645232+03
81	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:15:59.287461+03
82	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:16:50.561526+03
83	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:20:17.686132+03
84	US-1	users	US-1	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 18:25:22.625522+03
85	US-2	users	US-2	LOGIN	\N	{"event": "login"}	127.0.0.1	2026-12-06 19:09:43.229001+03
\.


--
-- Data for Name: auth_sessions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auth_sessions (id, user_id, refresh_hash, expires_at, revoked_at) FROM stdin;
22f28259-2f79-4725-a0c4-29711670f984	US-1	a99bed780dd5aa1abb35e73a782069adaffcb526224302e409eb4a1c59be3184	2026-12-13 18:01:41.801529+03	\N
9bc88b88-3eb0-4f25-96da-8a742dfbe77e	US-1	f399cc2c76e34a91d9cd1ab713645021ec33d84c99783f68d778398a6a18e0c7	2026-12-13 18:05:13.830171+03	\N
422c2ae7-7731-4e03-92d0-69255f52c6b4	US-1	b4ba0cad8373c482ce9f16e15475b4b7619899cc7a144331958c793c5361385b	2026-12-13 18:06:08.73661+03	\N
ae32d687-58bb-401e-8dc1-cdd29bab0681	US-1	526599a62d0bde9f8b538884b27b3bac19c5225ade123ab815f27837debb4bab	2026-12-13 18:10:06.172725+03	\N
df0536cd-4a45-47d6-a51a-431b24d95795	US-1	2b1baf926fd6a8aaca6551253863d79ee83fd863de2c4629d5ca05d9fbbc95a4	2026-12-13 18:10:19.846315+03	\N
79fea3e0-ff37-4966-8c74-0a3380e06bd6	US-1	c946031203c34f0793a0fac5b0dcd4bbf63a7c4545cae80d6fc9264ea431202f	2026-12-13 18:10:34.363418+03	\N
8062212f-3e87-45ae-81fd-b6c1f10839ec	US-1	9e83d1d7185af443a691982beb1eb2478a297b8a2f784ddee3be24c89a3f8ba5	2026-12-13 18:12:20.104562+03	\N
42e89d16-74a4-4fc1-858c-40cf5b280131	US-1	aa823fab0d71558e7142c5860e70b40b33a6e6f8b7b443488318bb137563552b	2026-12-13 18:12:56.722752+03	\N
bec392b0-30a2-46b5-87a3-8398c6bbd71c	US-1	962a0bd1039f2b18c7324c048369d2be5e6404b412fdbffa090979adfd9e1f29	2026-12-13 18:14:04.629102+03	\N
87601fa4-33e8-495a-80c7-ff261104f7a3	US-1	7eb93bc98d3b81e1ac0d7835b9d98fb6113b313165e2ebb70b7b42138ffc6f81	2026-12-13 18:15:38.645792+03	\N
3604373a-994b-4ca7-832b-76d4b40bf757	US-1	20257ebdfa80164f0e3b697f9a24be5512c017958e9ab206c30f555790b59f51	2026-12-13 18:15:59.288004+03	\N
3866f34d-cbb8-4527-9f78-64f8fe17891c	US-1	d33bc89a13fbaccf890518d60592556d61879f82cde582fc8dca5f96f53a7c1a	2026-12-13 18:16:50.562035+03	\N
3a61d3d9-d8f7-474d-b46d-58223d753975	US-1	63656060a83a41602e9bf0915d516efab52e468e2fb15303fb8b4a2bb0d8be35	2026-12-13 18:20:17.68676+03	\N
85c9e3b9-1747-4999-bdac-c92102045236	US-1	6f3064da5835973b395ab1f6e5f316da17841fabe3188c26ef46ea139bf059fc	2026-12-13 18:25:22.626223+03	\N
2811088f-d90c-4305-abe6-4b8c70eebd04	US-2	c2713d0c9b6fda41fbe0ae259aee2c7852c532c7a7515d234aa866944728b4a2	2026-12-13 19:09:43.229714+03	\N
\.


--
-- Data for Name: brigades; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.brigades (id, code, name, specialization, workshop_id, active) FROM stdin;
BR-1	Бригада №1	Механики-ремонтники	Механики	WS-1	t
BR-2	Бригада №2	Электрики-сварщики	Сварщики	WS-2	t
BR-3	Бригада №3	Электромонтёры-схемщики	Электрики	WS-3	t
\.


--
-- Data for Name: equipment; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.equipment (id, inventory_number, name, model, serial_number, workshop_id, status, commissioned_on, started_on, decommissioned_on, manufacturer, warranty_until, passport_url, location, created_by, updated_by, created_at, updated_at, deleted_at) FROM stdin;
EQ-001	EQ-001	Токарно-винторезный станок	16К20	\N	WS-1	active	2018-03-15	2018-03-15	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955014+03	2026-12-06 18:01:10.955237+03	\N
EQ-002	EQ-002	Вертикально-фрезерный станок	6Р13Ф3	\N	WS-1	active	2019-07-20	2019-07-20	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955698+03	2026-12-06 18:01:10.955705+03	\N
EQ-003	EQ-003	Горизонтально-расточной станок	2М614	\N	WS-1	active	2017-11-10	2017-11-10	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955726+03	2026-12-06 18:01:10.955729+03	\N
EQ-004	EQ-004	Круглошлифовальный станок	3У131М	\N	WS-1	active	2020-04-05	2020-04-05	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955738+03	2026-12-06 18:01:10.955741+03	\N
EQ-005	EQ-005	Координатно-расточной станок	2Е450	\N	WS-1	in_repair	2016-09-12	2016-09-12	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955749+03	2026-12-06 18:01:10.955751+03	\N
EQ-006	EQ-006	Сварочный автомат	АДФ-1000	\N	WS-2	active	2019-02-02	2019-02-02	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955758+03	2026-12-06 18:01:10.95576+03	\N
EQ-007	EQ-007	Полуавтомат сварочный	ПДГ-500	\N	WS-2	active	2020-05-15	2020-05-15	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955767+03	2026-12-06 18:01:10.955769+03	\N
EQ-008	EQ-008	Печь муфельная	СНОЛ-1,6.2,5.2,5/9	\N	WS-2	active	2018-08-10	2018-08-10	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955777+03	2026-12-06 18:01:10.955779+03	\N
EQ-009	EQ-009	Установка ТВЧ-закалки	УЗТ-100	\N	WS-2	idle	2017-11-20	2017-11-20	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955792+03	2026-12-06 18:01:10.955795+03	\N
EQ-010	EQ-010	Сварочный выпрямитель	ВДУ-506	\N	WS-2	active	2021-09-05	2021-09-05	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955807+03	2026-12-06 18:01:10.95581+03	\N
EQ-011	EQ-011	Трансформатор силовой	ТМ-400/10	\N	WS-3	active	2016-01-15	2016-01-15	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955822+03	2026-12-06 18:01:10.955824+03	\N
EQ-012	EQ-012	Частотный преобразователь	АИР-132М4	\N	WS-3	active	2019-08-20	2019-08-20	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955834+03	2026-12-06 18:01:10.955836+03	\N
EQ-013	EQ-013	Электродвигатель асинхронный	4А250М4У3	\N	WS-3	active	2020-03-10	2020-03-10	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955845+03	2026-12-06 18:01:10.955847+03	\N
EQ-014	EQ-014	Высоковольтный вводной шкаф	ЯКНО-10	\N	WS-3	in_repair	2018-11-05	2018-11-05	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955855+03	2026-12-06 18:01:10.955856+03	\N
EQ-015	EQ-015	Система управления конвейером	SCADA-2000	\N	WS-3	active	2021-12-12	2021-12-12	\N	\N	\N	\N	\N	\N	\N	2026-12-06 18:01:10.955864+03	2026-12-06 18:01:10.955865+03	\N
\.


--
-- Data for Name: export_files; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.export_files (id, owner_id, token_hash, content, filename, media_type, expires_at) FROM stdin;
\.


--
-- Data for Name: idempotency_keys; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.idempotency_keys (user_id, key, request_hash, status, response, created_at) FROM stdin;
\.


--
-- Data for Name: integration_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.integration_log (id, actor_id, system, result, created_at) FROM stdin;
\.


--
-- Data for Name: maintenance_norms; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.maintenance_norms (equipment_id, maintenance_type_id, duration_hours) FROM stdin;
EQ-001	TO-1	4.00
EQ-002	TO-1	4.00
EQ-006	TO-1	3.00
EQ-008	TO-1	2.00
EQ-011	TO-1	3.00
EQ-013	TO-1	2.00
EQ-001	TO-2	8.00
EQ-002	TO-2	8.00
EQ-006	TO-2	6.00
EQ-008	TO-2	5.00
EQ-011	TO-2	6.00
EQ-013	TO-2	4.00
EQ-001	TO-3	16.00
EQ-002	TO-3	16.00
EQ-006	TO-3	12.00
EQ-008	TO-3	10.00
EQ-011	TO-3	12.00
EQ-013	TO-3	8.00
EQ-001	TO-4	32.00
EQ-002	TO-4	32.00
EQ-006	TO-4	24.00
EQ-008	TO-4	20.00
EQ-011	TO-4	24.00
EQ-013	TO-4	16.00
EQ-001	TP	12.00
EQ-002	TP	12.00
EQ-006	TP	12.00
EQ-008	TP	8.00
EQ-011	TP	12.00
EQ-013	TP	8.00
EQ-001	KR	120.00
EQ-002	KR	120.00
EQ-006	KR	80.00
EQ-008	KR	60.00
EQ-011	KR	72.00
EQ-013	KR	48.00
\.


--
-- Data for Name: maintenance_types; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.maintenance_types (id, code, name, description, period_days, duration_hours, requires_stop, active) FROM stdin;
TO-1	TO-1	Ежемесячное ТО	Осмотр, крепления, смазка, температура и вибрация, фильтры и масло	30	4.00	t	t
TO-2	TO-2	Квартальное ТО	Углублённая диагностика, зазоры, электрооборудование	90	8.00	t	t
TO-3	TO-3	Полугодовое ТО	Частичная разборка, дефектовка, калибровка	180	16.00	t	t
TO-4	TO-4	Годовое ТО	Полная разборка, замена изношенных деталей, испытания	365	32.00	t	t
TP	TP	Текущий ремонт	Восстановление после отказа	\N	12.00	t	t
KR	KR	Капитальный ремонт	Восстановление ресурса и модернизация	\N	120.00	t	t
\.


--
-- Data for Name: material_usages; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.material_usages (id, work_order_id, material_id, quantity, unit_price, comment, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: materials; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.materials (id, code, name, unit, quantity, min_quantity, price, location, supplier, active) FROM stdin;
M-001	М-001	Масло индустриальное И-20	л	200.000	50.000	150.00	Склад №3	\N	t
M-002	М-002	Смазка Литол-24	кг	80.000	20.000	350.00	Склад №3	\N	t
M-003	М-003	Фильтр масляный (16К20)	шт	15.000	5.000	500.00	Склад №1	\N	t
M-004	М-004	Ремень приводной (6Р13Ф3)	шт	10.000	3.000	1200.00	Склад №1	\N	t
M-005	М-005	Подшипник 6-205	шт	50.000	15.000	850.00	Склад №2	\N	t
M-006	М-006	Электрод сварочный МР-3	кг	300.000	100.000	200.00	Склад №4	\N	t
M-007	М-007	Провод ПВС 3х2,5	м	500.000	100.000	100.00	Склад №2	\N	t
M-008	М-008	Термопара ТХК	шт	20.000	5.000	1500.00	Склад №2	\N	t
M-009	М-009	Масло трансформаторное	л	150.000	50.000	180.00	Склад №3	\N	t
M-010	М-010	Изолента ПВХ	рул	30.000	10.000	80.00	Склад №2	\N	t
\.


--
-- Data for Name: notifications; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.notifications (id, user_id, message, entity_id, kind, title, severity, dedupe_key, read_at, created_at) FROM stdin;
\.


--
-- Data for Name: rate_buckets; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.rate_buckets (key, bucket, hits) FROM stdin;
ip:127.0.0.1	29942947	2
ip:127.0.0.1	29942948	1
ip:127.0.0.1	29942942	2
ip:127.0.0.1	29942943	2
ip:127.0.0.1	29942944	2
ip:127.0.0.1	29942945	2
ip:127.0.0.1	29942946	2
\.


--
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.roles (code, name) FROM stdin;
admin	Администратор
manager	Руководитель
engineer	Инженер по ТОиР
master	Мастер цеха
brigade_member	Член бригады
\.


--
-- Data for Name: schedules; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schedules (id, equipment_id, maintenance_type_id, planned_date, brigade_id, status, cancel_reason, note, created_at) FROM stdin;
SCH-001	EQ-001	TO-2	2027-01-20	BR-1	planned	\N	\N	2026-12-06 18:01:10.958862+03
SCH-002	EQ-002	TO-1	2027-01-25	BR-1	planned	\N	\N	2026-12-06 18:01:10.959326+03
SCH-003	EQ-006	TO-1	2027-02-05	BR-2	planned	\N	\N	2026-12-06 18:01:10.959338+03
SCH-004	EQ-008	TO-2	2027-02-15	BR-2	planned	\N	\N	2026-12-06 18:01:10.959344+03
SCH-005	EQ-001	TO-1	2027-03-10	BR-1	planned	\N	\N	2026-12-06 18:01:10.95935+03
SCH-006	EQ-011	TO-1	2027-03-20	BR-3	planned	\N	\N	2026-12-06 18:01:10.959357+03
SCH-007	EQ-013	TO-2	2027-03-25	BR-3	planned	\N	\N	2026-12-06 18:01:10.959366+03
SCH-008	EQ-003	TO-2	2027-04-05	BR-1	planned	\N	\N	2026-12-06 18:01:10.959373+03
SCH-009	EQ-010	TO-1	2027-04-15	BR-2	planned	\N	\N	2026-12-06 18:01:10.959383+03
SCH-010	EQ-001	TO-3	2027-05-10	BR-1	planned	\N	\N	2026-12-06 18:01:10.959389+03
SCH-011	EQ-008	TO-1	2027-05-20	BR-2	planned	\N	\N	2026-12-06 18:01:10.959395+03
SCH-012	EQ-011	TO-2	2027-06-05	BR-3	planned	\N	\N	2026-12-06 18:01:10.959401+03
SCH-013	EQ-002	TO-2	2027-07-10	BR-1	planned	\N	\N	2026-12-06 18:01:10.959407+03
SCH-014	EQ-006	TO-2	2027-08-15	BR-2	planned	\N	\N	2026-12-06 18:01:10.959413+03
SCH-015	EQ-001	TO-1	2027-09-10	BR-1	planned	\N	\N	2026-12-06 18:01:10.959419+03
SCH-016	EQ-008	TO-3	2027-10-05	BR-2	planned	\N	\N	2026-12-06 18:01:10.959425+03
SCH-017	EQ-011	TO-3	2027-11-10	BR-3	planned	\N	\N	2026-12-06 18:01:10.959431+03
SCH-018	EQ-001	TO-4	2027-12-15	BR-1	planned	\N	\N	2026-12-06 18:01:10.959437+03
\.


--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_migrations (version, checksum, applied_at) FROM stdin;
001	836eab3e29bff4faf44a011b4e9b5380f63683c262b7ff388e46b9575ff2f2d8	2026-12-06 18:01:10.214487+03
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, email, phone, full_name, "position", password_hash, role, workshop_id, brigade_id, active, created_at) FROM stdin;
US-1	admin@toir-prof.ru	\N	Администратор системы	Администратор	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	admin	\N	\N	t	2026-12-06 18:01:11.021378+03
US-2	egorov@toir-prof.ru	\N	Егоров А.А.	Руководитель ТОиР	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	manager	\N	\N	t	2026-12-06 18:01:11.025776+03
US-3	gromov@toir-prof.ru	\N	Громов В.В.	Руководитель ТОиР	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	manager	\N	\N	t	2026-12-06 18:01:11.026254+03
US-4	belov@toir-prof.ru	\N	Белов И.А.	Инженер по ТОиР	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	engineer	\N	\N	t	2026-12-06 18:01:11.02685+03
US-5	zaytsev@toir-prof.ru	\N	Зайцев П.Н.	Инженер по ТОиР	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	engineer	\N	\N	t	2026-12-06 18:01:11.027412+03
US-6	ivanov@toir-prof.ru	\N	Иванов И.И.	Мастер цеха	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	master	WS-1	\N	t	2026-12-06 18:01:11.028064+03
US-7	petrov@toir-prof.ru	\N	Петров П.П.	Мастер цеха	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	master	WS-2	\N	t	2026-12-06 18:01:11.028595+03
US-8	sidorov@toir-prof.ru	\N	Сидоров С.С.	Мастер цеха	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	master	WS-3	\N	t	2026-12-06 18:01:11.028995+03
US-9	kuznetsov@toir-prof.ru	\N	Кузнецов А.Н.	Ремонтник	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	brigade_member	WS-1	BR-1	t	2026-12-06 18:01:11.029459+03
US-10	volkov@toir-prof.ru	\N	Волков В.Н.	Ремонтник	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	brigade_member	WS-1	BR-1	t	2026-12-06 18:01:11.030108+03
US-11	morozov@toir-prof.ru	\N	Морозов П.А.	Ремонтник	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	brigade_member	WS-2	BR-2	t	2026-12-06 18:01:11.030737+03
US-12	lebedev@toir-prof.ru	\N	Лебедев Н.В.	Ремонтник	$argon2id$v=19$m=65536,t=3,p=4$r/WiapKMWIZXBWNs/UHLtg$EngKU32km7qCRlFllg3C9Q26AgsipDkwsDjfv3cYUyo	brigade_member	WS-3	BR-3	t	2026-12-06 18:01:11.031306+03
\.


--
-- Data for Name: work_orders; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.work_orders (id, number, equipment_id, maintenance_type_id, schedule_id, created_by, brigade_id, type, priority, description, cause, status, planned_start, planned_end, actual_start, actual_end, report, cancel_reason, created_at, updated_at) FROM stdin;
DEMO-CLOSED-1	Z-2026-000001	EQ-002	TO-1	\N	US-4	BR-1	planned	medium	Демонстрационная история выполненного обслуживания	\N	closed	2026-12-01 18:01:11.031524+03	2026-12-01 22:01:11.031524+03	2026-12-01 18:01:11.031524+03	2026-12-01 21:01:11.031524+03	Обслуживание выполнено, оборудование исправно	\N	2026-11-30 18:01:11.031524+03	2026-12-06 18:01:11.033038+03
DEMO-CLOSED-2	Z-2026-000002	EQ-006	TO-1	\N	US-4	BR-2	planned	medium	Демонстрационная история выполненного обслуживания	\N	closed	2026-12-01 18:01:11.031524+03	2026-12-01 22:01:11.031524+03	2026-12-01 18:01:11.031524+03	2026-12-01 21:01:11.031524+03	Обслуживание выполнено, оборудование исправно	\N	2026-11-30 18:01:11.031524+03	2026-12-06 18:01:11.034674+03
DEMO-CLOSED-3	Z-2026-000003	EQ-013	TO-1	\N	US-4	BR-3	planned	medium	Демонстрационная история выполненного обслуживания	\N	closed	2026-12-01 18:01:11.031524+03	2026-12-01 22:01:11.031524+03	2026-12-01 18:01:11.031524+03	2026-12-01 21:01:11.031524+03	Обслуживание выполнено, оборудование исправно	\N	2026-11-30 18:01:11.031524+03	2026-12-06 18:01:11.035451+03
\.


--
-- Data for Name: workshops; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.workshops (id, code, name) FROM stdin;
WS-1	Цех №1	Механосборочный цех
WS-2	Цех №2	Сварочно-термический цех
WS-3	Цех №3	Электротехнический цех
\.


--
-- Name: audit_log_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.audit_log_id_seq', 85, true);


--
-- Name: order_number_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.order_number_seq', 3, true);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_refresh_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_refresh_hash_key UNIQUE (refresh_hash);


--
-- Name: work_orders brigade_no_overlap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT brigade_no_overlap EXCLUDE USING gist (brigade_id WITH =, tstzrange(planned_start, planned_end, '[)'::text) WITH &&) WHERE (((brigade_id IS NOT NULL) AND (status = ANY (ARRAY['assigned'::text, 'in_progress'::text, 'awaiting_parts'::text]))));


--
-- Name: brigades brigades_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brigades
    ADD CONSTRAINT brigades_code_key UNIQUE (code);


--
-- Name: brigades brigades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brigades
    ADD CONSTRAINT brigades_pkey PRIMARY KEY (id);


--
-- Name: equipment equipment_inventory_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_inventory_number_key UNIQUE (inventory_number);


--
-- Name: equipment equipment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_pkey PRIMARY KEY (id);


--
-- Name: export_files export_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_files
    ADD CONSTRAINT export_files_pkey PRIMARY KEY (id);


--
-- Name: export_files export_files_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_files
    ADD CONSTRAINT export_files_token_hash_key UNIQUE (token_hash);


--
-- Name: idempotency_keys idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_pkey PRIMARY KEY (user_id, key);


--
-- Name: integration_log integration_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.integration_log
    ADD CONSTRAINT integration_log_pkey PRIMARY KEY (id);


--
-- Name: maintenance_norms maintenance_norms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maintenance_norms
    ADD CONSTRAINT maintenance_norms_pkey PRIMARY KEY (equipment_id, maintenance_type_id);


--
-- Name: maintenance_types maintenance_types_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maintenance_types
    ADD CONSTRAINT maintenance_types_code_key UNIQUE (code);


--
-- Name: maintenance_types maintenance_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maintenance_types
    ADD CONSTRAINT maintenance_types_pkey PRIMARY KEY (id);


--
-- Name: material_usages material_usages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_usages
    ADD CONSTRAINT material_usages_pkey PRIMARY KEY (id);


--
-- Name: material_usages material_usages_work_order_id_material_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_usages
    ADD CONSTRAINT material_usages_work_order_id_material_id_key UNIQUE (work_order_id, material_id);


--
-- Name: materials materials_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materials
    ADD CONSTRAINT materials_code_key UNIQUE (code);


--
-- Name: materials materials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.materials
    ADD CONSTRAINT materials_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_user_id_dedupe_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_dedupe_key_key UNIQUE (user_id, dedupe_key);


--
-- Name: rate_buckets rate_buckets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rate_buckets
    ADD CONSTRAINT rate_buckets_pkey PRIMARY KEY (key, bucket);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (code);


--
-- Name: schedules schedules_equipment_id_maintenance_type_id_planned_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_equipment_id_maintenance_type_id_planned_date_key UNIQUE (equipment_id, maintenance_type_id, planned_date);


--
-- Name: schedules schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_phone_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_phone_key UNIQUE (phone);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: work_orders work_orders_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_number_key UNIQUE (number);


--
-- Name: work_orders work_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_pkey PRIMARY KEY (id);


--
-- Name: work_orders work_orders_schedule_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_schedule_id_key UNIQUE (schedule_id);


--
-- Name: workshops workshops_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workshops
    ADD CONSTRAINT workshops_code_key UNIQUE (code);


--
-- Name: workshops workshops_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workshops
    ADD CONSTRAINT workshops_pkey PRIMARY KEY (id);


--
-- Name: audit_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_entity_idx ON public.audit_log USING btree (entity, entity_id, created_at);


--
-- Name: equipment_workshop_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX equipment_workshop_idx ON public.equipment USING btree (workshop_id, status);


--
-- Name: notifications_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, read_at);


--
-- Name: orders_brigade_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_brigade_idx ON public.work_orders USING btree (brigade_id, status);


--
-- Name: orders_equipment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_equipment_idx ON public.work_orders USING btree (equipment_id, status);


--
-- Name: schedules_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX schedules_date_idx ON public.schedules USING btree (planned_date, status);


--
-- Name: usage_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX usage_order_idx ON public.material_usages USING btree (work_order_id);


--
-- Name: brigades audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.brigades FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: equipment audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.equipment FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: maintenance_types audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.maintenance_types FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: material_usages audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.material_usages FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: materials audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.materials FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: schedules audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.schedules FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: users audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: work_orders audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: workshops audit_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_change AFTER INSERT OR DELETE OR UPDATE ON public.workshops FOR EACH ROW EXECUTE FUNCTION public.audit_change();


--
-- Name: equipment equipment_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER equipment_guard BEFORE INSERT OR UPDATE ON public.equipment FOR EACH ROW EXECUTE FUNCTION public.equipment_guard();


--
-- Name: work_orders order_date_and_state_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER order_date_and_state_guard BEFORE INSERT OR UPDATE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.order_guard();


--
-- Name: work_orders order_delete_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER order_delete_guard BEFORE DELETE ON public.work_orders FOR EACH ROW EXECUTE FUNCTION public.protect_delete();


--
-- Name: material_usages usage_stock_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER usage_stock_guard BEFORE INSERT OR DELETE OR UPDATE ON public.material_usages FOR EACH ROW EXECUTE FUNCTION public.usage_stock_guard();


--
-- Name: auth_sessions auth_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: brigades brigades_workshop_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brigades
    ADD CONSTRAINT brigades_workshop_id_fkey FOREIGN KEY (workshop_id) REFERENCES public.workshops(id) ON DELETE RESTRICT;


--
-- Name: equipment equipment_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: equipment equipment_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: equipment equipment_workshop_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_workshop_id_fkey FOREIGN KEY (workshop_id) REFERENCES public.workshops(id) ON DELETE RESTRICT;


--
-- Name: export_files export_files_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_files
    ADD CONSTRAINT export_files_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: idempotency_keys idempotency_keys_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: integration_log integration_log_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.integration_log
    ADD CONSTRAINT integration_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: maintenance_norms maintenance_norms_equipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maintenance_norms
    ADD CONSTRAINT maintenance_norms_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES public.equipment(id) ON DELETE RESTRICT;


--
-- Name: maintenance_norms maintenance_norms_maintenance_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.maintenance_norms
    ADD CONSTRAINT maintenance_norms_maintenance_type_id_fkey FOREIGN KEY (maintenance_type_id) REFERENCES public.maintenance_types(id) ON DELETE RESTRICT;


--
-- Name: material_usages material_usages_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_usages
    ADD CONSTRAINT material_usages_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: material_usages material_usages_material_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_usages
    ADD CONSTRAINT material_usages_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.materials(id) ON DELETE RESTRICT;


--
-- Name: material_usages material_usages_work_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_usages
    ADD CONSTRAINT material_usages_work_order_id_fkey FOREIGN KEY (work_order_id) REFERENCES public.work_orders(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: schedules schedules_brigade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_brigade_id_fkey FOREIGN KEY (brigade_id) REFERENCES public.brigades(id) ON DELETE RESTRICT;


--
-- Name: schedules schedules_equipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES public.equipment(id) ON DELETE RESTRICT;


--
-- Name: schedules schedules_maintenance_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_maintenance_type_id_fkey FOREIGN KEY (maintenance_type_id) REFERENCES public.maintenance_types(id) ON DELETE RESTRICT;


--
-- Name: users users_brigade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_brigade_id_fkey FOREIGN KEY (brigade_id) REFERENCES public.brigades(id) ON DELETE RESTRICT;


--
-- Name: users users_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_fkey FOREIGN KEY (role) REFERENCES public.roles(code);


--
-- Name: users users_workshop_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_workshop_id_fkey FOREIGN KEY (workshop_id) REFERENCES public.workshops(id) ON DELETE RESTRICT;


--
-- Name: work_orders work_orders_brigade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_brigade_id_fkey FOREIGN KEY (brigade_id) REFERENCES public.brigades(id) ON DELETE RESTRICT;


--
-- Name: work_orders work_orders_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: work_orders work_orders_equipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_equipment_id_fkey FOREIGN KEY (equipment_id) REFERENCES public.equipment(id) ON DELETE RESTRICT;


--
-- Name: work_orders work_orders_maintenance_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_maintenance_type_id_fkey FOREIGN KEY (maintenance_type_id) REFERENCES public.maintenance_types(id) ON DELETE RESTRICT;


--
-- Name: work_orders work_orders_schedule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_orders
    ADD CONSTRAINT work_orders_schedule_id_fkey FOREIGN KEY (schedule_id) REFERENCES public.schedules(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict TZTpleMkT7FEqoyxYtlfaBeCJ02LN6uor55fusAFIJchzZ6FY8R2MTNoEyIW6bY


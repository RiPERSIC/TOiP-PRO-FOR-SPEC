--
-- PostgreSQL database dump
--

\restrict UwcQ0Kl2jHkBgaeWzPFYe6RUdgysO5kzbQxk1u3wNM0sClSg2loOdEESec5ooEJ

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

\unrestrict UwcQ0Kl2jHkBgaeWzPFYe6RUdgysO5kzbQxk1u3wNM0sClSg2loOdEESec5ooEJ


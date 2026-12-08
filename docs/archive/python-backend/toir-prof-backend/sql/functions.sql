-- Continuous elapsed hours. Concurrent order intervals are merged, and clipped to the requested period.
CREATE FUNCTION equipment_downtime_hours(p_equipment text,p_start timestamptz,p_end timestamptz)
RETURNS numeric LANGUAGE sql STABLE AS $$
 WITH spans AS (
 SELECT range_agg(tstzrange(greatest(actual_start,p_start),least(coalesce(actual_end,now()),p_end),'[)')) AS r
 FROM work_orders WHERE equipment_id=p_equipment AND actual_start IS NOT NULL
 AND actual_start<p_end AND coalesce(actual_end,now())>p_start AND p_end>p_start
 ), pieces AS (SELECT unnest(r) AS r FROM spans)
 SELECT coalesce(sum(extract(epoch FROM upper(r)-lower(r))/3600),0)::numeric FROM pieces
$$;
CREATE FUNCTION next_maintenance_date(p_equipment text,p_type text) RETURNS date LANGUAGE sql STABLE AS $$
 SELECT coalesce((SELECT max(w.actual_end::date) FROM work_orders w WHERE w.equipment_id=p_equipment
 AND w.maintenance_type_id=p_type AND w.status IN ('completed','closed')),e.commissioned_on)+m.period_days
 FROM equipment e CROSS JOIN maintenance_types m WHERE e.id=p_equipment AND m.id=p_type
$$;

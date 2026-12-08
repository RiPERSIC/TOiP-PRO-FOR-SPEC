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
-- Calendar date for the next maintenance. Days have priority. A period expressed
-- only in running hours is converted with the average daily usage since the
-- equipment was put into service; without a positive running-hours reading the
-- date is unknown (NULL) rather than invented.
CREATE FUNCTION next_maintenance_date(p_equipment text,p_type text) RETURNS date LANGUAGE sql STABLE AS $$
 SELECT CASE
  WHEN m.period_days IS NOT NULL THEN x.base + m.period_days
  WHEN m.period_hours IS NOT NULL AND e.running_hours > 0 THEN
   CURRENT_DATE + LEAST(36500, ceil(
    (m.period_hours-mod(e.running_hours,m.period_hours))
    /(e.running_hours/greatest(1,CURRENT_DATE-e.started_on))
   )::int)
  ELSE NULL
 END
 FROM equipment e CROSS JOIN maintenance_types m
 CROSS JOIN LATERAL (
  SELECT coalesce((SELECT max(w.actual_end::date) FROM work_orders w WHERE w.equipment_id=e.id
   AND w.maintenance_type_id=m.id AND w.status IN ('completed','closed')),e.commissioned_on) base
 ) x
 WHERE e.id=p_equipment AND m.id=p_type
$$;

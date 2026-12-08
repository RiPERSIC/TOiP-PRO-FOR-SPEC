-- Уточнение расчёта следующей даты ТО для видов с периодичностью в моточасах.
-- Периодичность в днях имеет приоритет. Если заданы только моточасы, дата
-- оценивается по средней суточной наработке с момента ввода в эксплуатацию.
-- Без положительной наработки функция возвращает NULL, а не выдуманную дату.
CREATE OR REPLACE FUNCTION next_maintenance_date(p_equipment text,p_type text) RETURNS date LANGUAGE sql STABLE AS $$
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

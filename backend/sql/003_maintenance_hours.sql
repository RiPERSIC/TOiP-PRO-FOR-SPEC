-- Расширение Приложений 5–6: должность, периодичность в моточасах и наработка.
-- Миграция аддитивная, поэтому может применяться к уже существующей базе.
ALTER TABLE users ALTER COLUMN position DROP NOT NULL;
ALTER TABLE users ALTER COLUMN position DROP DEFAULT;

ALTER TABLE maintenance_types ADD COLUMN IF NOT EXISTS period_hours numeric(12,2);
ALTER TABLE equipment ADD COLUMN IF NOT EXISTS running_hours numeric(14,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'maintenance_types_period_hours_check') THEN
        ALTER TABLE maintenance_types ADD CONSTRAINT maintenance_types_period_hours_check CHECK (period_hours > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipment_running_hours_check') THEN
        ALTER TABLE equipment ADD CONSTRAINT equipment_running_hours_check CHECK (running_hours >= 0);
    END IF;
END $$;

-- Явное правило: при наличии period_days дата считается по дням. Если период
-- задан только в моточасах, для календарной даты нет достаточных данных
-- (нужна наработка оборудования), поэтому функция возвращает NULL.
CREATE OR REPLACE FUNCTION next_maintenance_date(p_equipment text, p_type text) RETURNS date LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN m.period_days IS NULL THEN NULL ELSE
  coalesce((SELECT max(w.actual_end::date) FROM work_orders w WHERE w.equipment_id=p_equipment
  AND w.maintenance_type_id=p_type AND w.status IN ('completed','closed')),e.commissioned_on)+m.period_days
 END
 FROM equipment e CROSS JOIN maintenance_types m WHERE e.id=p_equipment AND m.id=p_type
$$;

-- CALL workshop_report(workshop_uuid,start,end,NULL) returns a JSONB report as its OUT parameter.
CREATE PROCEDURE workshop_report(IN p_workshop text,IN p_start timestamptz,IN p_end timestamptz,INOUT result jsonb DEFAULT NULL)
LANGUAGE plpgsql AS $$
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

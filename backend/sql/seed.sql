INSERT INTO roles(code,name) VALUES
 ('admin','Администратор'),('manager','Руководитель'),('engineer','Инженер по ТОиР'),
 ('master','Мастер цеха'),('brigade_member','Член бригады') ON CONFLICT DO NOTHING;
INSERT INTO workshops(id,code,name) VALUES
 ('WS-1','Цех №1','Механосборочный цех'),('WS-2','Цех №2','Сварочно-термический цех'),('WS-3','Цех №3','Электротехнический цех') ON CONFLICT DO NOTHING;
INSERT INTO brigades(id,code,name,specialization,workshop_id) VALUES
 ('BR-1','Бригада №1','Механики-ремонтники','Механики','WS-1'),
 ('BR-2','Бригада №2','Электрики-сварщики','Сварщики','WS-2'),
 ('BR-3','Бригада №3','Электромонтёры-схемщики','Электрики','WS-3') ON CONFLICT DO NOTHING;
INSERT INTO maintenance_types(id,code,name,period_days,period_hours,duration_hours,description) VALUES
 ('TO-1','TO-1','Ежемесячное ТО',30,720,4,'Осмотр, крепления, смазка, температура и вибрация, фильтры и масло'),
 ('TO-2','TO-2','Квартальное ТО',90,2160,8,'Углублённая диагностика, зазоры, электрооборудование'),
 ('TO-3','TO-3','Полугодовое ТО',180,4320,16,'Частичная разборка, дефектовка, калибровка'),
 ('TO-4','TO-4','Годовое ТО',365,8760,32,'Полная разборка, замена изношенных деталей, испытания'),
 ('TP','TP','Текущий ремонт',NULL,NULL,12,'Восстановление после отказа'),
 ('KR','KR','Капитальный ремонт',NULL,NULL,120,'Восстановление ресурса и модернизация') ON CONFLICT DO NOTHING;
-- Идемпотентно дополняем ранее заведённые виды ТО периодичностью в моточасах.
UPDATE maintenance_types SET period_hours=720 WHERE id='TO-1' AND period_hours IS NULL;
UPDATE maintenance_types SET period_hours=2160 WHERE id='TO-2' AND period_hours IS NULL;
UPDATE maintenance_types SET period_hours=4320 WHERE id='TO-3' AND period_hours IS NULL;
UPDATE maintenance_types SET period_hours=8760 WHERE id='TO-4' AND period_hours IS NULL;
INSERT INTO equipment(id,inventory_number,name,model,commissioned_on,started_on,status,workshop_id,running_hours) VALUES
 ('EQ-001','EQ-001','Токарно-винторезный станок','16К20','2018-03-15','2018-03-15','active','WS-1',18420),
 ('EQ-002','EQ-002','Вертикально-фрезерный станок','6Р13Ф3','2019-07-20','2019-07-20','active','WS-1',15260),
 ('EQ-003','EQ-003','Горизонтально-расточной станок','2М614','2017-11-10','2017-11-10','active','WS-1',21840),
 ('EQ-004','EQ-004','Круглошлифовальный станок','3У131М','2020-04-05','2020-04-05','active','WS-1',12780),
 ('EQ-005','EQ-005','Координатно-расточной станок','2Е450','2016-09-12','2016-09-12','in_repair','WS-1',24360),
 ('EQ-006','EQ-006','Сварочный автомат','АДФ-1000','2019-02-02','2019-02-02','active','WS-2',16890),
 ('EQ-007','EQ-007','Полуавтомат сварочный','ПДГ-500','2020-05-15','2020-05-15','active','WS-2',9450),
 ('EQ-008','EQ-008','Печь муфельная','СНОЛ-1,6.2,5.2,5/9','2018-08-10','2018-08-10','active','WS-2',20160),
 ('EQ-009','EQ-009','Установка ТВЧ-закалки','УЗТ-100','2017-11-20','2017-11-20','idle','WS-2',13920),
 ('EQ-010','EQ-010','Сварочный выпрямитель','ВДУ-506','2021-09-05','2021-09-05','active','WS-2',6840),
 ('EQ-011','EQ-011','Трансформатор силовой','ТМ-400/10','2016-01-15','2016-01-15','active','WS-3',52560),
 ('EQ-012','EQ-012','Частотный преобразователь','АИР-132М4','2019-08-20','2019-08-20','active','WS-3',14600),
 ('EQ-013','EQ-013','Электродвигатель асинхронный','4А250М4У3','2020-03-10','2020-03-10','active','WS-3',11280),
 ('EQ-014','EQ-014','Высоковольтный вводной шкаф','ЯКНО-10','2018-11-05','2018-11-05','in_repair','WS-3',35040),
 ('EQ-015','EQ-015','Система управления конвейером','SCADA-2000','2021-12-12','2021-12-12','active','WS-3',8760) ON CONFLICT DO NOTHING;
-- Для ранее заведённого демонстрационного парка наработка инициализируется один раз.
UPDATE equipment e SET running_hours=v.hours FROM (VALUES
 ('EQ-001',18420::numeric),('EQ-002',15260),('EQ-003',21840),('EQ-004',12780),('EQ-005',24360),
 ('EQ-006',16890),('EQ-007',9450),('EQ-008',20160),('EQ-009',13920),('EQ-010',6840),
 ('EQ-011',52560),('EQ-012',14600),('EQ-013',11280),('EQ-014',35040),('EQ-015',8760)
) AS v(id,hours) WHERE e.id=v.id AND e.running_hours=0;
-- Prices are explicitly illustrative: Appendix 6 does not supply prices.
INSERT INTO materials(id,code,name,unit,quantity,min_quantity,price,location) VALUES
 ('M-001','М-001','Масло индустриальное И-20','л',200,50,150,'Склад №3'),
 ('M-002','М-002','Смазка Литол-24','кг',80,20,350,'Склад №3'),
 ('M-003','М-003','Фильтр масляный (16К20)','шт',15,5,500,'Склад №1'),
 ('M-004','М-004','Ремень приводной (6Р13Ф3)','шт',10,3,1200,'Склад №1'),
 ('M-005','М-005','Подшипник 6-205','шт',50,15,850,'Склад №2'),
 ('M-006','М-006','Электрод сварочный МР-3','кг',300,100,200,'Склад №4'),
 ('M-007','М-007','Провод ПВС 3х2,5','м',500,100,100,'Склад №2'),
 ('M-008','М-008','Термопара ТХК','шт',20,5,1500,'Склад №2'),
 ('M-009','М-009','Масло трансформаторное','л',150,50,180,'Склад №3'),
 ('M-010','М-010','Изолента ПВХ','рул',30,10,80,'Склад №2') ON CONFLICT DO NOTHING;
INSERT INTO schedules(id,equipment_id,maintenance_type_id,planned_date,brigade_id) VALUES
 ('SCH-001','EQ-001','TO-2','2027-01-20','BR-1'),('SCH-002','EQ-002','TO-1','2027-01-25','BR-1'),
 ('SCH-003','EQ-006','TO-1','2027-02-05','BR-2'),('SCH-004','EQ-008','TO-2','2027-02-15','BR-2'),
 ('SCH-005','EQ-001','TO-1','2027-03-10','BR-1'),('SCH-006','EQ-011','TO-1','2027-03-20','BR-3'),
 ('SCH-007','EQ-013','TO-2','2027-03-25','BR-3'),('SCH-008','EQ-003','TO-2','2027-04-05','BR-1'),
 ('SCH-009','EQ-010','TO-1','2027-04-15','BR-2'),('SCH-010','EQ-001','TO-3','2027-05-10','BR-1'),
 ('SCH-011','EQ-008','TO-1','2027-05-20','BR-2'),('SCH-012','EQ-011','TO-2','2027-06-05','BR-3'),
 ('SCH-013','EQ-002','TO-2','2027-07-10','BR-1'),('SCH-014','EQ-006','TO-2','2027-08-15','BR-2'),
 ('SCH-015','EQ-001','TO-1','2027-09-10','BR-1'),('SCH-016','EQ-008','TO-3','2027-10-05','BR-2'),
 ('SCH-017','EQ-011','TO-3','2027-11-10','BR-3'),('SCH-018','EQ-001','TO-4','2027-12-15','BR-1') ON CONFLICT DO NOTHING;
INSERT INTO maintenance_norms(equipment_id,maintenance_type_id,duration_hours)
SELECT e.id,t.id,CASE e.id
 WHEN 'EQ-006' THEN CASE t.id WHEN 'TO-1' THEN 3 WHEN 'TO-2' THEN 6 WHEN 'TO-3' THEN 12 WHEN 'TO-4' THEN 24 WHEN 'KR' THEN 80 ELSE 12 END
 WHEN 'EQ-008' THEN CASE t.id WHEN 'TO-1' THEN 2 WHEN 'TO-2' THEN 5 WHEN 'TO-3' THEN 10 WHEN 'TO-4' THEN 20 WHEN 'KR' THEN 60 ELSE 8 END
 WHEN 'EQ-011' THEN CASE t.id WHEN 'TO-1' THEN 3 WHEN 'TO-2' THEN 6 WHEN 'TO-3' THEN 12 WHEN 'TO-4' THEN 24 WHEN 'KR' THEN 72 ELSE 12 END
 WHEN 'EQ-013' THEN CASE t.id WHEN 'TO-1' THEN 2 WHEN 'TO-2' THEN 4 WHEN 'TO-3' THEN 8 WHEN 'TO-4' THEN 16 WHEN 'KR' THEN 48 ELSE 8 END
 ELSE t.duration_hours END
FROM equipment e CROSS JOIN maintenance_types t WHERE e.id IN ('EQ-001','EQ-002','EQ-006','EQ-008','EQ-011','EQ-013') ON CONFLICT DO NOTHING;

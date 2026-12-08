# UML-диаграммы ТОиР-Проф

Каталог содержит три обязательные диаграммы проекта в редактируемых исходниках
PlantUML и отрендеренных файлах. PDF собран из SVG через headless Microsoft
Edge: PlantUML `-tpdf` требует Batik, которого нет в учебной среде.

| Диаграмма | Исходник | SVG | PNG | PDF |
|---|---|---|---|---|
| Use Case | [use-case.puml](use-case.puml) | [use-case.svg](use-case.svg) | [use-case.png](use-case.png) | [use-case.pdf](use-case.pdf) |
| Activity — жизненный цикл заявки | [activity.puml](activity.puml) | [activity.svg](activity.svg) | [activity.png](activity.png) | [activity.pdf](activity.pdf) |
| Class — модель данных | [class.puml](class.puml) | [class.svg](class.svg) | [class.png](class.png) | [class.pdf](class.pdf) |

Все PDF — одна страница формата по размеру диаграммы, без полей и колонтитулов.
Размер и число страниц проверяются скриптом [`export_pdf.py`](export_pdf.py).

## Use Case

Диаграмма фиксирует границу системы «ТОиР-Проф — C# API» и семь крупных
групп операций. Она не заменяет матрицу прав: детализация находится в
[README backend](../../backend/README.md#роли-и-безопасность) и в
[чек-листе требований](../requirements/IMPLEMENTATION-CHECKLIST.md).

### Актёры

| Актёр | Роль в системе | Основные цели | Связанные use cases |
|---|---|---|---|
| Администратор | `admin`, полный доступ | Завести пользователей, цеха и бригады; назначить бригадира; проверить аудит | UC_ADMIN |
| Руководитель | `manager`, все цеха, только чтение и отчёты | Оценить KPI, простои и выполнение графика; выгрузить отчёт | UC_ANALYTICS |
| Инженер | `engineer`, справочники и заявки | Вести оборудование, виды ТО, график и материалы; импортировать CSV/XLSX; создавать заявки | UC_CATALOG, UC_ORDERS, UC_IMPORT |
| Мастер цеха | `master`, только свой цех | Создать и назначить заявку, принять и закрыть работу, посмотреть аналитику цеха | UC_ORDERS, UC_ANALYTICS |
| Бригадир | `brigade_member` + признак бригадира | Начать и завершить работу, загрузить фото, списать материалы, отправить офлайн-очередь | UC_WORK, UC_OFFLINE |
| Член бригады | `brigade_member` | Просмотреть заявки своей бригады; работать с офлайн-очередью | UC_ORDERS, UC_OFFLINE |

### Use cases

| Use case | Акторы | Описание | Связи | Обоснование |
|---|---|---|---|---|
| UC_ADMIN — администрирование | Администратор | CRUD пользователей, цехов и бригад; назначение бригадира; просмотр аудита | Включает проверку ролей и scope | Без управляемого справочника пользователей нельзя выдать корректные права |
| UC_ANALYTICS — аналитика и отчёты | Руководитель, мастер | Дашборд, сводки по статусам, простоям, материалам и графику; PDF/CSV/XLSX | Использует данные UC_ORDERS и UC_CATALOG | Руководителю нужна одна картина вместо ручного сбора цифр |
| UC_CATALOG — справочники | Инженер | Оборудование, виды ТО, нормативы, график, материалы и склад | Поставляет данные в UC_ORDERS | Заявка и отчёт должны ссылаться на проверенные справочники |
| UC_ORDERS — заявки | Инженер, мастер, член бригады | Создание, назначение бригады, изменение статуса, приёмка и закрытие | Расширяется UC_WORK и UC_OFFLINE | Это центральный бизнес-процесс системы |
| UC_WORK — работы бригады | Бригадир | Фактический старт, фото «до/после», списание материалов, завершение с отчётом | `<<extend>>` к UC_ORDERS | Бригада выполняет работу в цехе, а не только смотрит заявку |
| UC_OFFLINE — офлайн-очередь | Бригадир, член бригады | Сохранение операций без сети, отправка очереди, остановка при конфликте | `<<extend>>` к UC_ORDERS | В цехе нестабильная сеть, результаты нельзя терять |
| UC_IMPORT — импорт CSV/XLSX | Инженер | Загрузка оборудования, материалов и графика с проверкой строк и отчётом об ошибках | Использует UC_CATALOG | Исходные данные предприятия уже существуют в таблицах |

Связь `UC_WORK ..> UC_ORDERS` означает, что работы бригады расширяют сценарий
заявки: заявка может существовать без старта работ, но старт невозможен без
заявки. Аналогично `UC_ORDERS ..> UC_OFFLINE`: офлайн-режим — расширение
операций над заявкой, а не отдельный бизнес-процесс.

## Activity

Диаграмма описывает жизненный цикл заявки от создания до закрытия и явно
показывает трёх исполнителей: мастера/инженера, бригадира и мастера на приёмке.

- **Цель:** провести заявку по всем состояниям, сохранив фактические даты,
  отчёт, фото и списания, и не допустить закрытия без проверки.
- **Триггеры:** плановое ТО по графику, внезапный отказ оборудования, замечание
  мастера или обращение бригады. Заявку создаёт мастер или инженер.
- **Результат:** статус `closed`, зафиксированные простои и следующая дата ТО;
  либо `cancelled` до фактического начала работ.

### Действия по дорожкам

| Шаг | Исполнитель | Действие | Данные |
|---|---|---|---|
| 1 | Мастер / инженер | Создать заявку | оборудование, тип, приоритет, плановые сроки, описание |
| 2 | Мастер / инженер | Назначить бригаду | `brigade_id`, проверка пересечения интервалов |
| 3 | Мастер / инженер | Отменить заявку (ветка) | причина; только до `actual_start` |
| 4 | Бригадир | Прибыть на объект, сделать фото «до ремонта» | JPEG/PNG, автор, время |
| 5 | Бригадир | Зафиксировать фактическое начало | `actual_start`, статус `in_progress` |
| 6 | Бригадир | Перевести в «Ожидает материалов» (ветка) | потребность, склад, статус `awaiting_parts` |
| 7 | Бригадир | Получить материалы и вернуть в работу | остаток, движение склада |
| 8 | Бригадир | Выполнить работу, указать отчёт и фактические даты | `report`, `actual_end` |
| 9 | Бригадир | Списать материалы, загрузить фото результата, завершить | `material_usage`, фото, статус `completed` |
| 10 | Мастер | Проверить результат, фото и материалы | отчёт, фото, списания |
| 11 | Мастер | Закрыть заявку | статус `closed`, простой, следующая дата ТО |
| 12 | Мастер | Не принимать работу | замечания; заявка остаётся `completed` |

### Ветвления и исключения

- **Отмена.** Разрешена только до фактического начала работ. После старта
  сервер блокирует отмену, чтобы не потерять фактические трудозатраты.
- **Ожидание материалов.** Пауза не создаёт новый статус заявки; после
  поступления материалов бригадир возвращает её в работу.
- **Приёмка.** Отдельного перехода «на доработку» нет: при замечаниях заявка
  остаётся выполненной, мастер согласует их с бригадой и проверяет повторно.
- **Офлайн.** Если сети нет, действия бригадира попадают в локальную очередь;
  конфликт по заявке останавливает очередь до сверки, а не применяется частично.
- **Ошибки данных.** Неверный переход статуса, отрицательный остаток и
  пересечение интервалов отклоняются API и SQL-триггерами.

## Class

Диаграмма — упрощённая объектная модель PostgreSQL. Показаны 12 основных
сущностей, пять перечислений и ключевые атрибуты; служебные таблицы,
refresh-токены и отдельные поля аудита опущены. Полная схема —
[`backend/sql/schema.sql`](../../backend/sql/schema.sql) и
[`backend/docs/DATABASE.md`](../../backend/docs/DATABASE.md).

### Назначение модели

Модель фиксирует границы агрегатов: организация (цех, пользователь, бригада),
оборудование и ТО (оборудование, вид ТО, норматив, график), заявки (заявка,
фото, материал, списание, уведомление, аудит, выгрузка). Она объясняет, почему
права и бизнес-правила проверяются на сервере: все связи и ограничения
находятся в одной базе, а клиенты получают только проекции API.

### Атрибуты с типами

| Сущность | Ключевые атрибуты | Назначение |
|---|---|---|
| Workshop | `id: UUID`, `code: string`, `name: string` | Цех — единица видимости для мастера |
| User | `id: UUID`, `email: string`, `phone: string`, `passwordHash: string`, `role: Role`, `active: bool` | Учётная запись и роль |
| Brigade | `id: UUID`, `code: string`, `specialization: string`, `leaderId: UUID` | Бригада и её бригадир |
| Equipment | `id: UUID`, `inventoryNumber: string`, `name: string`, `model: string`, `status: EquipmentStatus`, `commissionedOn: date`, `decommissionedOn: date` | Паспорт единицы оборудования |
| MaintenanceType | `id: UUID`, `code: string`, `name: string`, `periodDays: int`, `durationHours: decimal`, `requiresStop: bool`, `active: bool` | Вид ТО и периодичность |
| MaintenanceNorm | `equipmentId: UUID`, `maintenanceTypeId: UUID`, `durationHours: decimal` | Норматив длительности для пары «оборудование — вид ТО» |
| Schedule | `id: UUID`, `plannedDate: date`, `status: ScheduleStatus` | Плановая работа графика |
| WorkOrder | `id: UUID`, `number: string`, `type: WorkOrderType`, `priority: Priority`, `status: WorkOrderStatus`, `description: text`, `plannedStart/plannedEnd: datetime`, `actualStart/actualEnd: datetime`, `report: text` | Заявка на ремонт |
| WorkOrderPhoto | `id: UUID`, `kind: PhotoKind`, `mimeType: string`, `sizeBytes: int`, `data: bytea` | Фото до/после, хранится в БД |
| Material | `id: UUID`, `code: string`, `name: string`, `unit: string`, `quantity: decimal`, `minQuantity: decimal`, `unitPrice: decimal` | Складская позиция |
| MaterialUsage | `id: UUID`, `quantity: decimal`, `unitPrice: decimal` | Списание материала по заявке |
| Notification | `id: UUID`, `title: string`, `body: text`, `readAt: datetime` | Внутреннее уведомление |
| AuditLog | `id: UUID`, `entity: string`, `action: string`, `oldValues/newValues: jsonb`, `ipAddress: inet`, `createdAt: datetime` | Журнал изменений |
| ExportFile | `id: UUID`, `tokenHash: string`, `fileName: string`, `mimeType: string`, `expiresAt: datetime` | Временная ссылка на выгрузку |

Перечисления: `Role` (admin, manager, engineer, master, brigade_member),
`EquipmentStatus` (operational, in_repair, awaiting_parts, decommissioned),
`ScheduleStatus` (planned, assigned, in_progress, completed, cancelled),
`WorkOrderType` (planned, current, emergency), `Priority` (low, medium, high,
critical), `WorkOrderStatus` (created, assigned, in_progress, awaiting_parts,
completed, closed, cancelled).

### Методы и доменные операции

На диаграмме показаны атрибуты, чтобы не перегружать её; методы описаны на
уровне домена и реализованы сервисами API и SQL-функциями.

| Сущность / сервис | Методы | Смысл |
|---|---|---|
| WorkOrder | `assign(brigadeId)`, `start(at)`, `awaitParts()`, `resume()`, `complete(report, at)`, `close()`, `cancel(reason)` | Управляемый переход статусов с проверкой роли и текущего состояния |
| Schedule | `plan(date)`, `createWorkOrder()`, `markCompleted()` | Порождение заявки из графика и фиксация выполнения |
| Equipment | `changeStatus(status)`, `nextMaintenanceDate()` | Статус оборудования и расчёт следующей даты ТО |
| Material | `issue(quantity)`, `return(quantity)`, `checkStock()` | Движение склада с запретом отрицательного остатка |
| Brigade | `members()`, `leader()`, `canAccept(workOrder)` | Состав бригады и проверка допустимости назначения |
| User | `authenticate(password)`, `hasRole(role)`, `scopeWorkshop()` | Аутентификация и серверная проверка прав |
| WorkOrderPhoto | `validate(mime, size)` | Допустимый формат и размер фото |
| ExportFile | `issueToken()`, `isExpired(now)` | Одноразовая ссылка на выгрузку |
| AuditService | `record(entity, action, old, new, ip)` | Запись изменений без секретов |
| ReportService | `workOrdersPdf()`, `analyticsXlsx()` | Отчёты с кириллицей и оформлением |

### Связи и множественность

| Связь | Множественность | Смысл |
|---|---|---|
| Workshop — User | 1 : 0..* | Пользователь работает в одном цехе |
| Workshop — Brigade | 1 : 0..* | Цех содержит бригады |
| Workshop — Equipment | 1 : 0..* | Оборудование закреплено за цехом |
| User — Brigade | 0..1 : 0..* | Бригадир руководит бригадой; бригада включает пользователей |
| User — WorkOrder | 1 : 0..* | Автор заявки |
| Brigade — WorkOrder | 1 : 0..* | Исполнитель заявки |
| Equipment — Schedule | 1 : 0..* | У оборудования есть записи графика |
| Equipment — WorkOrder | 1 : 0..* | Заявки по оборудованию |
| MaintenanceType — Schedule | 1 : 0..* | Вид ТО для плановой работы |
| Equipment/MaintenanceType — MaintenanceNorm | 1 : 0..* | Норматив длительности |
| Schedule — WorkOrder | 0..1 : 0..1 | Плановая работа может породить заявку |
| WorkOrder — WorkOrderPhoto | 1 : 0..* | Композиция: фото принадлежат заявке |
| WorkOrder — MaterialUsage | 1 : 0..* | Композиция: списания принадлежат заявке |
| Material — MaterialUsage | 1 : 0..* | Материал используется в списаниях |
| User — Notification | 1 : 0..* | Получатель уведомлений |
| User — AuditLog | 1 : 0..* | Автор изменения |
| ExportFile — WorkOrder | 0..* : 0..1 | Выгрузка может ссылаться на заявку |

## Перегенерация

Нужны Java 17+ и `plantuml.jar`, а для PDF — Microsoft Edge и Python 3.10+:

```powershell
java "-Dfile.encoding=UTF-8" -jar plantuml.jar -tsvg -charset UTF-8 *.puml
java "-Dfile.encoding=UTF-8" -jar plantuml.jar -tpng -charset UTF-8 *.puml
python docs\diagrams\export_pdf.py
```

`export_pdf.py` встраивает каждый SVG в HTML с точным размером страницы и
печатает PDF через `msedge --headless --print-to-pdf`, без полей и колонтитулов.
Скрипт проверяет, что PDF больше 10 КБ. Исходники редактируются вручную; PNG,
SVG и PDF пересобираются после изменений. Шрифт диаграмм — Segoe UI, поэтому
кириллица корректно отображается на Windows.

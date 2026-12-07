# Чек-лист реализации требований ТЗ «ТОиР-Проф»

**Дата аудита:** 08.12.2026  
**Объект:** Приложение 5 «Тематический сценарий» и Приложение 6 «Описание предметной области»  
**Проверяемый репозиторий:** `C:\Users\666\Downloads\vibecode\toir-prof`  
**Что проверялось:** C#-backend (`toir-prof-csharp`), SQL-схема и сиды, Avalonia-desktop (`desktop-csharp`), web (`web`), Android (`android`), тесты и документация.

Документ фиксирует **фактическое состояние кода**, а не планы и не содержание README. Каждый статус подтверждён файлом, модулем, endpoint'ом или тестом. Если требование выполнено не полностью, в колонке «Как реализовано / чего нет» перечислено именно отсутствующее.

---

## 1. Методика и обозначения

### 1.1. Источники требований

- `docs/requirements/Приложение_5_Тематический_сценарий.txt` — основной сценарий: роли, БД, API, desktop, web, unit-тесты, диаграммы, документация.
- `docs/requirements/Приложение_6_Описание_предметной_области.txt` — предприятие, цеха, оборудование, бригады, персонал, виды ТО, материалы, график 2027, бизнес-сценарии, безопасность, интеграции, масштабируемость.

### 1.2. Как проверялось

- Требования извлечены из текстовых версий приложений и разбиты на проверяемые подпункты.
- Реализация искалась в коде: маршруты API, SQL-объекты, ViewModel/View, страницы web, Activity/Repository Android, тесты.
- README использовался только как навигация; статус выставлялся по коду.
- Тесты запущены 08.12.2026 на рабочем каталоге: backend — 54/54 (`TEST_DATABASE_URL` на `toir_test_csharp`), desktop — 48/48, web — 76/76 в 13 файлах, Android — 1/1 локальный unit-тест (других локальных тестов в проекте нет). Lint Android — 0 ошибок, `assembleDebug` — успешно.
- Дополнительно выполнены живые прогоны против C# API на `127.0.0.1:5188`: web через Vite-прокси, desktop (16 сценариев и вход в UI), Android-контракт (полный жизненный цикл заявки, фото, документы, refresh/logout). Полный стек поднят через `scripts/start.ps1 -WithCSharp`.
- Web и Android оценены по фактическому содержимому рабочего каталога после миграции на C#-backend; desktop по умолчанию оставлен на Python `:8000` для совместимости, при `-WithCSharp -Desktop` получает `TOIR_API_URL` на C# `:5188`.
- Состояние зафиксировано 08.12.2026 по рабочему каталогу. На момент аудита в нём были незакоммиченные изменения web, Android и скриптов (миграция на C#), поэтому проверялись фактические файлы, а не HEAD; после завершения миграции часть оценок может измениться.

### 1.3. Статусы

| Статус | Значение |
|---|---|
| **Реализовано** | Требование выполнено в коде и подтверждено файлом, endpoint'ом, экраном или тестом. |
| **Реализовано частично** | Основная часть есть, но перечисленные в ячейке элементы отсутствуют или работают не по ТЗ. |
| **Не реализовано** | В коде нет соответствующей функциональности. |
| **Не применимо** | Требование неприменимо к выбранной архитектуре; причина указана. |

### 1.4. Границы

- Оценивалась реализация, а не качество визуального дизайна.
- Производительность проверена по проектному нагрузочному отчёту, а не повторным нагрузочным тестом.
- Безопасность проверена по коду и настройкам; внешний аудит и пентест не выполнялись.
- Наличие Docker/скриптов не считалось выполнением функциональных требований.

---

## 2. Краткий итог

Всего выделено **163 проверяемых требования**: **110 реализовано**, **31 реализовано частично**, **21 не реализовано**, **1 не применимо**.

Ключевые выводы:

- **Ядро системы (БД и API) закрыто почти полностью.** Из 39 требований БД и API полностью реализованы 38; частично — только периодичность ТО (только дни, без моточасов).
- **Desktop — самый проблемный клиент.** Из 52 требований полностью реализованы 19. Отсутствуют обязательные автоблокировка через 15 секунд, автообновление через 60 секунд, «Запомнить меня», восстановление пароля, календарь ТО, предпросмотр отчётов, вкладки карточки оборудования, удаление оборудования и создание заявки из карточки.
- **Web функционально близок к ТЗ** (24 из 26), но не реализованы WebSocket/SSE и индикатор соединения; есть только polling дашборда раз в 60 секунд.
- **Android силён в офлайне** (атомарный кэш, очередь операций, конфликты), но push-уведомлений нет, а член бригады не может менять статус заявки — только бригадир.
- **Клиенты используют разные backend'ы по умолчанию.** Web и Android переключены на C# `:5188`, desktop остаётся на Python `:8000` и переключается через `TOIR_API_URL`/`-WithCSharp -Desktop`; живые E2E-прогоны всех клиентов против C# API выполнены.
- **Диаграммы, презентация и формальное руководство по развёртыванию отсутствуют.** Это отдельный крупный блок незакрытых требований.

### 2.1. Сводная таблица по блокам ТЗ

| Блок ТЗ | Требований | Реализовано | Частично | Не реализовано | Не применимо |
|---|---:|---:|---:|---:|---:|
| Приложение 6: предприятие, данные, сценарии | 11 | 8 | 3 | 0 | 0 |
| База данных | 21 | 20 | 1 | 0 | 0 |
| REST API | 18 | 18 | 0 | 0 | 0 |
| Desktop-клиент | 52 | 19 | 17 | 16 | 0 |
| Web-клиент | 26 | 24 | 1 | 1 | 0 |
| Android-клиент | 10 | 6 | 2 | 2 | 0 |
| Unit-тесты | 5 | 3 | 2 | 0 | 0 |
| Диаграммы и документация | 6 | 2 | 2 | 2 | 0 |
| Безопасность, NFR, интеграции | 14 | 10 | 3 | 0 | 1 |
| **Итого** | **163** | **110** | **31** | **21** | **1** |

---

## 3. Приложение 6: предметная область, данные и сценарии

<!-- block:A6 -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| A6-01 | Три производственных цеха: МСЦ, СТЦ, ЭТЦ; закреплённые бригады и оборудование | Реализовано | В сидах есть `WS-1`…`WS-3` с названиями цехов, бригады `BR-1`…`BR-3` привязаны к цехам, оборудование распределено по цехам | `toir-prof-csharp/sql/seed.sql`; `toir-prof-csharp/sql/schema.sql` |
| A6-02 | 15 единиц оборудования `EQ-001`…`EQ-015` с моделями и датами | Реализовано | В сиде ровно 15 единиц; инвентарные номера уникальны, модели и даты заполнены; API отдаёт их с учётом скоупа | `toir-prof-csharp/sql/seed.sql`; `toir-prof-csharp/src/Toir.Api/Catalogs.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| A6-03 | Паспорт оборудования: производитель, гарантия, ссылка на техпаспорт, даты, расположение, история статусов | Реализовано | Поля есть в `equipment`; история изменений пишется триггером в `audit_log`; карточка desktop показывает паспорт, простой, историю и документы | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/sql/triggers.sql`; `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml` |
| A6-04 | Три ремонтные бригады с кодом, специализацией, цехом, бригадиром и составом | Реализовано частично | Бригады и бригадиры есть (`leader_id`); состав в сиде не соответствует Приложению 6: в `BR-1` 2 человека вместо 4, в `BR-2` 1 вместо 5, в `BR-3` 1 вместо 4 | `toir-prof-csharp/sql/seed.sql`; `toir-prof-csharp/src/Toir.Api/Bootstrap.cs`; `toir-prof-csharp/sql/schema.sql` |
| A6-05 | Персонал и роли: главный инженер, начальник РМС, инженер, мастер, бригадир, член бригады | Реализовано частично | 5 системных ролей и 12 пользователей созданы; главный инженер и начальник РМС оба сведены к роли `manager`, отдельного справочника должностей и полного штата из Приложения 6 нет | `toir-prof-csharp/src/Toir.Api/Bootstrap.cs`; `toir-prof-csharp/sql/schema.sql` |
| A6-06 | Виды ТО `TO-1`…`TO-4`, `TP`, `KR` с периодичностью, длительностью и признаком остановки | Реализовано частично | 6 видов и нормы длительности по оборудованию есть; периодичность задана только в днях. Учёта моточасов, о котором говорит Приложение 5, нет; у `TP` и `KR` периодичность `NULL` | `toir-prof-csharp/sql/seed.sql`; `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/docs/DATABASE.md` |
| A6-07 | Материалы `M-001`…`M-010`: остаток, минимум, единица, место хранения, цена | Реализовано | 10 материалов заведены; остатки, минимумы, места и цены заполнены; есть проверка остатка и низкого уровня | `toir-prof-csharp/sql/seed.sql`; `toir-prof-csharp/sql/triggers.sql`; `toir-prof-csharp/src/Toir.Api/Analytics.cs` |
| A6-08 | График плановых ТО на 2027 год (фрагмент из Приложения 6) | Реализовано | В сиде 18 записей `SCH-001`…`SCH-018`, включая все даты фрагмента; для записей назначены бригады | `toir-prof-csharp/sql/seed.sql`; `toir-prof-csharp/sql/schema.sql` |
| A6-09 | Сценарий аварийной заявки: создание, назначение, старт, завершение, приёмка | Реализовано | Полный жизненный цикл реализован в API, desktop-карточке и Android; покрыт тестами, включая отмену после старта и списание материалов | `toir-prof-csharp/src/Toir.Api/WorkOrders.cs`; `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/WorkOrderDetailViewModel.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| A6-10 | Сценарий планового ТО: запись графика → заявка → выполнение → следующая дата | Реализовано | Есть `POST /maintenance-schedule/{id}/create-request`, перенос бригады и расчёт следующей даты после завершения | `toir-prof-csharp/src/Toir.Api/Schedules.cs`; `toir-prof-csharp/sql/functions.sql`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| A6-11 | Сценарий руководителя: аналитика по всем цехам и экспорт отчёта | Реализовано | Web-аналитика и отчёты работают по всем цехам, есть PDF, CSV, XLSX и временные ссылки; desktop-отчёты без предпросмотра, но сценарий руководителя закрывается web-клиентом | `web/src/pages/analytics/AnalyticsPage.tsx`; `web/src/pages/reports/ReportsPage.tsx`; `toir-prof-csharp/src/Toir.Api/Files.cs` |

---

## 4. База данных

<!-- block:DB -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DB-01 | Реляционная схема в 3НФ, первичные и внешние ключи, явные правила удаления | Реализовано | 12 основных таблиц и служебные таблицы; первичные ключи, `REFERENCES`, `ON DELETE RESTRICT/CASCADE`, индексы | `toir-prof-csharp/sql/schema.sql` |
| DB-02 | Пользователи: уникальные email и телефон, хеш пароля, роль, цех мастера, бригада исполнителя, активность | Реализовано | `users.email UNIQUE`, `users.phone UNIQUE`, `password_hash`, `role`, `workshop_id`, `brigade_id`, `active`; CHECK на обязательные привязки | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/src/Toir.Api/Security.cs` |
| DB-03 | Оборудование: уникальный инвентарный номер, характеристики, цех, статус, даты, автор изменений | Реализовано | `inventory_number UNIQUE`, `status CHECK`, `commissioned_on`, `started_on`, `decommissioned_on`, `manufacturer`, `warranty_until`, `passport_url`, `created_by/updated_by`, мягкое удаление | `toir-prof-csharp/sql/schema.sql` |
| DB-04 | История изменения статуса оборудования для расчёта простоев | Реализовано | Изменения `equipment` пишутся в `audit_log` триггером; простой считается по фактическим интервалам заявок | `toir-prof-csharp/sql/triggers.sql`; `toir-prof-csharp/sql/functions.sql` |
| DB-05 | Виды ТО: периодичность в днях или моточасах, длительность, требование остановки | Реализовано частично | Периодичность только `period_days`; поля для моточасов и наработки нет. Длительность и `requires_stop` есть, индивидуальные нормы — в `maintenance_norms` | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/docs/DATABASE.md` |
| DB-06 | График ТО: оборудование, вид ТО, плановая дата, бригада, статусы, уникальность | Реализовано | `schedules` с `UNIQUE(equipment_id, maintenance_type_id, planned_date)`; статусы `planned/assigned/in_progress/completed/cancelled`; «просрочено» вычисляется по дате | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/src/Toir.Api/Schedules.cs` |
| DB-07 | Заявка: уникальный номер, тип, приоритет, описание, причина, оборудование, автор, бригада | Реализовано | Номер `Z-YYYY-NNNNNN` из последовательности; CHECK на тип, приоритет, длину описания, обязательную причину аварийной заявки | `toir-prof-csharp/sql/schema.sql` |
| DB-08 | Жизненный цикл заявки: создана → назначена → в работе → ожидает материалов → выполнена → закрыта / отменена | Реализовано | Статусы и переходы закреплены CHECK и триггером `order_guard`; запрещены переходы через стадии | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/sql/triggers.sql` |
| DB-09 | Проверка дат заявки: план/факт начала и окончания, дата создания | Реализовано | CHECK на `planned_end > planned_start`, `planned_start >= created_at`, `actual_start >= created_at`, `actual_end > actual_start`; отдельный триггер дат | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/sql/triggers.sql` |
| DB-10 | Бригады: уникальный код, специализация, цех, контроль пересечения заявок | Реализовано | `code UNIQUE`; `EXCLUDE USING gist` по интервалам заявок одной бригады; API возвращает 409 | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| DB-11 | Материалы: код, единица, остаток, минимум, место, цена, поставщик | Реализовано | Все поля есть; остаток и минимум с CHECK; поставщик хранится, но в сиде не заполнен | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/sql/seed.sql` |
| DB-12 | Списание материалов только по заявке, проверка остатка, историческая цена | Реализовано | `material_usages` с `unit_price`; триггер проверяет статус заявки и остаток, уменьшает склад; уникальность пара «заявка-материал» | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/sql/triggers.sql` |
| DB-13 | Журнал аудита: кто, что, когда, старые и новые значения, IP | Реализовано | `audit_log`; триггеры на 9 таблиц, отдельная запись входа; хеш пароля исключён из снимков | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/sql/triggers.sql`; `toir-prof-csharp/src/Toir.Api/People.cs` |
| DB-14 | Уникальность инвентарных номеров, номеров заявок, email и телефонов | Реализовано | `UNIQUE` на `equipment.inventory_number`, `work_orders.number`, `users.email`, `users.phone`; номер заявки генерируется последовательностью | `toir-prof-csharp/sql/schema.sql` |
| DB-15 | Допустимые значения статусов, приоритетов, типов | Реализовано | CHECK на статусы оборудования, заявок и графика, приоритеты, типы заявок | `toir-prof-csharp/sql/schema.sql` |
| DB-16 | Каскадные правила: запрет удаления оборудования со связями, каскад списаний, деактивация пользователя | Реализовано | `ON DELETE RESTRICT` для оборудования, `ON DELETE CASCADE` для `material_usages`, пользователь не удаляется физически, а деактивируется | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/src/Toir.Api/People.cs` |
| DB-17 | Запрет отмены заявки после фактического начала работ | Реализовано | Триггер `order_guard` блокирует `cancelled` при заполненном `actual_start`; тест подтверждает | `toir-prof-csharp/sql/triggers.sql`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| DB-18 | Триггер №1: запрет смены статуса «выведено из эксплуатации» | Реализовано | `equipment_guard` запрещает любой статус, кроме `decommissioned`, и проставляет дату списания | `toir-prof-csharp/sql/triggers.sql` |
| DB-19 | Функции расчёта простоя и следующей даты ТО | Реализовано | `equipment_downtime_hours` объединяет интервалы и обрезает по периоду; `next_maintenance_date` считает от последнего выполнения или ввода в эксплуатацию | `toir-prof-csharp/sql/functions.sql` |
| DB-20 | Процедура сводного отчёта по цеху | Реализовано | `workshop_report` возвращает количество оборудования, статусы, созданные/выполненные/просроченные заявки, простой, среднее время, причины отказов, топ-5 материалов | `toir-prof-csharp/sql/procedures.sql` |
| DB-21 | Индексы и производительность выборок | Реализовано | Индексы по цеху/статусу оборудования, заявкам по оборудованию и бригаде, датам графика; нагрузочная проверка 10 000 единиц и 100 одновременных запросов | `toir-prof-csharp/sql/schema.sql`; `toir-prof-csharp/docs/load-results.json` |

---

## 5. REST API

<!-- block:API -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| API-01 | Единый формат ответа: `success`, `data`, `message`, `error_code`, `details` | Реализовано | Обёртка реализована в `Api`; успех и ошибки приводятся к одному контракту, HTTP-коды 200/201/400/401/403/404/409/429/500 | `toir-prof-csharp/src/Toir.Api/Api.cs`; `toir-prof-csharp/src/Toir.Api/Program.cs` |
| API-02 | Валидация входных данных с указанием поля и причины | Реализовано | `Body`-хелперы проверяют обязательность, длину, enum, даты; ошибки 400 содержат `details` по полям; SQL CHECK/FK дублируют защиту | `toir-prof-csharp/src/Toir.Api/Api.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| API-03 | Оборудование: список с фильтрами, карточка, история заявок, история статусов, сводка по статусам | Реализовано | `GET /equipment`, `GET /equipment/{id}`, `GET /equipment/status-summary`; скоуп мастера по цеху, члена бригады — по бригаде | `toir-prof-csharp/src/Toir.Api/Catalogs.cs`; `toir-prof-csharp/src/Toir.Api/Domain.cs` |
| API-04 | CRUD оборудования, мягкое удаление, 409 при связанных заявках | Реализовано | `POST/PUT/DELETE /equipment`; удаление запрещено при заявках или графике, иначе мягкое удаление; изменение доступно admin/engineer | `toir-prof-csharp/src/Toir.Api/Catalogs.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| API-05 | Справочник видов ТО: список, карточка, создание, изменение, деактивация с проверкой графика | Реализовано | `GET/POST /maintenance-types`, `GET/DELETE /maintenance-types/{id}`; деактивация блокируется при активных записях графика | `toir-prof-csharp/src/Toir.Api/Catalogs.cs` |
| API-06 | График ТО: список с фильтрами, карточка, создание, изменение, удаление/отмена | Реализовано | `GET/POST /maintenance-schedule`, `GET/DELETE /maintenance-schedule/{id}`; фильтры по оборудованию, цеху, датам, статусу | `toir-prof-csharp/src/Toir.Api/Schedules.cs` |
| API-07 | Предстоящие и просроченные ТО, создание заявки из графика, назначение бригады | Реализовано | `GET /maintenance-schedule/upcoming`, `GET /maintenance-schedule/overdue`, `POST /{id}/create-request`; назначение бригады обновляет статус записи | `toir-prof-csharp/src/Toir.Api/Schedules.cs` |
| API-08 | Заявки: расширенная фильтрация, карточка с таймлайном, материалами, оборудованием и бригадой | Реализовано | `GET /work-orders` с фильтрами по статусу, приоритету, типу, оборудованию, бригаде, цеху, мастеру, датам; карточка собирает таймлайн, материалы, фото | `toir-prof-csharp/src/Toir.Api/WorkOrders.cs`; `toir-prof-csharp/src/Toir.Api/Domain.cs` |
| API-09 | Создание, изменение и удаление заявки с проверкой прав и активного оборудования | Реализовано | Создание master/engineer, проверка активного оборудования, автогенерация номера; изменение нестатусных полей; удаление только в статусе `created` | `toir-prof-csharp/src/Toir.Api/WorkOrders.cs` |
| API-10 | Назначение, старт, ожидание материалов, возврат в работу, завершение, закрытие, отмена | Реализовано | Отдельные endpoint'ы `assign`, `start`, `await-parts`, `resume`, `complete`, `close`, `cancel`; переходы и роли проверяются | `toir-prof-csharp/src/Toir.Api/WorkOrders.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| API-11 | Завершение: отчёт, фактические даты, списание материалов, пересчёт простоя | Реализовано | `complete` принимает отчёт и материалы, проверяет остатки, пишет `material_usages`, фиксирует `actual_end`, меняет статус оборудования; простой считается функцией | `toir-prof-csharp/src/Toir.Api/WorkOrders.cs`; `toir-prof-csharp/sql/functions.sql` |
| API-12 | Дашборд: KPI, распределение оборудования, заявки, простои, бригады, нарушения | Реализовано | `GET /dashboard`, `GET /analytics/dashboard`, `GET /dashboard/violations`; данные агрегируются с учётом роли и цеха | `toir-prof-csharp/src/Toir.Api/Analytics.cs` |
| API-13 | Аналитика: срезы заявок, динамика простоев, материалы, выполнение графика, эффективность бригад | Реализовано | `requests-by-status`, `requests-slices`, `downtime`, `downtime/{id}`, `materials`, `schedule-completion`, `brigades`; фильтры по цеху и периоду | `toir-prof-csharp/src/Toir.Api/Analytics.cs` |
| API-14 | Экспорт PDF для карточек и отчётов, CSV/XLSX, временная ссылка 15 секунд | Реализовано | `POST /export/report` с типами `requests`, `downtime`, `materials`, `schedule`, `brigades`, `equipment`, `work_order`, `workshop`; `export_files` и TTL 15 секунд | `toir-prof-csharp/src/Toir.Api/Files.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| API-15 | Импорт CSV/XLSX с построчными ошибками и откатом | Реализовано | `POST /import/{entity}` для `equipment` и `materials`; проверка строк, полный откат при ошибке | `toir-prof-csharp/src/Toir.Api/Files.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| API-16 | RBAC: мастер — свой цех, член бригады — своя бригада, инженер — без списания, руководитель — чтение всего | Реализовано | Скоупы в `Domain.EquipmentScope` и `Domain.OrderScope`; запись материалов запрещена инженеру; manager — чтение, экспорт, аудит | `toir-prof-csharp/src/Toir.Api/Domain.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs` |
| API-17 | Уведомления: список, отметка прочтения, отметка всех | Реализовано | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`; уведомления персональные, есть дедупликация и low-stock | `toir-prof-csharp/src/Toir.Api/People.cs`; `toir-prof-csharp/sql/schema.sql` |
| API-18 | Журнал аудита через API | Реализовано | `GET /audit` для admin/manager с фильтрами по сущности и идентификатору | `toir-prof-csharp/src/Toir.Api/People.cs` |

---

## 6. Desktop-клиент

<!-- block:DT -->

### 6.1. Общие требования к платформе и UX

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DT-01 | Нативное приложение без WebView, Electron и браузерного движка | Реализовано | Avalonia 11 на .NET 10, `WinExe`; web-view зависимостей нет | `desktop-csharp/src/Toir.Prof.Desktop/Toir.Prof.Desktop.csproj`; `App.axaml.cs` |
| DT-02 | Работа при 1366×768, масштабирование окна и DPI | Реализовано | Окно `MinWidth=1120`, `MinHeight=700`, стартовый размер 1320×840; Avalonia масштабирует DPI | `desktop-csharp/src/Toir.Prof.Desktop/Views/MainWindow.axaml` |
| DT-03 | Только REST API, без прямого доступа к БД | Реализовано | Все операции идут через `IApiClient`/`HttpClient`; строк подключения и SQL в desktop нет | `desktop-csharp/src/Toir.Prof.Desktop/Services/ApiClient.cs` |
| DT-04 | Обработка сетевых ошибок и повтор операции | Реализовано частично | Понятные сообщения и кнопка «Обновить» есть; автоматического повтора, отмены запроса пользователем и отдельного сценария восстановления связи нет | `desktop-csharp/src/Toir.Prof.Desktop/Services/ApiClient.cs`; `ViewModels/ViewModelBase.cs`; `Views/MainWindow.axaml` |
| DT-05 | Боковое меню с разделами и подсветкой активного пункта | Реализовано | 12 пунктов, `MenuItemViewModel.IsSelected`, навигация через `ShellViewModel` | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ShellViewModel.cs`; `Views/MainWindow.axaml` |
| DT-06 | Верхняя панель: ФИО, роль, цех, аватар, выход | Реализовано | Слева профиль с инициалами, ролью и цехом; кнопка «Выйти из системы»; кнопка «Обновить» | `desktop-csharp/src/Toir.Prof.Desktop/Views/MainWindow.axaml` |
| DT-07 | Верхняя панель: иконка уведомлений со счётчиком и меню профиля | Не реализовано | В topbar нет иконки уведомлений и выпадающего меню «Мой профиль / Настройки / Выход»; уведомления и настройки доступны только пунктами бокового меню | `desktop-csharp/src/Toir.Prof.Desktop/Views/MainWindow.axaml`; `ViewModels/ShellViewModel.cs` |
| DT-08 | «Хлебные крошки» на каждой странице | Не реализовано | Ни в `MainWindow`, ни в страницах нет breadcrumb-компонента; есть только заголовок страницы | `desktop-csharp/src/Toir.Prof.Desktop/Views/MainWindow.axaml`; `Views/*.axaml` |
| DT-09 | Визуальная обратная связь: загрузка, наведение, нажатие, toast 2–3 секунды | Реализовано частично | Есть стили кнопок, `ProgressBar` и inline-сообщения `StatusMessage`; всплывающих toast с автоскрытием через 2–3 секунды нет | `Styles/*.axaml`; `ViewModels/ViewModelBase.cs`; `Views/MainWindow.axaml` |
| DT-10 | Все таблицы: сортировка по любому столбцу, пагинация 25/50/100, поиск | Реализовано частично | Серверная сортировка есть только у заявок; оборудование и график сортируются локально в пределах страницы. Размеры страниц 25/50/100/200, у графика фиксировано 25 | `desktop-csharp/src/Toir.Prof.Desktop/Models/Queries.cs`; `ViewModels/WorkOrdersViewModel.cs`; `ViewModels/EquipmentViewModel.cs`; `ViewModels/ScheduleViewModel.cs` |
| DT-11 | Фильтры: выпадающие списки для статусов/типов и текстовый поиск | Реализовано частично | У оборудования нет фильтра по модели и кнопки сброса; у графика нет фильтра по виду ТО; остальные фильтры есть | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `Views/ScheduleView.axaml` |
| DT-12 | Длительные операции асинхронны, с индикатором прогресса | Реализовано | `IsBusy`, `ProgressBar`, асинхронные команды; UI не блокируется | `ViewModels/ViewModelBase.cs`; `Views/MainWindow.axaml` |
| DT-13 | Устойчивость к сбоям и запись ошибок в локальный лог | Реализовано частично | Есть перехват ошибок в отдельных сценариях и сообщения пользователю; глобального обработчика и файлового лога нет, пакет логирования не подключён | `desktop-csharp/src/Toir.Prof.Desktop/App.axaml.cs`; `Toir.Prof.Desktop.csproj` |
| DT-14 | Сохранение введённых данных при обрыве связи и автоповтор | Не реализовано | Черновики форм и очередь операций в desktop не сохраняются; после ошибки пользователь заполняет форму заново | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/FormDialogViewModel.cs`; `Services/ApiClient.cs` |
| DT-15 | Автоблокировка при бездействии 15 секунд с запросом пароля | Не реализовано | В desktop нет таймера бездействия, idle-событий и окна разблокировки; поиск по `desktop-csharp/src` не находит `DispatcherTimer` или аналога | `desktop-csharp/src/Toir.Prof.Desktop/App.axaml.cs`; `ViewModels/ShellViewModel.cs`; `Views/MainWindow.axaml` |

<!-- block:DL -->

### 6.2. Экран авторизации

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DL-01 | Email: валидация, ширина не менее 300 px, подпись, placeholder «Введите email» | Реализовано | Поле шириной 360 px, подпись, placeholder; проверка формата через `MailAddress` и точку в домене | `desktop-csharp/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-02 | Пароль: скрытый ввод, кнопка «показать/скрыть», минимум 8 символов | Реализовано | `PasswordChar`, команда `TogglePassword`, проверка длины 8 | `desktop-csharp/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-03 | «Войти»: блокировка кнопки, спиннер, блокировка полей | Реализовано частично | Кнопка блокируется через `IsNotBusy`, показывается `ProgressBar`; поля ввода не блокируются | `desktop-csharp/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-04 | «Запомнить меня»: токен загружается при следующем запуске | Не реализовано | В окне есть только «Запомнить адрес сервера»; токены хранятся в памяти процесса и после перезапуска теряются | `desktop-csharp/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `Services/SessionService.cs`; `Services/AppSettings.cs` |
| DL-05 | «Восстановить пароль»: заглушка с модальным сообщением | Не реализовано | Кнопки и модального окна восстановления нет | `desktop-csharp/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-06 | Ошибки авторизации: 401, 500, сеть — разными сообщениями | Реализовано частично | 401 приходит с сервера как «Неверный email или пароль», сеть — «Ошибка соединения…»; для 500 показывается общий текст «Ошибка сервера (HTTP 500)», а не «Сервер временно недоступен…» | `desktop-csharp/src/Toir.Prof.Desktop/Services/ApiClient.cs`; `ViewModels/LoginViewModel.cs`; `toir-prof-csharp/src/Toir.Api/People.cs` |

<!-- block:DD -->

### 6.3. Дашборд мастера

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DD-01 | 4 KPI: всего оборудования / в ремонте, активные / просроченные, заявки на сегодня, среднее время | Реализовано частично | Карточек 8: оборудование, в ремонте, активные, просрочено, выполнено за месяц, простой, среднее выполнение, выполнение графика. Нет показателя «Заявок на сегодня» | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Views/DashboardView.axaml` |
| DD-02 | Таблица «Заявки в работе»: последние 10 активных, колонки №, оборудование, приоритет, статус, бригада, дата начала | Реализовано частично | Есть «Последние заявки» без фильтра только активных; колонок бригады и даты начала нет, вместо них статус, приоритет и плановая дата | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Views/DashboardView.axaml` |
| DD-03 | Блок «Предстоящие ТО»: 5–7 записей на 7 дней, просроченные красным | Не реализовано | Блока на дашборде нет; есть только кнопка перехода на экран «График ТО» | `desktop-csharp/src/Toir.Prof.Desktop/Views/DashboardView.axaml`; `ViewModels/DashboardViewModel.cs` |
| DD-04 | Данные дашборда через API и кнопка принудительного обновления | Реализовано | `GetDashboardAsync`, кнопка «Обновить» в topbar и команда страницы | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Views/MainWindow.axaml` |
| DD-05 | Автообновление дашборда каждые 60 секунд | Не реализовано | Таймера и периодического вызова нет; обновление только вручную | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `ViewModels/ShellViewModel.cs` |
| DD-06 | Переходы из дашборда в заявку, список заявок и график ТО | Реализовано | Команды `OpenOrder`, `OpenOrders`, `OpenSchedule`, переходы по ссылкам нарушений | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Models/LinkRouter.cs` |

<!-- block:DE -->

### 6.4. Оборудование цеха

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DE-01 | Таблица: инв. №, наименование, модель, статус с цветом, дата ввода, действия «Изменить/Удалить» | Реализовано частично | Колонки инв. №, наименование, модель, статус, цех, дата, расположение есть; статус — текст без цветового индикатора; колонки действий и кнопок «Изменить/Удалить» нет | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `Models/Labels.cs` |
| DE-02 | Сортировка по любому столбцу, пагинация 25/50/100, поиск по номеру/наименованию | Реализовано частично | Пагинация и поиск есть; размеры 25/50/100/200; серверной сортировки нет, DataGrid сортирует только текущую страницу | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/EquipmentViewModel.cs`; `Models/Queries.cs` |
| DE-03 | Фильтры: статус, модель, кнопка «Сбросить фильтры» | Реализовано частично | Есть поиск и статус; фильтра по модели и кнопки сброса нет | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `ViewModels/EquipmentViewModel.cs` |
| DE-04 | «Добавить оборудование»: модальная форма со всеми полями | Реализовано | Форма содержит наименование, модель, инв. №, заводской №, цех, даты, статус, производителя, расположение, гарантию, ссылку на паспорт; пустой инв. № генерируется | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/EquipmentForms.cs`; `ViewModels/EquipmentViewModel.cs` |
| DE-05 | «Изменить»: та же форма, инвентарный номер нельзя менять | Реализовано частично | Форма редактирования есть, но поле инвентарного номера доступно для изменения | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/EquipmentForms.cs`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-06 | «Удалить»: подтверждение, `DELETE`, обработка 409 | Не реализовано | В API удаление есть, в desktop нет команды и кнопки удаления; диалог подтверждения и обработка 409 в UI отсутствуют | `desktop-csharp/src/Toir.Prof.Desktop/Services/ApiClient.cs`; `ViewModels/EquipmentViewModel.cs`; `Views/EquipmentView.axaml` |
| DE-07 | Двойной клик: карточка с тремя вкладками «Основная информация / История заявок / История ТО» | Реализовано частично | Карточка открывается двойным кликом, но вкладок нет: паспорт, заявки и график показаны тремя блоками на одной странице | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-08 | История заявок оборудования | Реализовано | Таблица заявок по оборудованию с номером, статусом, типом и плановыми датами | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-09 | История ТО оборудования | Реализовано | Таблица записей графика с датой, видом ТО, статусом и бригадой | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-10 | Кнопка «Создать заявку» из карточки с предзаполненным оборудованием | Не реализовано | В карточке и ViewModel нет команды создания заявки; переход в заявки только через общий раздел | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/EquipmentDetailViewModel.cs`; `Views/EquipmentDetailView.axaml` |
| DE-11 | Кнопка «История ТО» в строке таблицы оборудования | Не реализовано | Отдельной кнопки в строке нет; история ТО доступна только внутри карточки | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentView.axaml` |
| DE-12 | Паспорт, документы и экспорт карточки | Реализовано | Ссылка на паспорт, документы оборудования, PDF/XLSX/CSV и переход к графику | `desktop-csharp/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |

<!-- block:DC -->

### 6.5. График ТО

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DC-01 | Календарь месяца/недели с отметками, клик по дате, навигация и «Сегодня» | Не реализовано | Календаря нет; есть только таблица и фильтры по датам | `desktop-csharp/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `ViewModels/ScheduleViewModel.cs` |
| DC-02 | Таблица: оборудование, вид ТО, дата, статус, бригада, действия «Изменить/Удалить/Создать заявку» | Реализовано частично | Колонки и действия «Изменить/В заявку/Отменить» есть; отдельного удаления нет, используется отмена записи | `desktop-csharp/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `ViewModels/ScheduleViewModel.cs` |
| DC-03 | Сортировка, пагинация, поиск по оборудованию | Реализовано частично | Пагинация и поиск есть; серверной сортировки нет, размер страницы фиксирован 25 | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs`; `Models/Queries.cs` |
| DC-04 | Фильтры: статус, вид ТО, период, сброс | Реализовано частично | Есть статус, период, поиск, режимы «предстоящие/просроченные» и сброс; фильтра по виду ТО нет | `desktop-csharp/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `ViewModels/ScheduleViewModel.cs` |
| DC-05 | «Добавить запись ТО»: оборудование, вид ТО, дата, бригада | Реализовано | Модальная форма с выбором активного оборудования, вида ТО, даты и бригады | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs` |
| DC-06 | «Создать заявку» из записи и открыть созданную заявку | Реализовано | После `create-request` показывается номер и выполняется переход в карточку заявки | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs` |
| DC-07 | Просроченные — красным, ближайшие 3 дня — жёлтым | Не реализовано | В таблице нет условной подсветки строк по дате; статус выводится текстом | `desktop-csharp/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `Models/Labels.cs` |
| DC-08 | Автообновление графика каждые 60 секунд | Не реализовано | Таймера и периодического обновления нет | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs` |

<!-- block:DR -->

### 6.6. Отчёты мастера

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DR-01 | Панель параметров: тип, период, цех, дополнительные фильтры, «Сформировать» | Реализовано | Тип, период, цех, формат, ID объекта и кнопка формирования; для мастера цех ограничен API | `desktop-csharp/src/Toir.Prof.Desktop/Views/ReportsView.axaml`; `ViewModels/ReportsViewModel.cs` |
| DR-02 | 4 типа отчётов: заявки, простои, материалы, выполнение графика | Реализовано | В списке 8 типов: 4 отчёта и 4 карточки (оборудование, заявка, цех, бригады) | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ReportsViewModel.cs` |
| DR-03 | Предпросмотр: таблица с сортировкой/группировкой, диаграммы для простоев и ТО | Не реализовано | Предпросмотра нет: после «Сформировать» файл сразу скачивается; таблиц, группировок и диаграмм в UI нет | `desktop-csharp/src/Toir.Prof.Desktop/Views/ReportsView.axaml`; `ViewModels/ReportsViewModel.cs` |
| DR-04 | Экспорт PDF с оформлением и Excel (XLSX) | Реализовано | Сервер формирует настоящие PDF/XLSX/CSV; desktop сохраняет файл через диалог | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/ReportsViewModel.cs`; `toir-prof-csharp/src/Toir.Api/Files.cs` |
| DR-05 | Сохранённые шаблоны параметров отчёта | Не реализовано | Списка шаблонов, сохранения и применения параметров нет | `desktop-csharp/src/Toir.Prof.Desktop/Views/ReportsView.axaml`; `ViewModels/ReportsViewModel.cs` |

### 6.7. Дополнительные экраны desktop (сверх перечня Приложения 5)

Эти экраны не входят в 52 требования выше и не учтены в итоговой статистике. Они показывают фактическую надстройку над ТЗ.

| Экран | Что реализовано | Доказательство (файл) |
|---|---|---|
| Заявки | Список с фильтрами и серверной сортировкой, создание, карточка с назначением, стартом, ожиданием материалов, завершением, закрытием, отменой, материалами и просмотром фото | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/WorkOrdersViewModel.cs`; `ViewModels/WorkOrderDetailViewModel.cs`; `Views/WorkOrdersView.axaml` |
| Материалы | Список, остатки, низкий уровень, карточка, создание и редактирование | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/MaterialsViewModel.cs`; `Views/MaterialsView.axaml` |
| Бригады | Список, создание, редактирование, назначение бригадира | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/BrigadesViewModel.cs`; `Views/BrigadesView.axaml` |
| Пользователи и цеха | Административные CRUD-экраны | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/UsersViewModel.cs`; `ViewModels/WorkshopsViewModel.cs` |
| Уведомления и аудит | Персональные уведомления, отметка прочтения, журнал аудита с фильтрами | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/NotificationsViewModel.cs`; `ViewModels/AuditViewModel.cs` |
| Настройки | Профиль, адрес API, проверка соединения, версия | `desktop-csharp/src/Toir.Prof.Desktop/ViewModels/SettingsViewModel.cs`; `Views/SettingsView.axaml` |

---

## 7. Web-клиент

<!-- block:WEB -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| WEB-01 | Верхняя панель: логотип, глобальный поиск, уведомления со счётчиком, профиль, «Обновить» | Реализовано | Поиск по заявкам, оборудованию и сотрудникам с debounce; уведомления и меню профиля; кнопка обновления дашборда | `web/src/components/layout/Topbar.tsx`; `web/src/components/layout/AppLayout.tsx` |
| WEB-02 | 6 KPI-карточек с требуемыми показателями | Реализовано | Активные заявки, всего оборудования, выполнение графика, простои, выполнено за месяц, среднее время; подсказки и тренды | `web/src/pages/dashboard/components/KpiGrid.tsx`; `web/src/pages/dashboard/DashboardPage.tsx` |
| WEB-03 | Круговая диаграмма статусов оборудования с переходом к списку | Реализовано | Клик по сектору открывает модальный список оборудования статуса и ведёт в карточку | `web/src/pages/dashboard/components/StatusDonutCard.tsx`; `EquipmentStatusModal.tsx` |
| WEB-04 | Столбчатая диаграмма «Заявки по цехам» с переходом в аналитику | Реализовано | Клик по столбцу цеха открывает аналитику с фильтром цеха | `web/src/pages/dashboard/components/WorkshopBarCard.tsx` |
| WEB-05 | Линейный график динамики за 30 дней | Реализовано | Созданные и выполненные заявки по дням, tooltip с датой и значениями | `web/src/pages/dashboard/components/DynamicsLineCard.tsx` |
| WEB-06 | Топ-5 оборудования по простоям с переходом в карточку | Реализовано | Горизонтальная диаграмма, клик ведёт на карточку оборудования | `web/src/pages/dashboard/components/DowntimeTopCard.tsx` |
| WEB-07 | Таблица «Последние заявки» (10) и кнопка «Все заявки» | Реализовано | 10 последних заявок, колонки и переход в карточку; кнопка ведёт в раздел заявок | `web/src/pages/dashboard/DashboardPage.tsx`; `components/RecentOrdersCard.tsx` |
| WEB-08 | Блок «Нарушения и просрочки» | Реализовано | Просроченные заявки, истекающие сроки, превышение межремонтного интервала; ссылки на объекты | `web/src/pages/dashboard/components/ViolationsCard.tsx`; `toir-prof-csharp/src/Toir.Api/Analytics.cs` |
| WEB-09 | Автообновление дашборда каждые 60 секунд и кнопка «Обновить» | Реализовано | `useApiQuery` с `refreshMs: 60000`; ручное обновление | `web/src/pages/dashboard/DashboardPage.tsx`; `web/src/hooks/useApiQuery.ts` |
| WEB-10 | Фильтры аналитики: период, несколько цехов, тип заявок, оборудование с автокомплитом | Реализовано | Пресеты и произвольные даты, мультивыбор цехов, типы, автокомплит оборудования | `web/src/pages/analytics/components/FilterPanel.tsx`; `pages/analytics/components/types.ts` |
| WEB-11 | «Применить», «Сохранить фильтр», «Сбросить» | Реализовано | Применение, именованные шаблоны в localStorage, применение и удаление, сброс | `web/src/pages/analytics/AnalyticsPage.tsx`; `components/FilterPanel.tsx` |
| WEB-12 | Блок 1: таблица по статусам, круги по типам и приоритетам, переход к заявкам | Реализовано | Таблица с процентом и средним временем, два круга, клик по статусу ведёт в заявки с фильтром | `web/src/pages/analytics/components/RequestsSummary.tsx` |
| WEB-13 | Блок 2: динамика простоев, топ-10, детализация | Реализовано | Линии по цехам, таблица топ-10, модальная история простоев, переход в карточку оборудования | `web/src/pages/analytics/components/DowntimeBlock.tsx` |
| WEB-14 | Блок 3: топ-10 материалов, динамика расхода, история списаний | Реализовано | Диаграмма, таблица с количеством, стоимостью и заявками; клик открывает модальную историю | `web/src/pages/analytics/components/MaterialsBlock.tsx` |
| WEB-15 | Блок 4: план/факт ТО, календарь, выполнение по цехам | Реализовано | Таблица по видам ТО, календарь с цветами, столбчатая диаграмма по цехам | `web/src/pages/analytics/components/ScheduleBlock.tsx` |
| WEB-16 | Блок 5: рейтинг бригад, звёзды, карточка, гистограмма | Реализовано | Рейтинг, звёзды, загрузка, просрочки, модальная карточка и сравнение | `web/src/pages/analytics/components/BrigadesBlock.tsx` |
| WEB-17 | Экспорт блока PNG/CSV/PDF и страницы в PDF | Реализовано | PNG через canvas, CSV через `exportToCsv`, PDF через печать блока и страницы | `web/src/pages/analytics/components/ExportMenu.tsx`; `web/src/utils/export.ts`; `pages/analytics/AnalyticsPage.tsx` |
| WEB-18 | 9 экранов и навигация | Реализовано | Вход, дашборд, аналитика, заявки, оборудование, график, справочники, отчёты, пользователи | `web/src/App.tsx`; `web/src/components/layout/Sidebar.tsx` |
| WEB-19 | Оборудование: реестр, карточка с тремя вкладками, создание заявки | Реализовано | Вкладки «Информация / История заявок / История ТО», кнопка создания заявки | `web/src/pages/equipment/EquipmentPage.tsx`; `EquipmentDetailPage.tsx` |
| WEB-20 | График ТО: календарь и создание заявки из записи | Реализовано | Месячный календарь, фильтры, создание заявки из записи | `web/src/pages/schedule/SchedulePage.tsx`; `components/CalendarMonth.tsx` |
| WEB-21 | Справочники: виды ТО, материалы, бригады | Реализовано | Три вкладки с CRUD и остатками | `web/src/pages/references/ReferencesPage.tsx` |
| WEB-22 | Отчёты: 4 типа, предпросмотр, PDF/CSV/Excel, печать, шаблоны | Реализовано | Предпросмотр, серверные PDF/XLSX и временная ссылка, CSV, печать, шаблоны параметров | `web/src/pages/reports/ReportsPage.tsx`; `components/TemplatesStrip.tsx` |
| WEB-23 | Пользователи: управление только администратором | Реализовано | Страница доступна admin, CRUD пользователей и ролей | `web/src/pages/users/UsersPage.tsx`; `web/src/App.tsx` |
| WEB-24 | Обработка 400/403/404/409/500/429 с понятными сообщениями | Реализовано частично | Общие `ErrorState` и toast есть, 429 обрабатывается с `Retry-After`; глобального текста для 500 из ТЗ и подсветки всех полей по `details` нет | `web/src/components/ui/ErrorState.tsx`; `web/src/api/client.ts`; `web/src/pages/login/LoginPage.tsx` |
| WEB-25 | WebSocket или SSE, переподключение с задержкой, индикатор соединения | Не реализовано | WebSocket/SSE в коде отсутствуют; polling есть только на дашборде, индикатора соединения и экспоненциального переподключения нет | `web/src/hooks/useApiQuery.ts`; `web/src/pages/dashboard/DashboardPage.tsx`; поиск по `web/src` не находит `WebSocket`/`EventSource` |
| WEB-26 | Адаптивность от 320 до 1920 px | Реализовано | Media queries во всех ключевых CSS; есть скриншот узкого режима | `web/src/styles/global.css`; `web/src/pages/*.css`; `docs/reports/print-check/adaptive-narrow.png` |

---

## 8. Android-клиент

<!-- block:MOB -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| MOB-01 | Нативное Android-приложение для телефонов и планшетов | Реализовано | Kotlin/XML, `MainActivity` и `RepairActivity`, без WebView | `android/app/src/main/java/com/example/toipapp/MainActivity.kt`; `RepairActivity.kt`; `AndroidManifest.xml` |
| MOB-02 | Вход и получение заявок своей бригады | Реализовано | Логин по email/паролю, выбор бригады, кэш заявок, фильтрация по бригаде | `ApiClient.kt`; `RepairRepository.kt`; `RepairActivity.kt` |
| MOB-03 | Старт и завершение работ с отчётом | Реализовано частично | Старт и завершение с отчётом есть, но изменения доступны только бригадиру: `requireWrite` требует `CrewRole.FOREMAN`; член бригады в приложении только читает | `RepairRepository.kt`; `RepairActivity.kt` |
| MOB-04 | Фотофиксация «до» и «после» с прикреплением к заявке | Реализовано | Камера через `FileProvider`, вид `BEFORE/AFTER`, загрузка на сервер, кэш и просмотр | `RepairActivity.kt`; `RepairRepository.kt`; `AndroidManifest.xml` |
| MOB-05 | Просмотр инструкций и документов оборудования | Реализовано | Документы оборудования загружаются в кэш по `/equipment/{id}/documents` и открываются как вложения | `RepairRepository.kt`; `RepairActivity.kt`; `toir-prof-csharp/src/Toir.Api/Catalogs.cs` |
| MOB-06 | Push-уведомления о новых заявках и изменениях | Не реализовано | Есть только ручная загрузка списка `/notifications` в диалог; FCM/локальных push-уведомлений нет, `POST_NOTIFICATIONS` объявлен, но канал не создаётся | `RepairActivity.kt`; `AndroidManifest.xml` |
| MOB-07 | Частичный офлайн: кэш, очередь операций, синхронизация, конфликты | Реализовано | Атомарный JSON-кэш на пользователя/сервер, durable outbox, состояния `LOCAL/WAITING/SYNCED/CONFLICT`, повтор при восстановлении сети | `RepairRepository.kt`; `ApiClient.kt`; `android/app/src/androidTest/.../ApiRepositoryInstrumentedTest.kt` |
| MOB-08 | Списание материалов в мобильном сценарии | Не реализовано | Android не вызывает списание материалов; метод `materials()` фактически читает документы оборудования, а не остатки/списания | `RepairRepository.kt`; `RepairActivity.kt`; `toir-prof-csharp/src/Toir.Api/WorkOrders.cs` |
| MOB-09 | Мобильный интерфейс: крупные кнопки, минимум действий | Реализовано | Программная компоновка с крупными кнопками, пошаговые экраны заявки, фото и завершения | `RepairActivity.kt` |
| MOB-10 | Тесты Android | Реализовано частично | Есть 2 instrumented-теста (HTTP/кэш/офлайн и UI), локальный unit-тест — заглушка `2+2`; нет набора unit-тестов на очередь, конфликты и роли | `android/app/src/androidTest/.../ApiRepositoryInstrumentedTest.kt`; `RepairUiInstrumentedTest.kt`; `android/app/src/test/.../ExampleUnitTest.kt` |

---

## 9. Unit-тесты

<!-- block:TST -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| TST-01 | 5 unit-тестов desktop: расчёт простоя, валидация заявки, стоимость материалов, AAA, изоляция | Реализовано частично | В проекте 48 тестов xUnit (37 методов) в 8 классах: ViewModel, API-клиент, сессия, настройки, отчёты. Но функций `calculateDowntimeHours`, `validateWorkOrder`, `calculateTotalMaterialCost` в desktop нет, и соответствующие 3 темы не покрыты; имена не всегда по шаблону `{Метод}_{Условие}_{Результат}` | `desktop-csharp/tests/Toir.Prof.Desktop.Tests/*.cs`; `WorkOrderDetailViewModelTests.cs`; `ReportsViewModelTests.cs` |
| TST-02 | Автотесты backend | Реализовано | 34 атрибута `[Fact]/[Theory]`, фактический прогон 08.12.2026 — 54 успешных теста; покрыты RBAC, жизненный цикл, склад, аудит, экспорт, 429, 72 маршрута | `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs`; `toir-prof-csharp/docs/test-results.json` |
| TST-03 | Автотесты web | Реализовано | 13 test-файлов Vitest: клиент, mock-бизнес-логика, auth, таблицы, формы, экспорт, утилиты | `web/src/**/*.test.ts(x)`; `web/package.json`; `web/vite.config.ts` |
| TST-04 | Автотесты Android | Реализовано частично | 2 instrumented-теста и заглушка вместо локального unit-теста; покрытие очереди/конфликтов/ролей неполное | `android/app/src/androidTest`; `android/app/src/test` |
| TST-05 | Тесты интегрированы в сборку и запускаются без внешней настройки | Реализовано | `dotnet test`, `npm test`, Gradle test tasks; desktop-тесты используют фейки без сети | `desktop-csharp/tests/Toir.Prof.Desktop.Tests/Toir.Prof.Desktop.Tests.csproj`; `web/package.json`; `android/app/build.gradle.kts` |

---

## 10. Диаграммы и документация

<!-- block:DOC -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DOC-01 | `docs/diagrams/`: Use Case, Activity, Class в PNG/SVG и исходниках, с описанием | Не реализовано | Папки `docs/diagrams/` нет; единственный `.puml` — `windows/docs/diagrams/repair.puml` для старого Rust-клиента, это не требуемый комплект трёх диаграмм | `docs/` (нет `diagrams`); `windows/docs/diagrams/repair.puml` |
| DOC-02 | OpenAPI на все endpoint'ы и Swagger UI | Реализовано | `openapi.json` содержит 54 пути; тест сверяет 72 бизнес-операции; Swagger UI на `/docs`, спецификация на `/openapi.json` | `toir-prof-csharp/docs/openapi.json`; `toir-prof-csharp/src/Toir.Api/Program.cs`; `BackendTests.cs` |
| DOC-03 | Postman-коллекция | Реализовано | Коллекция и окружение лежат в `api/postman` | `toir-prof-csharp/api/postman/TOIR.postman_collection.json`; `local.postman_environment.json` |
| DOC-04 | Инструкция по развёртыванию на 8–10 страниц | Реализовано частично | Есть README, `SWITCH-FROM-PYTHON.md`, Docker Compose, PowerShell/sh-скрипты; отдельного формального документа на 8–10 страниц нет | `README.md`; `toir-prof-csharp/README.md`; `toir-prof-csharp/docs/SWITCH-FROM-PYTHON.md`; `toir-prof-csharp/scripts/` |
| DOC-05 | Руководство пользователя для каждой роли | Реализовано частично | Есть один общий `РУКОВОДСТВО.md` на 66 строк (запуск, Android, Windows, сайт); отдельных руководств для мастера, бригады, инженера, руководителя, администратора нет | `РУКОВОДСТВО.md`; `docs/README.md` |
| DOC-06 | Презентация 12–15 слайдов | Не реализовано | Файлов презентации в репозитории нет | поиск `*.ppt*`, `*презент*`, `*presentation*` не дал результатов |

---

## 11. Безопасность, NFR и интеграции

<!-- block:SEC -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| SEC-01 | Email + пароль, хеширование, минимум 8 символов и сложность | Реализовано частично | Argon2id, минимум 8 символов; проверки сложности (заглавные, цифры, спецсимволы) нет | `toir-prof-csharp/src/Toir.Api/Security.cs`; `toir-prof-csharp/src/Toir.Api/People.cs` |
| SEC-02 | JWT 1 час, refresh 7 дней, ротация и отзыв | Реализовано | Access 1 час, refresh 7 дней, хеш refresh в `auth_sessions`, ротация, logout отзывает сессию | `toir-prof-csharp/src/Toir.Api/Security.cs`; `People.cs`; `BackendTests.cs` |
| SEC-03 | RBAC: мастер — свой цех, член бригады — своя бригада, инженер без списания, руководитель видит всё | Реализовано | Скоупы в `Domain`; проверки ролей в endpoint'ах; тесты на 403/404 и запрет списания инженеру | `toir-prof-csharp/src/Toir.Api/Domain.cs`; `BackendTests.cs` |
| SEC-04 | HTTPS в реальной среде | Реализовано частично | Локально допускается HTTP; принудительного HTTPS-редиректа, HSTS и настройки сертификатов в приложении нет, предполагается внешний reverse proxy | `toir-prof-csharp/src/Toir.Api/Program.cs`; `toir-prof-csharp/docs/VERIFICATION.md` |
| SEC-05 | Пароли и токены не хранятся и не передаются в открытом виде | Реализовано | Пароли только в Argon2id-хеше; refresh хранится хешем; `password_hash` исключён из аудита; токены не логируются | `Security.cs`; `triggers.sql`; `docs/VERIFICATION.md` |
| SEC-06 | Логирование всех операций для аудита | Реализовано | Триггеры аудита на 9 таблиц, запись логина, API `/audit` | `triggers.sql`; `People.cs`; `BackendTests.cs` |
| SEC-07 | Защита от SQL-инъекций | Реализовано | Параметризованные запросы через `Db`/Npgsql; конкатенация только для имён таблиц аудита из фиксированного массива | `toir-prof-csharp/src/Toir.Api/Infrastructure.cs`; `triggers.sql` |
| SEC-08 | Защита от XSS | Реализовано | React экранирует вывод; `dangerouslySetInnerHTML`/`innerHTML` в web не используются | `web/src` (поиск не находит `dangerouslySetInnerHTML`); `web/src/components/ui` |
| SEC-09 | Защита от CSRF для web | Не применимо | Аутентификация Bearer-токеном в заголовке `Authorization`, cookie-сессий нет; классический CSRF неприменим. Остаётся риск XSS-кражи токена из localStorage, но это другая угроза | `web/src/api/token.ts`; `web/src/api/client.ts`; `toir-prof-csharp/src/Toir.Api/Program.cs` |
| SEC-10 | Rate limiting 100 запросов/мин | Реализовано | Глобально 100/мин на пользователя или IP, вход/refresh — 10/мин на IP, ответ 429 с `Retry-After` | `toir-prof-csharp/src/Toir.Api/Program.cs`; `BackendTests.cs` |
| SEC-11 | Интеграция с 1С (заглушка) и журнал | Реализовано | `POST /integrations/1c/sync` — явная заглушка без внешней отправки, пишет `integration_log` | `toir-prof-csharp/src/Toir.Api/People.cs`; `schema.sql`; `docs/INTEGRATION.md` |
| SEC-12 | Импорт и экспорт CSV/Excel | Реализовано частично | Экспорт PDF/CSV/XLSX полноценный; импорт CSV/XLSX есть только в API, в web/desktop UI кнопки импорта нет | `toir-prof-csharp/src/Toir.Api/Files.cs`; `web/src`; `desktop-csharp/src` |
| SEC-13 | Масштабируемость: 10 000 единиц оборудования и 100 одновременных пользователей | Реализовано | Нагрузочная проверка: 10 000 строк, 100 пользователей, 100 одновременных GET, 100/100 HTTP 200, p95 ≈ 194 мс; это короткая серия по одному маршруту | `toir-prof-csharp/docs/load-results.json`; `docs/VERIFICATION.md` |
| SEC-14 | Адаптивность: web 320–1920 px, desktop от 1366×768 | Реализовано | Media queries web и скриншот 320 px; desktop `MinWidth=1120`, `MinHeight=700`, окно 1320×840 | `web/src/**/*.css`; `docs/reports/print-check/adaptive-narrow.png`; `desktop-csharp/.../MainWindow.axaml` |

---

## 12. Клиенты: фактическое состояние подключения

Раздел фиксирует состояние на 08.12.2026 после завершения миграции web и Android на C#-backend. Проверялось фактическое содержимое рабочего каталога, а не HEAD.

| Клиент | Что проверено | Фактическое состояние | Доказательство (файл) |
|---|---|---|---|
| Web | Режим API, proxy, маршруты, тесты | В dev и production используется реальный HTTP; mock включается только при `MODE === 'test'`. Base URL по умолчанию `/api/v1`, Vite proxy по умолчанию ведёт на `http://127.0.0.1:5188` (C#). Python подключается через `VITE_PROXY_TARGET=http://127.0.0.1:8000`. `start.ps1` при `-WithCSharp` выставляет proxy на 5188, без флага — на 8000. `npm test` — 76/76, `npm run build` — успешно | `web/src/api/client.ts`; `web/vite.config.ts`; `web/.env.example`; `scripts/start.ps1`; `web/README.md` |
| Desktop | Base URL, экраны, API-клиент | `AppSettings.DefaultBaseUrl = http://127.0.0.1:8000/api/v1` — это осознанный дефолт для Python-стенда. Адрес переопределяется `TOIR_API_URL` или на экране входа; `start.ps1 -WithCSharp -Desktop` выставляет `TOIR_API_URL=http://127.0.0.1:5188/api/v1`. Живой прогон desktop против C# API — 16/16, вход в UI выполнен | `desktop-csharp/src/Toir.Prof.Desktop/Services/AppSettings.cs`; `scripts/start.ps1`; `desktop-csharp/README.md` |
| Android | Endpoint по умолчанию, используемые пути, офлайн | По умолчанию `http://10.0.2.2:5188/api/v1` (C#), адрес можно изменить при входе. Использует `/auth/login`, `/auth/refresh`, `/brigades`, `/work-orders`, `/equipment/{id}/documents`, `/notifications`, `/work-orders/{id}/photos`. `testDebugUnitTest`, `lintDebug` (0 ошибок) и `assembleDebug` проходят; APK 6 313 499 байт | `android/app/src/main/java/com/example/toipapp/MainActivity.kt`; `ApiClient.kt`; `RepairRepository.kt`; `android/README.md` |
| C# backend | Порты, совместимость, тесты | API на 5188, PostgreSQL на 55432, отдельная БД `toir_csharp`. 72 бизнес-операции, 54 пути OpenAPI; `dotnet test` — 54/54. `GET /equipment/{id}/documents` теперь первым элементом отдаёт сформированный паспорт оборудования, как Python-версия | `toir-prof-csharp/src/Toir.Api/*.cs`; `toir-prof-csharp/src/Toir.Api/Catalogs.cs`; `toir-prof-csharp/tests/Toir.Tests/BackendTests.cs`; `toir-prof-csharp/docs/openapi.json` |
| Скрипты запуска | `start/stop/status` и state-файл | Поддерживают C#-режим, старый формат state (`webMock`/`webReal`, PID числом) и корневой каталог. Полный `start.ps1 -WithCSharp` проверен: PostgreSQL, `toir_csharp`, demo-данные, Python API 8000, C# API 5188, web 5173 | `scripts/common.ps1`; `scripts/start.ps1`; `scripts/stop.ps1`; `scripts/status.ps1` |

### 12.1. Живые проверки 08.12.2026

| Проверка | Результат |
|---|---|
| Web → Vite dev proxy → C# API | Вход `admin@toir-prof.ru` через `http://127.0.0.1:5173/api/v1/auth/login` вернул C#-токен (320 символов) и роль `admin` |
| Web: функциональные сценарии | Вход, refresh с ротацией, `/auth/me`, оборудование и сводка, заявки и карточка, дашборд и нарушения, 7 аналитических срезов, поиск, уведомления, справочники, экспорт (бинарный файл совпал по размеру), полный цикл заявки — успешно |
| Web: production preview | `serve.mjs` отдаёт SPA (200), вход и `/auth/me` через preview-proxy — 200 |
| Desktop → C# API | 16/16 проверок: вход, дашборд, список и карточка заявки, полный цикл, материалы, фото (upload через API + list/download клиентом), CSV, refresh после 401, logout |
| Desktop UI | Автоматический вход `admin@toir-prof.ru` через UI Automation, дашборд с реальными данными; скриншоты в `C:\Windows\Temp\opencode\desktop-login.png`, `desktop-after-login.png` |
| Android → C# API | Вход, `/brigades` для бригадира и рядового, список/детали заявок, документы, фото, полный цикл `create → assign → start → complete → повтор с тем же Idempotency-Key → close` — успешно |
| Android сборка | `testDebugUnitTest` — 1/1, `lintDebug` — 0 ошибок, `assembleDebug` — APK 6 313 499 байт |
| Полный стек | `start.ps1 -WithCSharp`: Python API 8000, C# API 5188, web 5173, PostgreSQL 55432 — все health/страницы отвечают 200 |
| Python-режим | `start.ps1` без флага: Python API 8000 и web 5173 подняты, вход через прокси `5173/api/v1/auth/login` вернул Python-токен (297 символов), `/health` — 200. Python-стенд после правок скриптов и прокси работает |

**Вывод по клиентам:** web и Android по умолчанию работают с C#-API `:5188`; desktop по умолчанию оставлен на Python `:8000` для совместимости и переключается на C# через `TOIR_API_URL` или `start.ps1 -WithCSharp -Desktop`. Все три клиента проверены живыми запросами против C# API; отдельно проверен Python-режим `start.ps1` (API 8000 + web 5173). E2E-разрыв, зафиксированный в предыдущей версии чек-листа, закрыт.

---

## 13. Что осталось сделать

### 13.1. Приоритет P0 — блокирует приёмку по ТЗ

| № | Задача | Что закрывает | Критерий готовности |
|---|---|---|---|
| P0-1 | Реализовать автоблокировку desktop через 15 секунд бездействия с запросом пароля | DT-15 | Через 15 секунд без ввода открывается окно блокировки; неверный пароль не разблокирует; сессия сохраняется |
| P0-2 | Добавить автообновление дашборда и графика ТО раз в 60 секунд | DD-05, DC-08 | Данные обновляются без действий пользователя; таймер останавливается при уходе со страницы |
| P0-3 | Реализовать «Запомнить меня» и заглушку «Восстановить пароль» в desktop | DL-04, DL-05 | Токен сохраняется и восстанавливает сессию после перезапуска; кнопка показывает модальное сообщение |
| P0-4 | Согласовать права мастера на оборудование и добавить UI-действия: изменение, удаление, «История ТО», вкладки карточки, создание заявки | DE-01, DE-05, DE-06, DE-07, DE-10, DE-11 | Мастер в своём цехе может выполнить сценарий из Приложения 5; API и UI используют одну матрицу прав |
| P0-5 | Добавить предпросмотр отчётов desktop с таблицами, сортировкой, группировкой и диаграммами, а также шаблоны параметров | DR-03, DR-05 | После «Сформировать» отчёт виден в окне; шаблон сохраняется и применяется |
| P0-6 | Добавить на дашборд desktop таблицу «Заявки в работе» и блок «Предстоящие ТО» | DD-02, DD-03 | 10 активных заявок с бригадой и датой начала; 5–7 ближайших ТО с просрочкой красным |

### 13.2. Приоритет P1 — заметные расхождения и качество

| № | Задача | Что закрывает | Критерий готовности |
|---|---|---|---|
| P1-1 | Реализовать WebSocket/SSE или явный polling критических экранов с индикатором соединения и переподключением | WEB-25 | Изменения статусов приходят без перезагрузки; при обрыве виден статус и идёт backoff |
| P1-2 | Добавить UML-диаграммы Use Case, Activity, Class в `docs/diagrams/` с исходниками и описанием | DOC-01 | Три диаграммы в PNG/SVG и редактируемых файлах; описание и обоснование |
| P1-3 | Подготовить презентацию 12–15 слайдов | DOC-06 | Файл презентации в репозитории, покрывает архитектуру, БД, API, клиентов, RBAC, тесты, демо |
| P1-4 | Подготовить инструкцию по развёртыванию 8–10 страниц и руководства по ролям | DOC-04, DOC-05 | Отдельные документы для мастера, бригады, инженера, руководителя, администратора |
| P1-5 | Добавить desktop-тесты на простой, валидацию заявки и стоимость материалов | TST-01 | 5+ тестов по заданным функциям, имена по шаблону, AAA, без сети |
| P1-6 | Реализовать push-уведомления Android и разрешить члену бригады старт/завершение | MOB-03, MOB-06 | Член бригады может менять статус своей заявки; push приходит при назначении |
| P1-7 | Добавить списание материалов в Android | MOB-08 | Бригадир выбирает материал и количество, остаток проверяется сервером |
| P1-8 | Довести обработку ошибок web до требований ТЗ | WEB-24 | Отдельный текст для 500, подсветка полей по `details`, обработка 403/409 |
| P1-9 | Добавить импорт CSV/XLSX в web или desktop | SEC-12 | Пользователь выбирает файл, видит построчные ошибки, импорт откатывается при ошибке |
| P1-10 | Усилить парольную политику и включить HTTPS-редирект/HSTS для боевой среды | SEC-01, SEC-04 | Проверка сложности; HTTPS обязателен вне localhost |

### 13.3. Приоритет P2 — полнота данных и развитие

| № | Задача | Что закрывает | Критерий готовности |
|---|---|---|---|
| P2-1 | Дополнить состав бригад до 4/5/4 человек и заполнить поставщиков материалов | A6-04, DB-11 | Сид соответствует Приложению 6 по составу и справочникам |
| P2-2 | Добавить учёт периодичности ТО в моточасах/наработке | A6-06, DB-05 | Поля наработки и расчёт следующей даты по ним |
| P2-3 | Добавить отдельные должности «главный инженер» и «начальник РМС» или явное отображение должности | A6-05 | Должность хранится отдельно от системной роли |
| P2-4 | Зафиксировать в руководстве разницу дефолтных адресов: web/Android — C# `:5188`, desktop — Python `:8000` с переключением через `TOIR_API_URL` | Раздел 12 | README и руководство явно описывают оба режима и флаг `-WithCSharp -Desktop` |
| P2-5 | Довести Android-тесты до unit-покрытия очереди, конфликтов и ролей | MOB-10, TST-04 | Тесты запускаются локально и покрывают ключевые ветки |

---

## 14. Расхождения документа и реализации

| № | Расхождение | Что говорит документ | Что в коде | Риск |
|---|---|---|---|---|
| R1 | Права мастера на оборудование | Приложение 5: мастер получает полный доступ к управлению оборудованием своего цеха: добавление, редактирование, удаление | Desktop `CanManage` = admin/engineer; API-матрица также admin/engineer. Мастер не может добавить, изменить или удалить оборудование; в UI нет удаления и создания заявки из карточки | **Высокий:** основной пользователь desktop не выполняет сценарий Приложения 5 |
| R2 | Автоблокировка и автообновление desktop | Приложение 5: блокировка через 15 секунд бездействия; дашборд и график обновляются каждые 60 секунд | Таймеров нет; обновление только вручную | **Высокий:** прямые проверяемые пункты приёмки не выполняются |
| R3 | Подключение клиентов к C# | Проект содержит C#-backend и заявляет drop-in совместимость | Web и Android по умолчанию переключены на C# `:5188`; desktop по умолчанию использует Python `:8000` и переключается через `TOIR_API_URL` или `start.ps1 -WithCSharp -Desktop`. Живые E2E-прогоны всех трёх клиентов против C# API выполнены 08.12.2026 | **Низкий:** дефолт desktop осознан для Python-стенда; E2E с C# подтверждён |
| R4 | Полнота экранов desktop | Приложение 5: 8 основных экранов, включая дашборд с активными заявками и предстоящими ТО, карточку с тремя вкладками, отчёты с предпросмотром и шаблонами | В меню 12 маршрутов, но дашборд без активных заявок и предстоящих ТО, карточка без вкладок, отчёты без предпросмотра и шаблонов, календаря ТО нет | **Высокий:** визуальная приёмка экранов не пройдёт |
| R5 | Web real-time | Приложение 5: WebSocket/SSE, обновление глобального состояния, toast, переподключение с backoff, индикатор соединения; polling 30–60 с как резерв | WebSocket/SSE и индикатора соединения нет; polling только у дашборда, 60 с | **Высокий:** требование реального времени не выполнено |
| R6 | Количество экранов desktop | Приложение 5: «восемь основных экранов», но детально описаны только пять: авторизация, дашборд, оборудование, график, отчёты | Реализовано 12 маршрутов, включая заявки, материалы, бригады, пользователей, цеха, уведомления, аудит, настройки | Средний: неясно, что именно считать обязательным комплектом |
| R7 | Количество unit-тестов | Раздел unit-тестов требует 5 тестов; раздел презентации говорит о 3 тестах | В desktop 48 тестов (37 методов), но не по заданным функциям; backend 54 теста | Средний: формально тестов больше, по существу заданные функции не покрыты |
| R8 | «Запомнить меня» в web | README и UI: чекбокс «Запомнить меня» | Флаг пишется в localStorage, но токены всегда хранятся в localStorage независимо от флага; поведение входа не меняется | Низкий/средний: функция выглядит реализованной, но не влияет на сессию |
| R9 | Периодичность ТО | Приложение 5: периодичность в днях или моточасах | Только `period_days`; моточасов нет | Средний: часть нормативной модели не поддержана |
| R10 | Состав бригад | Приложение 6: бригады 4/5/4 человека | В сиде 2/1/1 членов бригад | Низкий: демонстрационные данные неполные |
| R11 | Документация | Приложение 5: диаграммы в `docs/diagrams/`, презентация, руководство по развёртыванию, руководства по ролям | Папки диаграмм и презентации нет; есть общий `РУКОВОДСТВО.md` и README | **Высокий:** отдельный крупный блок приёмки не закрыт |

Отдельно подтверждено: инженер не списывает материалы (RBAC и тест); отмена заявки после фактического начала блокируется триггером и тестом.

### 14.1. Пять самых рискованных расхождений

1. **R1 — мастер не может управлять оборудованием своего цеха.** Это ломает главный сценарий desktop-клиента и противоречит и Приложению 5, и описанию роли мастера в Приложении 6.
2. **R2 — нет 15-секундной автоблокировки и 60-секундного автообновления.** Эти пункты прямо названы в ТЗ и легко проверяются на демонстрации.
3. **R3 — дефолтные backend'ы различаются.** Web и Android по умолчанию используют C# `:5188`, desktop — Python `:8000`; это зафиксировано как осознанная совместимость, E2E с C# проверен.
4. **R4 — ключевые экраны desktop неполные.** Нет активных заявок и предстоящих ТО на дашборде, вкладок и создания заявки в карточке оборудования, предпросмотра и шаблонов отчётов, календаря ТО.
5. **R5 — web не поддерживает real-time.** Нет WebSocket/SSE, индикатора соединения и переподключения; polling есть только на дашборде.

---

## 15. Итоговая оценка

- **База данных и API** — сильная часть решения: схема, ограничения, триггеры, функции, процедура, RBAC, транзакции, аудит, экспорт и импорт закрыты почти полностью.
- **Desktop** — функционально насыщенный, но не соответствует ряду обязательных экранных требований; основные риски приёмки сосредоточены здесь.
- **Web** — наиболее полный клиент по экранам и аналитике; главный пробел — real-time и обработка ошибок.
- **Android** — хороший офлайн-механизм и фотофиксация; нет push, списания материалов и права члена бригады менять статус.
- **Документация** — API описано хорошо, но UML-диаграммы, презентация и формальные руководства отсутствуют.
- **Проверка на живом C# API** — web (76 тестов, build, dev/preview), desktop (48 тестов, 16 живых сценариев, вход в UI) и Android (unit/lint/APK, контрактный цикл) прошли 08.12.2026; полный стек `start.ps1 -WithCSharp` поднимается и обслуживает web через прокси на C#.

Для приёмки в первую очередь нужно закрыть P0-1…P0-6, затем P1-1…P1-5. Остальные пункты важны для полноты, но не блокируют базовую демонстрацию.

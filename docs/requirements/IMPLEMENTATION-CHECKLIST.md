# Чек-лист реализации требований ТЗ «ТОиР-Проф»

**Дата аудита:** 08.12.2026  
**Объект:** Приложение 5 «Тематический сценарий» и Приложение 6 «Описание предметной области»  
**Проверяемый репозиторий:** `C:\Users\666\Downloads\vibecode\toir-prof`  
**Что проверялось:** C#-backend (`backend/`), SQL-схема и сиды, Avalonia-desktop (`desktop/`), web (`web/`), Android (`android/`), тесты и документация.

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
- Тесты запущены 08.12.2026 на рабочем каталоге: backend — 77/77 (`TEST_DATABASE_URL` на `toir_test_csharp`), desktop — 114/114, web — 110/110 в 16 файлах, Android — 26/26 JVM unit-тестов в 4 классах; всего 327 автотестов. Lint Android — 0 ошибок, `assembleDebug` — успешно, instrumented-тесты компилируются.
- Дополнительно выполнены живые прогоны против C# API на `127.0.0.1:5188`: web через Vite-прокси, desktop (16 сценариев и вход в UI), Android-контракт (полный жизненный цикл заявки, фото, документы, refresh/logout). Полный стек поднят через `scripts/start.ps1 -WithCSharp`.
- Клиенты оценены по фактическому содержимому рабочего каталога после завершения миграции на C#-backend: web, Android и desktop работают с C# API `127.0.0.1:5188`; Python- и Rust-реализации остаются только в архиве.
- Состояние зафиксировано 08.12.2026 по рабочему каталогу после закрытия выявленных пробелов; проверялись фактические файлы и повторный прогон тестов.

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

Всего выделено **163 проверяемых требования**: **161 реализовано**, **1 реализовано частично**, **0 не реализовано**, **1 не применимо**.

Ключевые выводы:

- **Ядро системы (БД и API) закрыто полностью.** 39 из 39 требований БД и API реализованы: схема, ограничения, триггеры, функции, процедура, RBAC, SSE, аудит, экспорт/импорт и предпросмотр отчётов.
- **Desktop закрыт на 52 из 52.** Реализованы автоблокировка через 15 секунд, автообновление дашборда и графика раз в 60 секунд, «Запомнить меня» через DPAPI, восстановление пароля, toast, breadcrumbs, черновики и очередь операций, календарь ТО, предпросмотр и шаблоны отчётов, вкладки и действия карточки оборудования.
- **Web закрыт на 26 из 26.** Добавлены SSE с индикатором соединения и переподключением, единая обработка ошибок 400–5xx и импорт CSV/XLSX.
- **Android — 9 из 10.** Локальные уведомления, WorkManager и списание материалов реализованы; серверный FCM-push остаётся внешней зависимостью (нужен Firebase-проект и `google-services.json`).
- **Диаграммы, руководства и презентация готовы:** `docs/diagrams/`, `docs/USER-GUIDE.*`, `docs/DEPLOYMENT.*`, `docs/presentation/`.
- **Все клиенты работают с C# API `:5188`.** Python- и Rust-реализации остаются только в архиве.

### 2.1. Сводная таблица по блокам ТЗ

| Блок ТЗ | Требований | Реализовано | Частично | Не реализовано | Не применимо |
|---|---:|---:|---:|---:|---:|
| Приложение 6: предприятие, данные, сценарии | 11 | 11 | 0 | 0 | 0 |
| База данных | 21 | 21 | 0 | 0 | 0 |
| REST API | 18 | 18 | 0 | 0 | 0 |
| Desktop-клиент | 52 | 52 | 0 | 0 | 0 |
| Web-клиент | 26 | 26 | 0 | 0 | 0 |
| Android-клиент | 10 | 9 | 1 | 0 | 0 |
| Unit-тесты | 5 | 5 | 0 | 0 | 0 |
| Диаграммы и документация | 6 | 6 | 0 | 0 | 0 |
| Безопасность, NFR, интеграции | 14 | 13 | 0 | 0 | 1 |
| **Итого** | **163** | **161** | **1** | **0** | **1** |

---

## 3. Приложение 6: предметная область, данные и сценарии

<!-- block:A6 -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| A6-01 | Три производственных цеха: МСЦ, СТЦ, ЭТЦ; закреплённые бригады и оборудование | Реализовано | В сидах есть `WS-1`…`WS-3` с названиями цехов, бригады `BR-1`…`BR-3` привязаны к цехам, оборудование распределено по цехам | `backend/sql/seed.sql`; `backend/sql/schema.sql` |
| A6-02 | 15 единиц оборудования `EQ-001`…`EQ-015` с моделями и датами | Реализовано | В сиде ровно 15 единиц; инвентарные номера уникальны, модели и даты заполнены; API отдаёт их с учётом скоупа | `backend/sql/seed.sql`; `backend/src/Toir.Api/Catalogs.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| A6-03 | Паспорт оборудования: производитель, гарантия, ссылка на техпаспорт, даты, расположение, история статусов | Реализовано | Поля есть в `equipment`; история изменений пишется триггером в `audit_log`; карточка desktop показывает паспорт, простой, историю и документы | `backend/sql/schema.sql`; `backend/sql/triggers.sql`; `desktop/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml` |
| A6-04 | Три ремонтные бригады с кодом, специализацией, цехом, бригадиром и составом | Реализовано | В сиде три бригады `BR-1`/`BR-2`/`BR-3` с кодом, специализацией, цехом и бригадиром; состав 4/5/4 человека, всего 13 членов бригад; назначения идемпотентны | `backend/sql/seed.sql`; `backend/src/Toir.Api/Bootstrap.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| A6-05 | Персонал и роли: главный инженер, начальник РМС, инженер, мастер, бригадир, член бригады | Реализовано | 21 пользователь: admin, 2 manager (главный инженер и начальник РМС), 2 инженера, 3 мастера, 13 членов бригад; должность хранится отдельно в `users.position`, телефоны уникальны | `backend/sql/seed.sql`; `backend/sql/schema.sql`; `backend/src/Toir.Api/People.cs` |
| A6-06 | Виды ТО `TO-1`…`TO-4`, `TP`, `KR` с периодичностью, длительностью и признаком остановки | Реализовано | 6 видов ТО и нормы длительности; периодичность задаётся в днях (`period_days`) или моточасах (`period_hours`), наработка оборудования — `running_hours`; следующая дата считается по приоритету дней, затем по среднесуточной наработке | `backend/sql/seed.sql`; `backend/sql/schema.sql`; `backend/sql/functions.sql`; `backend/docs/DATABASE.md` |
| A6-07 | Материалы `M-001`…`M-010`: остаток, минимум, единица, место хранения, цена | Реализовано | 10 материалов заведены; остатки, минимумы, места и цены заполнены; есть проверка остатка и низкого уровня | `backend/sql/seed.sql`; `backend/sql/triggers.sql`; `backend/src/Toir.Api/Analytics.cs` |
| A6-08 | График плановых ТО на 2027 год (фрагмент из Приложения 6) | Реализовано | В сиде 18 записей `SCH-001`…`SCH-018`, включая все даты фрагмента; для записей назначены бригады | `backend/sql/seed.sql`; `backend/sql/schema.sql` |
| A6-09 | Сценарий аварийной заявки: создание, назначение, старт, завершение, приёмка | Реализовано | Полный жизненный цикл реализован в API, desktop-карточке и Android; покрыт тестами, включая отмену после старта и списание материалов | `backend/src/Toir.Api/WorkOrders.cs`; `desktop/src/Toir.Prof.Desktop/ViewModels/WorkOrderDetailViewModel.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| A6-10 | Сценарий планового ТО: запись графика → заявка → выполнение → следующая дата | Реализовано | Есть `POST /maintenance-schedule/{id}/create-request`, перенос бригады и расчёт следующей даты после завершения | `backend/src/Toir.Api/Schedules.cs`; `backend/sql/functions.sql`; `backend/tests/Toir.Tests/BackendTests.cs` |
| A6-11 | Сценарий руководителя: аналитика по всем цехам и экспорт отчёта | Реализовано | Web-аналитика и отчёты работают по всем цехам, есть PDF, CSV, XLSX и временные ссылки; desktop-отчёты получили предпросмотр, диаграммы и шаблоны параметров | `web/src/pages/analytics/AnalyticsPage.tsx`; `desktop/src/Toir.Prof.Desktop/ViewModels/ReportsViewModel.cs`; `backend/src/Toir.Api/Files.cs` |

---

## 4. База данных

<!-- block:DB -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DB-01 | Реляционная схема в 3НФ, первичные и внешние ключи, явные правила удаления | Реализовано | 12 основных таблиц и служебные таблицы; первичные ключи, `REFERENCES`, `ON DELETE RESTRICT/CASCADE`, индексы | `backend/sql/schema.sql` |
| DB-02 | Пользователи: уникальные email и телефон, хеш пароля, роль, цех мастера, бригада исполнителя, активность | Реализовано | `users.email UNIQUE`, `users.phone UNIQUE`, `password_hash`, `role`, `workshop_id`, `brigade_id`, `active`; CHECK на обязательные привязки | `backend/sql/schema.sql`; `backend/src/Toir.Api/Security.cs` |
| DB-03 | Оборудование: уникальный инвентарный номер, характеристики, цех, статус, даты, автор изменений | Реализовано | `inventory_number UNIQUE`, `status CHECK`, `commissioned_on`, `started_on`, `decommissioned_on`, `manufacturer`, `warranty_until`, `passport_url`, `created_by/updated_by`, мягкое удаление | `backend/sql/schema.sql` |
| DB-04 | История изменения статуса оборудования для расчёта простоев | Реализовано | Изменения `equipment` пишутся в `audit_log` триггером; простой считается по фактическим интервалам заявок | `backend/sql/triggers.sql`; `backend/sql/functions.sql` |
| DB-05 | Виды ТО: периодичность в днях или моточасах, длительность, требование остановки | Реализовано | Периодичность поддерживается в днях (`period_days`) и моточасах (`period_hours`); наработка оборудования — `equipment.running_hours`; длительность и `requires_stop` есть, индивидуальные нормы — в `maintenance_norms` | `backend/sql/schema.sql`; `backend/sql/003_maintenance_hours.sql`; `backend/sql/004_next_maintenance_hours.sql`; `backend/docs/DATABASE.md` |
| DB-06 | График ТО: оборудование, вид ТО, плановая дата, бригада, статусы, уникальность | Реализовано | `schedules` с `UNIQUE(equipment_id, maintenance_type_id, planned_date)`; статусы `planned/assigned/in_progress/completed/cancelled`; «просрочено» вычисляется по дате | `backend/sql/schema.sql`; `backend/src/Toir.Api/Schedules.cs` |
| DB-07 | Заявка: уникальный номер, тип, приоритет, описание, причина, оборудование, автор, бригада | Реализовано | Номер `Z-YYYY-NNNNNN` из последовательности; CHECK на тип, приоритет, длину описания, обязательную причину аварийной заявки | `backend/sql/schema.sql` |
| DB-08 | Жизненный цикл заявки: создана → назначена → в работе → ожидает материалов → выполнена → закрыта / отменена | Реализовано | Статусы и переходы закреплены CHECK и триггером `order_guard`; запрещены переходы через стадии | `backend/sql/schema.sql`; `backend/sql/triggers.sql` |
| DB-09 | Проверка дат заявки: план/факт начала и окончания, дата создания | Реализовано | CHECK на `planned_end > planned_start`, `planned_start >= created_at`, `actual_start >= created_at`, `actual_end > actual_start`; отдельный триггер дат | `backend/sql/schema.sql`; `backend/sql/triggers.sql` |
| DB-10 | Бригады: уникальный код, специализация, цех, контроль пересечения заявок | Реализовано | `code UNIQUE`; `EXCLUDE USING gist` по интервалам заявок одной бригады; API возвращает 409 | `backend/sql/schema.sql`; `backend/tests/Toir.Tests/BackendTests.cs` |
| DB-11 | Материалы: код, единица, остаток, минимум, место, цена, поставщик | Реализовано | Все поля есть; остаток и минимум с CHECK; поставщик хранится, но в сиде не заполнен | `backend/sql/schema.sql`; `backend/sql/seed.sql` |
| DB-12 | Списание материалов только по заявке, проверка остатка, историческая цена | Реализовано | `material_usages` с `unit_price`; триггер проверяет статус заявки и остаток, уменьшает склад; уникальность пара «заявка-материал» | `backend/sql/schema.sql`; `backend/sql/triggers.sql` |
| DB-13 | Журнал аудита: кто, что, когда, старые и новые значения, IP | Реализовано | `audit_log`; триггеры на 9 таблиц, отдельная запись входа; хеш пароля исключён из снимков | `backend/sql/schema.sql`; `backend/sql/triggers.sql`; `backend/src/Toir.Api/People.cs` |
| DB-14 | Уникальность инвентарных номеров, номеров заявок, email и телефонов | Реализовано | `UNIQUE` на `equipment.inventory_number`, `work_orders.number`, `users.email`, `users.phone`; номер заявки генерируется последовательностью | `backend/sql/schema.sql` |
| DB-15 | Допустимые значения статусов, приоритетов, типов | Реализовано | CHECK на статусы оборудования, заявок и графика, приоритеты, типы заявок | `backend/sql/schema.sql` |
| DB-16 | Каскадные правила: запрет удаления оборудования со связями, каскад списаний, деактивация пользователя | Реализовано | `ON DELETE RESTRICT` для оборудования, `ON DELETE CASCADE` для `material_usages`, пользователь не удаляется физически, а деактивируется | `backend/sql/schema.sql`; `backend/src/Toir.Api/People.cs` |
| DB-17 | Запрет отмены заявки после фактического начала работ | Реализовано | Триггер `order_guard` блокирует `cancelled` при заполненном `actual_start`; тест подтверждает | `backend/sql/triggers.sql`; `backend/tests/Toir.Tests/BackendTests.cs` |
| DB-18 | Триггер №1: запрет смены статуса «выведено из эксплуатации» | Реализовано | `equipment_guard` запрещает любой статус, кроме `decommissioned`, и проставляет дату списания | `backend/sql/triggers.sql` |
| DB-19 | Функции расчёта простоя и следующей даты ТО | Реализовано | `equipment_downtime_hours` объединяет интервалы и обрезает по периоду; `next_maintenance_date` считает от последнего выполнения или ввода в эксплуатацию | `backend/sql/functions.sql` |
| DB-20 | Процедура сводного отчёта по цеху | Реализовано | `workshop_report` возвращает количество оборудования, статусы, созданные/выполненные/просроченные заявки, простой, среднее время, причины отказов, топ-5 материалов | `backend/sql/procedures.sql` |
| DB-21 | Индексы и производительность выборок | Реализовано | Индексы по цеху/статусу оборудования, заявкам по оборудованию и бригаде, датам графика; нагрузочная проверка 10 000 единиц и 100 одновременных запросов | `backend/sql/schema.sql`; `backend/docs/load-results.json` |

---

## 5. REST API

<!-- block:API -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| API-01 | Единый формат ответа: `success`, `data`, `message`, `error_code`, `details` | Реализовано | Обёртка реализована в `Api`; успех и ошибки приводятся к одному контракту, HTTP-коды 200/201/400/401/403/404/409/429/500 | `backend/src/Toir.Api/Api.cs`; `backend/src/Toir.Api/Program.cs` |
| API-02 | Валидация входных данных с указанием поля и причины | Реализовано | `Body`-хелперы проверяют обязательность, длину, enum, даты; ошибки 400 содержат `details` по полям; SQL CHECK/FK дублируют защиту | `backend/src/Toir.Api/Api.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| API-03 | Оборудование: список с фильтрами, карточка, история заявок, история статусов, сводка по статусам | Реализовано | `GET /equipment`, `GET /equipment/{id}`, `GET /equipment/status-summary`; скоуп мастера по цеху, члена бригады — по бригаде | `backend/src/Toir.Api/Catalogs.cs`; `backend/src/Toir.Api/Domain.cs` |
| API-04 | CRUD оборудования, мягкое удаление, 409 при связанных заявках | Реализовано | `POST/PUT/DELETE /equipment`; удаление запрещено при заявках или графике, иначе мягкое удаление; изменение доступно admin/engineer | `backend/src/Toir.Api/Catalogs.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| API-05 | Справочник видов ТО: список, карточка, создание, изменение, деактивация с проверкой графика | Реализовано | `GET/POST /maintenance-types`, `GET/DELETE /maintenance-types/{id}`; деактивация блокируется при активных записях графика | `backend/src/Toir.Api/Catalogs.cs` |
| API-06 | График ТО: список с фильтрами, карточка, создание, изменение, удаление/отмена | Реализовано | `GET/POST /maintenance-schedule`, `GET/DELETE /maintenance-schedule/{id}`; фильтры по оборудованию, цеху, датам, статусу | `backend/src/Toir.Api/Schedules.cs` |
| API-07 | Предстоящие и просроченные ТО, создание заявки из графика, назначение бригады | Реализовано | `GET /maintenance-schedule/upcoming`, `GET /maintenance-schedule/overdue`, `POST /{id}/create-request`; назначение бригады обновляет статус записи | `backend/src/Toir.Api/Schedules.cs` |
| API-08 | Заявки: расширенная фильтрация, карточка с таймлайном, материалами, оборудованием и бригадой | Реализовано | `GET /work-orders` с фильтрами по статусу, приоритету, типу, оборудованию, бригаде, цеху, мастеру, датам; карточка собирает таймлайн, материалы, фото | `backend/src/Toir.Api/WorkOrders.cs`; `backend/src/Toir.Api/Domain.cs` |
| API-09 | Создание, изменение и удаление заявки с проверкой прав и активного оборудования | Реализовано | Создание master/engineer, проверка активного оборудования, автогенерация номера; изменение нестатусных полей; удаление только в статусе `created` | `backend/src/Toir.Api/WorkOrders.cs` |
| API-10 | Назначение, старт, ожидание материалов, возврат в работу, завершение, закрытие, отмена | Реализовано | Отдельные endpoint'ы `assign`, `start`, `await-parts`, `resume`, `complete`, `close`, `cancel`; переходы и роли проверяются | `backend/src/Toir.Api/WorkOrders.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| API-11 | Завершение: отчёт, фактические даты, списание материалов, пересчёт простоя | Реализовано | `complete` принимает отчёт и материалы, проверяет остатки, пишет `material_usages`, фиксирует `actual_end`, меняет статус оборудования; простой считается функцией | `backend/src/Toir.Api/WorkOrders.cs`; `backend/sql/functions.sql` |
| API-12 | Дашборд: KPI, распределение оборудования, заявки, простои, бригады, нарушения | Реализовано | `GET /dashboard`, `GET /analytics/dashboard`, `GET /dashboard/violations`; данные агрегируются с учётом роли и цеха | `backend/src/Toir.Api/Analytics.cs` |
| API-13 | Аналитика: срезы заявок, динамика простоев, материалы, выполнение графика, эффективность бригад | Реализовано | `requests-by-status`, `requests-slices`, `downtime`, `downtime/{id}`, `materials`, `schedule-completion`, `brigades`; фильтры по цеху и периоду | `backend/src/Toir.Api/Analytics.cs` |
| API-14 | Экспорт PDF для карточек и отчётов, CSV/XLSX, временная ссылка 15 секунд | Реализовано | `POST /export/report` с типами `requests`, `downtime`, `materials`, `schedule`, `brigades`, `equipment`, `work_order`, `workshop`; `export_files` и TTL 15 секунд | `backend/src/Toir.Api/Files.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| API-15 | Импорт CSV/XLSX с построчными ошибками и откатом | Реализовано | `POST /import/{entity}` для `equipment` и `materials`; проверка строк, полный откат при ошибке | `backend/src/Toir.Api/Files.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| API-16 | RBAC: мастер — свой цех, член бригады — своя бригада, инженер — без списания, руководитель — чтение всего | Реализовано | Скоупы в `Domain.EquipmentScope` и `Domain.OrderScope`; запись материалов запрещена инженеру; manager — чтение, экспорт, аудит | `backend/src/Toir.Api/Domain.cs`; `backend/tests/Toir.Tests/BackendTests.cs` |
| API-17 | Уведомления: список, отметка прочтения, отметка всех | Реализовано | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`; уведомления персональные, есть дедупликация и low-stock | `backend/src/Toir.Api/People.cs`; `backend/sql/schema.sql` |
| API-18 | Журнал аудита через API | Реализовано | `GET /audit` для admin/manager с фильтрами по сущности и идентификатору | `backend/src/Toir.Api/People.cs` |

---

## 6. Desktop-клиент

<!-- block:DT -->

### 6.1. Общие требования к платформе и UX

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DT-01 | Нативное приложение без WebView, Electron и браузерного движка | Реализовано | Avalonia 11 на .NET 10, `WinExe`; web-view зависимостей нет | `desktop/src/Toir.Prof.Desktop/Toir.Prof.Desktop.csproj`; `App.axaml.cs` |
| DT-02 | Работа при 1366×768, масштабирование окна и DPI | Реализовано | Окно `MinWidth=1120`, `MinHeight=700`, стартовый размер 1320×840; Avalonia масштабирует DPI | `desktop/src/Toir.Prof.Desktop/Views/MainWindow.axaml` |
| DT-03 | Только REST API, без прямого доступа к БД | Реализовано | Все операции идут через `IApiClient`/`HttpClient`; строк подключения и SQL в desktop нет | `desktop/src/Toir.Prof.Desktop/Services/ApiClient.cs` |
| DT-04 | Обработка сетевых ошибок и повтор операции | Реализовано | Понятные сообщения, кнопка «Повторить» при сетевой ошибке, отмена запроса через `CancellationToken`, таймаут 30 секунд и очередь отложенных операций | `desktop/src/Toir.Prof.Desktop/Services/ApiClient.cs`; `Services/OperationQueue.cs`; `ViewModels/ShellViewModel.cs` |
| DT-05 | Боковое меню с разделами и подсветкой активного пункта | Реализовано | 12 пунктов, `MenuItemViewModel.IsSelected`, навигация через `ShellViewModel` | `desktop/src/Toir.Prof.Desktop/ViewModels/ShellViewModel.cs`; `Views/MainWindow.axaml` |
| DT-06 | Верхняя панель: ФИО, роль, цех, аватар, выход | Реализовано | Слева профиль с инициалами, ролью и цехом; кнопка «Выйти из системы»; кнопка «Обновить» | `desktop/src/Toir.Prof.Desktop/Views/MainWindow.axaml` |
| DT-07 | Верхняя панель: иконка уведомлений со счётчиком и меню профиля | Реализовано | В topbar есть иконка уведомлений со счётчиком непрочитанных и меню профиля «Мой профиль / Настройки / Выйти из системы» | `desktop/src/Toir.Prof.Desktop/Views/MainWindow.axaml`; `ViewModels/ShellViewModel.cs` |
| DT-08 | «Хлебные крошки» на каждой странице | Реализовано | `Breadcrumbs` в `ShellViewModel`, отображаются в topbar на каждой странице; маршрут и вложенная карточка добавляют сегменты | `desktop/src/Toir.Prof.Desktop/Views/MainWindow.axaml`; `ViewModels/ShellViewModel.cs` |
| DT-09 | Визуальная обратная связь: загрузка, наведение, нажатие, toast 2–3 секунды | Реализовано | Стили наведения/нажатия, `ProgressBar` и toast-уведомления с автоскрытием через 2,5 секунды; ошибки и успехи показываются всплывающими карточками | `desktop/src/Toir.Prof.Desktop/Services/ToastService.cs`; `Views/MainWindow.axaml`; `Styles/*.axaml` |
| DT-10 | Все таблицы: сортировка по любому столбцу, пагинация 25/50/100, поиск | Реализовано | Серверная сортировка и пагинация 25/50/100 для заявок, оборудования и графика ТО; поиск есть во всех списках, локальная сортировка используется как fallback | `desktop/src/Toir.Prof.Desktop/Models/Queries.cs`; `ViewModels/WorkOrdersViewModel.cs`; `ViewModels/EquipmentViewModel.cs`; `ViewModels/ScheduleViewModel.cs` |
| DT-11 | Фильтры: выпадающие списки для статусов/типов и текстовый поиск | Реализовано | Фильтры статусов/типов, текстовый поиск, фильтр по модели оборудования с кнопкой «Сбросить фильтры», фильтр по виду ТО в графике | `desktop/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `Views/ScheduleView.axaml`; `ViewModels/EquipmentViewModel.cs` |
| DT-12 | Длительные операции асинхронны, с индикатором прогресса | Реализовано | `IsBusy`, `ProgressBar`, асинхронные команды; UI не блокируется | `ViewModels/ViewModelBase.cs`; `Views/MainWindow.axaml` |
| DT-13 | Устойчивость к сбоям и запись ошибок в локальный лог | Реализовано | Файловый лог `DesktopLog` в `%LOCALAPPDATA%\ToirProf\logs`, глобальные обработчики исключений и понятные сообщения пользователю | `desktop/src/Toir.Prof.Desktop/Services/DesktopLog.cs`; `App.axaml.cs`; `Program.cs` |
| DT-14 | Сохранение введённых данных при обрыве связи и автоповтор | Реализовано | Черновики форм сохраняются в `FormDraftStore` и восстанавливаются после ошибки/перезапуска; отложенные операции ставятся в `OperationQueue` и повторяются при восстановлении связи | `desktop/src/Toir.Prof.Desktop/Services/FormDraftStore.cs`; `Services/OperationQueue.cs`; `ViewModels/FormDialogViewModel.cs` |
| DT-15 | Автоблокировка при бездействии 15 секунд с запросом пароля | Реализовано | `IdleLockTracker` на 15 секунд, оверлей блокировки с запросом пароля, разблокировка проверяется через API; неверный пароль не снимает блокировку | `desktop/src/Toir.Prof.Desktop/Services/IdleLockTracker.cs`; `ViewModels/ShellViewModel.cs`; `Views/MainWindow.axaml` |

<!-- block:DL -->

### 6.2. Экран авторизации

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DL-01 | Email: валидация, ширина не менее 300 px, подпись, placeholder «Введите email» | Реализовано | Поле шириной 360 px, подпись, placeholder; проверка формата через `MailAddress` и точку в домене | `desktop/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-02 | Пароль: скрытый ввод, кнопка «показать/скрыть», минимум 8 символов | Реализовано | `PasswordChar`, команда `TogglePassword`, проверка длины 8 | `desktop/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-03 | «Войти»: блокировка кнопки, спиннер, блокировка полей | Реализовано | Кнопка блокируется через `IsNotBusy`, показывается `ProgressBar`, все поля ввода и чекбоксы получают `IsEnabled="{Binding IsNotBusy}"` | `desktop/src/Toir.Prof.Desktop/Views/LoginWindow.axaml`; `ViewModels/LoginViewModel.cs` |
| DL-04 | «Запомнить меня»: токен загружается при следующем запуске | Реализовано | Чекбокс «Запомнить меня» сохраняет refresh-токен и профиль через DPAPI в `TokenStore`; при следующем запуске сессия восстанавливается | `desktop/src/Toir.Prof.Desktop/Services/TokenStore.cs`; `Services/SessionService.cs`; `Views/LoginWindow.axaml` |
| DL-05 | «Восстановить пароль»: заглушка с модальным сообщением | Реализовано | Кнопка «Восстановить пароль» открывает модальное сообщение с инструкцией обращения к администратору | `desktop/src/Toir.Prof.Desktop/ViewModels/LoginViewModel.cs`; `Services/DialogService.cs` |
| DL-06 | Ошибки авторизации: 401, 500, сеть — разными сообщениями | Реализовано | Отдельные тексты для 401, 403, 404, 409, 429, 5xx и сетевой ошибки; 500 показывается как ошибка сервера с серверным сообщением | `desktop/src/Toir.Prof.Desktop/Services/ApiException.cs`; `Services/ApiClient.cs` |

<!-- block:DD -->

### 6.3. Дашборд мастера

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DD-01 | 4 KPI: всего оборудования / в ремонте, активные / просроченные, заявки на сегодня, среднее время | Реализовано | 8 KPI-карточек: оборудование, в ремонте, активные заявки, просрочено, заявки на сегодня, выполнено за месяц, простой, среднее выполнение и график | `desktop/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Views/DashboardView.axaml` |
| DD-02 | Таблица «Заявки в работе»: последние 10 активных, колонки №, оборудование, приоритет, статус, бригада, дата начала | Реализовано | Таблица «Заявки в работе»: активные заявки с номером, оборудованием, приоритетом, статусом, бригадой и датой начала; сервер отдаёт только активные | `desktop/src/Toir.Prof.Desktop/Views/DashboardView.axaml`; `ViewModels/DashboardViewModel.cs`; `backend/src/Toir.Api/Analytics.cs` |
| DD-03 | Блок «Предстоящие ТО»: 5–7 записей на 7 дней, просроченные красным | Реализовано | Блок «Предстоящие ТО» на 7 дней с переходом в карточку записи; просроченные записи выделены красным | `desktop/src/Toir.Prof.Desktop/Views/DashboardView.axaml`; `ViewModels/DashboardViewModel.cs` |
| DD-04 | Данные дашборда через API и кнопка принудительного обновления | Реализовано | `GetDashboardAsync`, кнопка «Обновить» в topbar и команда страницы | `desktop/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Views/MainWindow.axaml` |
| DD-05 | Автообновление дашборда каждые 60 секунд | Реализовано | Дашборд реализует `IAutoRefreshPage` и обновляется каждые 60 секунд; таймер работает только на активной странице | `desktop/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `ViewModels/ShellViewModel.cs` |
| DD-06 | Переходы из дашборда в заявку, список заявок и график ТО | Реализовано | Команды `OpenOrder`, `OpenOrders`, `OpenSchedule`, переходы по ссылкам нарушений | `desktop/src/Toir.Prof.Desktop/ViewModels/DashboardViewModel.cs`; `Models/LinkRouter.cs` |

<!-- block:DE -->

### 6.4. Оборудование цеха

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DE-01 | Таблица: инв. №, наименование, модель, статус с цветом, дата ввода, действия «Изменить/Удалить» | Реализовано | Колонки инв. №, наименование, модель, статус с цветовым индикатором, цех, дата ввода и действия «Изменить / Удалить / История ТО» | `desktop/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `Models/Labels.cs` |
| DE-02 | Сортировка по любому столбцу, пагинация 25/50/100, поиск по номеру/наименованию | Реализовано | Сортировка по заголовкам уходит на сервер (`sortBy`/`sortDir`), пагинация 25/50/100, поиск по номеру, наименованию и модели | `desktop/src/Toir.Prof.Desktop/ViewModels/EquipmentViewModel.cs`; `Views/EquipmentView.axaml.cs`; `Models/Queries.cs` |
| DE-03 | Фильтры: статус, модель, кнопка «Сбросить фильтры» | Реализовано | Фильтры по статусу и модели, поиск и кнопка «Сбросить фильтры», сбрасывающая поиск, модель, статус и сортировку | `desktop/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `ViewModels/EquipmentViewModel.cs` |
| DE-04 | «Добавить оборудование»: модальная форма со всеми полями | Реализовано | Форма содержит наименование, модель, инв. №, заводской №, цех, даты, статус, производителя, расположение, гарантию, ссылку на паспорт; пустой инв. № генерируется | `desktop/src/Toir.Prof.Desktop/ViewModels/EquipmentForms.cs`; `ViewModels/EquipmentViewModel.cs` |
| DE-05 | «Изменить»: та же форма, инвентарный номер нельзя менять | Реализовано | Форма редактирования использует те же поля, но инвентарный номер помечен `IsReadOnly` и не отправляется изменённым | `desktop/src/Toir.Prof.Desktop/ViewModels/EquipmentForms.cs`; `ViewModels/EquipmentViewModel.cs` |
| DE-06 | «Удалить»: подтверждение, `DELETE`, обработка 409 | Реализовано | Кнопка «Удалить» с подтверждением, `DELETE /equipment/{id}` и обработка 409 с объяснением про связанные заявки/график | `desktop/src/Toir.Prof.Desktop/ViewModels/EquipmentViewModel.cs`; `Services/ApiClient.cs`; `Views/EquipmentView.axaml` |
| DE-07 | Двойной клик: карточка с тремя вкладками «Основная информация / История заявок / История ТО» | Реализовано | Карточка оборудования открывается двойным кликом и содержит вкладки «Основная информация / История заявок / История ТО» | `desktop/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-08 | История заявок оборудования | Реализовано | Таблица заявок по оборудованию с номером, статусом, типом и плановыми датами | `desktop/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-09 | История ТО оборудования | Реализовано | Таблица записей графика с датой, видом ТО, статусом и бригадой | `desktop/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |
| DE-10 | Кнопка «Создать заявку» из карточки с предзаполненным оборудованием | Реализовано | Кнопка «Создать заявку» в карточке переходит в форму создания с предзаполненным оборудованием через параметр маршрута | `desktop/src/Toir.Prof.Desktop/ViewModels/EquipmentDetailViewModel.cs`; `ViewModels/WorkOrdersViewModel.cs` |
| DE-11 | Кнопка «История ТО» в строке таблицы оборудования | Реализовано | В строке таблицы оборудования есть кнопка «История ТО», открывающая карточку на вкладке истории ТО | `desktop/src/Toir.Prof.Desktop/Views/EquipmentView.axaml`; `ViewModels/EquipmentViewModel.cs` |
| DE-12 | Паспорт, документы и экспорт карточки | Реализовано | Ссылка на паспорт, документы оборудования, PDF/XLSX/CSV и переход к графику | `desktop/src/Toir.Prof.Desktop/Views/EquipmentDetailView.axaml`; `ViewModels/EquipmentDetailViewModel.cs` |

<!-- block:DC -->

### 6.5. График ТО

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DC-01 | Календарь месяца/недели с отметками, клик по дате, навигация и «Сегодня» | Реализовано | Календарь месяца и недели с отметками записей, переходом по клику на дату, навигацией и кнопкой «Сегодня»; календарь подгружает записи за весь видимый период | `desktop/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `ViewModels/ScheduleViewModel.cs` |
| DC-02 | Таблица: оборудование, вид ТО, дата, статус, бригада, действия «Изменить/Удалить/Создать заявку» | Реализовано | Колонки оборудования, вида ТО, даты, статуса, бригады и действия «Изменить / Удалить / В заявку»; удаление вызывает `DELETE /maintenance-schedule/{id}` с обработкой 409 | `desktop/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `ViewModels/ScheduleViewModel.cs` |
| DC-03 | Сортировка, пагинация, поиск по оборудованию | Реализовано | Серверная сортировка по заголовкам, пагинация 25/50/100 и поиск по оборудованию | `desktop/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs`; `Views/ScheduleView.axaml.cs`; `Models/Queries.cs` |
| DC-04 | Фильтры: статус, вид ТО, период, сброс | Реализовано | Фильтры по статусу, виду ТО, периоду, режимам «предстоящие/просроченные», поиск и сброс | `desktop/src/Toir.Prof.Desktop/Views/ScheduleView.axaml`; `ViewModels/ScheduleViewModel.cs` |
| DC-05 | «Добавить запись ТО»: оборудование, вид ТО, дата, бригада | Реализовано | Модальная форма с выбором активного оборудования, вида ТО, даты и бригады | `desktop/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs` |
| DC-06 | «Создать заявку» из записи и открыть созданную заявку | Реализовано | После `create-request` показывается номер и выполняется переход в карточку заявки | `desktop/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs` |
| DC-07 | Просроченные — красным, ближайшие 3 дня — жёлтым | Реализовано | `ScheduleEntry.RowBackground` красит просроченные строки в красный, ближайшие 3 дня — в жёлтый; цвет применяется в `LoadingRow` | `desktop/src/Toir.Prof.Desktop/Models/ScheduleEntry.cs`; `Views/ScheduleView.axaml.cs` |
| DC-08 | Автообновление графика каждые 60 секунд | Реализовано | График ТО реализует `IAutoRefreshPage` и обновляется каждые 60 секунд без сброса фильтров | `desktop/src/Toir.Prof.Desktop/ViewModels/ScheduleViewModel.cs`; `ViewModels/ShellViewModel.cs` |

<!-- block:DR -->

### 6.6. Отчёты мастера

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DR-01 | Панель параметров: тип, период, цех, дополнительные фильтры, «Сформировать» | Реализовано | Тип, период, цех, формат, ID объекта и кнопка формирования; для мастера цех ограничен API | `desktop/src/Toir.Prof.Desktop/Views/ReportsView.axaml`; `ViewModels/ReportsViewModel.cs` |
| DR-02 | 4 типа отчётов: заявки, простои, материалы, выполнение графика | Реализовано | В списке 8 типов: 4 отчёта и 4 карточки (оборудование, заявка, цех, бригады) | `desktop/src/Toir.Prof.Desktop/ViewModels/ReportsViewModel.cs` |
| DR-03 | Предпросмотр: таблица с сортировкой/группировкой, диаграммы для простоев и ТО | Реализовано | `POST /reports/preview` и desktop-предпросмотр: таблица с сортировкой по клику, группировкой, сводными показателями и диаграммой для простоев/ТО | `desktop/src/Toir.Prof.Desktop/Views/ReportsView.axaml`; `ViewModels/ReportsViewModel.cs`; `backend/src/Toir.Api/Reports.cs` |
| DR-04 | Экспорт PDF с оформлением и Excel (XLSX) | Реализовано | Сервер формирует настоящие PDF/XLSX/CSV; desktop сохраняет файл через диалог | `desktop/src/Toir.Prof.Desktop/ViewModels/ReportsViewModel.cs`; `backend/src/Toir.Api/Files.cs` |
| DR-05 | Сохранённые шаблоны параметров отчёта | Реализовано | Шаблоны параметров сохраняются в `AppSettings.ReportTemplates`, применяются и удаляются из панели отчётов | `desktop/src/Toir.Prof.Desktop/Services/AppSettings.cs`; `ViewModels/ReportsViewModel.cs`; `Views/ReportsView.axaml` |

### 6.7. Дополнительные экраны desktop (сверх перечня Приложения 5)

Эти экраны не входят в 52 требования выше и не учтены в итоговой статистике. Они показывают фактическую надстройку над ТЗ.

| Экран | Что реализовано | Доказательство (файл) |
|---|---|---|
| Заявки | Список с фильтрами и серверной сортировкой, создание, карточка с назначением, стартом, ожиданием материалов, завершением, закрытием, отменой, материалами и просмотром фото | `desktop/src/Toir.Prof.Desktop/ViewModels/WorkOrdersViewModel.cs`; `ViewModels/WorkOrderDetailViewModel.cs`; `Views/WorkOrdersView.axaml` |
| Материалы | Список, остатки, низкий уровень, карточка, создание и редактирование | `desktop/src/Toir.Prof.Desktop/ViewModels/MaterialsViewModel.cs`; `Views/MaterialsView.axaml` |
| Бригады | Список, создание, редактирование, назначение бригадира | `desktop/src/Toir.Prof.Desktop/ViewModels/BrigadesViewModel.cs`; `Views/BrigadesView.axaml` |
| Пользователи и цеха | Административные CRUD-экраны | `desktop/src/Toir.Prof.Desktop/ViewModels/UsersViewModel.cs`; `ViewModels/WorkshopsViewModel.cs` |
| Уведомления и аудит | Персональные уведомления, отметка прочтения, журнал аудита с фильтрами | `desktop/src/Toir.Prof.Desktop/ViewModels/NotificationsViewModel.cs`; `ViewModels/AuditViewModel.cs` |
| Настройки | Профиль, адрес API, проверка соединения, версия | `desktop/src/Toir.Prof.Desktop/ViewModels/SettingsViewModel.cs`; `Views/SettingsView.axaml` |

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
| WEB-08 | Блок «Нарушения и просрочки» | Реализовано | Просроченные заявки, истекающие сроки, превышение межремонтного интервала; ссылки на объекты | `web/src/pages/dashboard/components/ViolationsCard.tsx`; `backend/src/Toir.Api/Analytics.cs` |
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
| WEB-24 | Обработка 400/403/404/409/500/429 с понятными сообщениями | Реализовано | Единый разбор ошибок 400/401/403/404/409/429/5xx, текст для 500, `Retry-After` для 429 и подсветка полей по `details` из ответа API | `web/src/api/errors.ts`; `web/src/api/client.ts`; `web/src/components/ui/ErrorState.tsx` |
| WEB-25 | WebSocket или SSE, переподключение с задержкой, индикатор соединения | Реализовано | SSE `GET /api/v1/events`: событие `ready`, heartbeat, переподключение с backoff и индикатор соединения в topbar; изменения инвалидируют запросы без перезагрузки | `web/src/api/serverEvents.ts`; `src/components/layout/ConnectionStatus.tsx`; `src/hooks/useApiQuery.ts`; `backend/src/Toir.Api/EventHub.cs` |
| WEB-26 | Адаптивность от 320 до 1920 px | Реализовано | Media queries во всех ключевых CSS; есть скриншот узкого режима | `web/src/styles/global.css`; `web/src/pages/*.css`; `docs/reports/print-check/adaptive-narrow.png` |

---

## 8. Android-клиент

<!-- block:MOB -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| MOB-01 | Нативное Android-приложение для телефонов и планшетов | Реализовано | Kotlin/XML, `MainActivity` и `RepairActivity`, без WebView | `android/app/src/main/java/com/example/toipapp/MainActivity.kt`; `RepairActivity.kt`; `AndroidManifest.xml` |
| MOB-02 | Вход и получение заявок своей бригады | Реализовано | Логин по email/паролю, выбор бригады, кэш заявок, фильтрация по бригаде | `ApiClient.kt`; `RepairRepository.kt`; `RepairActivity.kt` |
| MOB-03 | Старт и завершение работ с отчётом | Реализовано | Начало, завершение с отчётом, ожидание материалов, возобновление, фото и списание доступны любому участнику назначенной бригады. `CrewAccess` проверяет бригаду по API-роли, интерфейс показывает действия всем; сервер повторно проверяет права и статус. Закрытие заявки в Android не выполняется | `RepairRepository.kt`; `SyncModel.kt`; `RepairActivity.kt`; `backend/src/Toir.Api/WorkOrders.cs` |
| MOB-04 | Фотофиксация «до» и «после» с прикреплением к заявке | Реализовано | Камера через `FileProvider`, вид `BEFORE/AFTER`, загрузка на сервер, кэш и просмотр | `RepairActivity.kt`; `RepairRepository.kt`; `AndroidManifest.xml` |
| MOB-05 | Просмотр инструкций и документов оборудования | Реализовано | Документы оборудования загружаются в кэш по `/equipment/{id}/documents` и открываются как вложения | `RepairRepository.kt`; `RepairActivity.kt`; `backend/src/Toir.Api/Catalogs.cs` |
| MOB-06 | Push-уведомления о новых заявках и изменениях | Реализовано частично | Канал `crew_updates`, разрешение `POST_NOTIFICATIONS` на Android 13+, локальные `NotificationCompat` о новых назначениях и смене статусов; снимок последних статусов предотвращает повторные сообщения. WorkManager синхронизирует очередь и заявки раз в 15 минут. Серверный FCM-push не подключён: нужен внешний Firebase-проект и `google-services.json` | `NotificationCenter.kt`; `CrewSync.kt`; `ToirApplication.kt`; `AndroidManifest.xml` |
| MOB-07 | Частичный офлайн: кэш, очередь операций, синхронизация, конфликты | Реализовано | Атомарный JSON-кэш на пользователя/сервер, durable outbox, состояния `LOCAL/WAITING/SYNCED/CONFLICT`, повтор при восстановлении сети | `RepairRepository.kt`; `ApiClient.kt`; `android/app/src/androidTest/.../ApiRepositoryInstrumentedTest.kt` |
| MOB-08 | Списание материалов в мобильном сценарии | Реализовано | Экран завершения читает `GET /materials`, показывает остаток, принимает несколько строк и проверяет `0 < количество <= остаток`; дубликаты агрегируются. Списание отправляется в `POST /work-orders/{id}/complete` полем `materials` (атомарно с отчётом), офлайн — из durable outbox. Ответы `400/409` показываются как конфликт с текстом сервера | `RepairRepository.kt`; `RepairActivity.kt`; `SyncModel.kt`; `backend/src/Toir.Api/WorkOrders.cs` |
| MOB-09 | Мобильный интерфейс: крупные кнопки, минимум действий | Реализовано | Программная компоновка с крупными кнопками, пошаговые экраны заявки, фото и завершения | `RepairActivity.kt` |
| MOB-10 | Тесты Android | Реализовано | 26 JVM unit-тестов в 4 классах: дедупликация и конфликты очереди, повторная синхронизация, роли бригады, расчёт/агрегация/валидация материалов, детектор новых назначений и статусов. `testDebugUnitTest` — 26/26; instrumented-тесты компилируются | `android/app/src/test/java/com/example/toipapp/QueueRulesTest.kt`; `CrewAccessTest.kt`; `MaterialRulesTest.kt`; `OrderChangeDetectorTest.kt` |

---

## 9. Unit-тесты

<!-- block:TST -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| TST-01 | 5 unit-тестов desktop: расчёт простоя, валидация заявки, стоимость материалов, AAA, изоляция | Реализовано | Тесты desktop покрывают расчёт простоя, валидацию заявки, стоимость материалов, AAA и изоляцию через фейки; добавлены тесты календаря, предпросмотра, шаблонов, дашборда и оборудования | `desktop/tests/Toir.Prof.Desktop.Tests/DomainRulesTests.cs`; `DashboardViewModelTests.cs`; `ScheduleViewModelTests.cs`; `ReportsViewModelTests.cs`; `EquipmentViewModelTests.cs` |
| TST-02 | Автотесты backend | Реализовано | 77 backend-тестов: RBAC, жизненный цикл, склад, аудит, экспорт/импорт, 429, SSE, preview, сортировка и фильтры; прогон 08.12.2026 — 77/77 | `backend/tests/Toir.Tests/BackendTests.cs`; `backend/docs/test-results.json` |
| TST-03 | Автотесты web | Реализовано | 110 web-тестов Vitest: клиент, SSE, обработка ошибок, таблицы, формы, экспорт, утилиты; `npm test -- --run` — 110/110 | `web/src/**/*.test.ts(x)`; `web/package.json`; `web/vite.config.ts` |
| TST-04 | Автотесты Android | Реализовано | 26 JVM unit-тестов в 4 классах: очередь/конфликты/дедупликация/повторная синхронизация, роли бригады, расчёт и валидация материалов, новые назначения и статусы; запускаются через `:app:testDebugUnitTest` без устройства. Instrumented-тесты остаются для проверки на устройстве | `android/app/src/test/java/com/example/toipapp/QueueRulesTest.kt`; `CrewAccessTest.kt`; `MaterialRulesTest.kt`; `OrderChangeDetectorTest.kt`; `android/app/src/androidTest` |
| TST-05 | Тесты интегрированы в сборку и запускаются без внешней настройки | Реализовано | `dotnet test`, `npm test`, Gradle test tasks; desktop-тесты используют фейки без сети | `desktop/tests/Toir.Prof.Desktop.Tests/Toir.Prof.Desktop.Tests.csproj`; `web/package.json`; `android/app/build.gradle.kts` |

---

## 10. Диаграммы и документация

<!-- block:DOC -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| DOC-01 | `docs/diagrams/`: Use Case, Activity, Class в PNG/SVG и исходниках, с описанием | Реализовано | `docs/diagrams/` содержит Use Case, Activity и Class в `.puml`, `.svg`, `.png` и `.pdf` с описанием и скриптом сборки PDF | `docs/diagrams/use-case.*`; `activity.*`; `class.*`; `README.md`; `build_pdf.py` |
| DOC-02 | OpenAPI на все endpoint'ы и Swagger UI | Реализовано | `openapi.json` содержит 56 путей и 74 операции; тест сверяет маршруты; Swagger UI на `/docs`, спецификация на `/openapi.json` | `backend/docs/openapi.json`; `backend/src/Toir.Api/Program.cs`; `BackendTests.cs` |
| DOC-03 | Postman-коллекция | Реализовано | Коллекция и окружение лежат в `api/postman` | `backend/api/postman/TOIR.postman_collection.json`; `local.postman_environment.json` |
| DOC-04 | Инструкция по развёртыванию на 8–10 страниц | Реализовано | `docs/DEPLOYMENT.md/.docx/.pdf` — инструкция по развёртыванию на 10 страниц: PostgreSQL, API, web, desktop, Android, HTTPS, резервное копирование | `docs/DEPLOYMENT.md`; `docs/DEPLOYMENT.docx`; `docs/DEPLOYMENT.pdf` |
| DOC-05 | Руководство пользователя для каждой роли | Реализовано | `docs/USER-GUIDE.md/.docx/.pdf` на 9 страниц с разделами для admin, manager, engineer, master и brigade_member, включая новые экраны desktop | `docs/USER-GUIDE.md`; `docs/USER-GUIDE.docx`; `docs/USER-GUIDE.pdf` |
| DOC-06 | Презентация 12–15 слайдов | Реализовано | Презентация 15 слайдов и PDF в `docs/presentation/`, покрывает архитектуру, БД, API, клиентов, RBAC, тесты и демо | `docs/presentation/TOIR-Prof-presentation.pptx`; `TOIR-Prof-presentation.pdf`; `build_deck.py` |

---

## 11. Безопасность, NFR и интеграции

<!-- block:SEC -->

| № | Требование | Статус | Как реализовано / чего нет | Доказательство (файл) |
|---|---|---|---|---|
| SEC-01 | Email + пароль, хеширование, минимум 8 символов и сложность | Реализовано | Argon2id, минимум 8 символов и проверка сложности (заглавная, строчная, цифра, спецсимвол); 400 с `details.password` при нарушении | `backend/src/Toir.Api/Security.cs`; `backend/src/Toir.Api/People.cs`; `BackendTests.cs` |
| SEC-02 | JWT 1 час, refresh 7 дней, ротация и отзыв | Реализовано | Access 1 час, refresh 7 дней, хеш refresh в `auth_sessions`, ротация, logout отзывает сессию | `backend/src/Toir.Api/Security.cs`; `People.cs`; `BackendTests.cs` |
| SEC-03 | RBAC: мастер — свой цех, член бригады — своя бригада, инженер без списания, руководитель видит всё | Реализовано | Скоупы в `Domain`; проверки ролей в endpoint'ах; тесты на 403/404 и запрет списания инженеру | `backend/src/Toir.Api/Domain.cs`; `BackendTests.cs` |
| SEC-04 | HTTPS в реальной среде | Реализовано | `REQUIRE_HTTPS=true` включает forwarded headers, HSTS `max-age=31536000; includeSubDomains` и 307-редирект на HTTPS; сертификаты предоставляет reverse proxy | `backend/src/Toir.Api/Program.cs`; `docs/DEPLOYMENT.md`; `backend/.env.example` |
| SEC-05 | Пароли и токены не хранятся и не передаются в открытом виде | Реализовано | Пароли только в Argon2id-хеше; refresh хранится хешем; `password_hash` исключён из аудита; токены не логируются | `Security.cs`; `triggers.sql`; `docs/VERIFICATION.md` |
| SEC-06 | Логирование всех операций для аудита | Реализовано | Триггеры аудита на 9 таблиц, запись логина, API `/audit` | `triggers.sql`; `People.cs`; `BackendTests.cs` |
| SEC-07 | Защита от SQL-инъекций | Реализовано | Параметризованные запросы через `Db`/Npgsql; конкатенация только для имён таблиц аудита из фиксированного массива | `backend/src/Toir.Api/Infrastructure.cs`; `triggers.sql` |
| SEC-08 | Защита от XSS | Реализовано | React экранирует вывод; `dangerouslySetInnerHTML`/`innerHTML` в web не используются | `web/src` (поиск не находит `dangerouslySetInnerHTML`); `web/src/components/ui` |
| SEC-09 | Защита от CSRF для web | Не применимо | Аутентификация Bearer-токеном в заголовке `Authorization`, cookie-сессий нет; классический CSRF неприменим. Остаётся риск XSS-кражи токена из localStorage, но это другая угроза | `web/src/api/token.ts`; `web/src/api/client.ts`; `backend/src/Toir.Api/Program.cs` |
| SEC-10 | Rate limiting 100 запросов/мин | Реализовано | Глобально 100/мин на пользователя или IP, вход/refresh — 10/мин на IP, ответ 429 с `Retry-After` | `backend/src/Toir.Api/Program.cs`; `BackendTests.cs` |
| SEC-11 | Интеграция с 1С (заглушка) и журнал | Реализовано | `POST /integrations/1c/sync` — явная заглушка без внешней отправки, пишет `integration_log` | `backend/src/Toir.Api/People.cs`; `schema.sql`; `docs/INTEGRATION.md` |
| SEC-12 | Импорт и экспорт CSV/Excel | Реализовано | Экспорт PDF/CSV/XLSX и импорт CSV/XLSX: API с построчными ошибками и откатом, UI импорта в web для оборудования и материалов | `backend/src/Toir.Api/Files.cs`; `web/src/components/ImportModal.tsx`; `web/src/pages/equipment/EquipmentPage.tsx`; `web/src/pages/references/ReferencesPage.tsx` |
| SEC-13 | Масштабируемость: 10 000 единиц оборудования и 100 одновременных пользователей | Реализовано | Нагрузочная проверка: 10 000 строк, 100 пользователей, 100 одновременных GET, 100/100 HTTP 200, p95 ≈ 194 мс; это короткая серия по одному маршруту | `backend/docs/load-results.json`; `docs/VERIFICATION.md` |
| SEC-14 | Адаптивность: web 320–1920 px, desktop от 1366×768 | Реализовано | Media queries web и скриншот 320 px; desktop `MinWidth=1120`, `MinHeight=700`, окно 1320×840 | `web/src/**/*.css`; `docs/reports/print-check/adaptive-narrow.png`; `desktop/.../MainWindow.axaml` |

---

## 12. Клиенты: фактическое состояние подключения

Раздел фиксирует состояние на 08.12.2026 после завершения миграции web, desktop и Android на C#-backend. Проверялось фактическое содержимое рабочего каталога, а не HEAD.

| Клиент | Что проверено | Фактическое состояние | Доказательство (файл) |
|---|---|---|---|
| Web | Режим API, proxy, маршруты, тесты | В dev и production используется реальный HTTP; mock включается только при `MODE === 'test'`. Base URL по умолчанию `/api/v1`, Vite proxy ведёт на `http://127.0.0.1:5188`. `npm test -- --run` — 110/110 в 16 файлах, `npm run build` — успешно | `web/src/api/client.ts`; `web/vite.config.ts`; `web/.env.example`; `web/README.md` |
| Desktop | Base URL, экраны, API-клиент | `AppSettings.DefaultBaseUrl = http://127.0.0.1:5188/api/v1`; адрес переопределяется `TOIR_API_URL` или на экране входа. 114/114 тестов, live-прогон против C# API — 16/16, вход в UI выполнен | `desktop/src/Toir.Prof.Desktop/Services/AppSettings.cs`; `desktop/README.md` |
| Android | Endpoint по умолчанию, используемые пути, офлайн | По умолчанию `http://10.0.2.2:5188/api/v1` (C#), адрес можно изменить при входе. Использует `/auth/login`, `/auth/refresh`, `/brigades`, `/work-orders`, `/work-orders/{id}/start|complete|await-parts|resume`, `/materials`, `/equipment/{id}/documents`, `/notifications`, `/work-orders/{id}/photos`. `testDebugUnitTest` — 26/26, `lintDebug` — 0 ошибок, `assembleDebug` — APK 6 892 387 байт | `android/app/src/main/java/com/example/toipapp/MainActivity.kt`; `ApiClient.kt`; `RepairRepository.kt`; `SyncModel.kt`; `CrewSync.kt`; `NotificationCenter.kt`; `android/README.md` |
| C# backend | Порты, совместимость, тесты | API на 5188, PostgreSQL на 55432, отдельная БД `toir_csharp`. 56 путей и 74 операции OpenAPI; `dotnet test` — 77/77. `GET /equipment/{id}/documents` отдаёт сформированный паспорт оборудования | `backend/src/Toir.Api/*.cs`; `backend/tests/Toir.Tests/BackendTests.cs`; `backend/docs/openapi.json` |
| Скрипты запуска | `start/stop/status` и state-файл | Поддерживают C#-режим, старый формат state (`webMock`/`webReal`, PID числом) и корневой каталог. `start.ps1 -WithCSharp` поднимает PostgreSQL, `toir_csharp`, демо-данные, C# API 5188 и web 5173 | `scripts/common.ps1`; `scripts/start.ps1`; `scripts/stop.ps1`; `scripts/status.ps1` |

### 12.1. Живые проверки 08.12.2026

| Проверка | Результат |
|---|---|
| Web → Vite dev proxy → C# API | Вход `admin@toir-prof.ru` через `http://127.0.0.1:5173/api/v1/auth/login` вернул C#-токен и роль `admin` |
| Web: функциональные сценарии | Вход, refresh с ротацией, `/auth/me`, оборудование и сводка, заявки и карточка, дашборд и нарушения, 7 аналитических срезов, поиск, уведомления, справочники, экспорт, полный цикл заявки — успешно |
| Desktop → C# API | 16/16 проверок: вход, дашборд, список и карточка заявки, полный цикл, материалы, фото, CSV, refresh после 401, logout |
| Desktop UI | Автоматический вход `admin@toir-prof.ru` через UI Automation, дашборд с реальными данными |
| Android → C# API | Вход, `/brigades` для бригадира и рядового, список и детали заявок, документы, фото, полный цикл `create → assign → start → complete → close` — успешно |
| Текущий smoke C# API | `GET /dashboard` содержит `kpis.ordersToday` и только активные `recentWorkOrders`; `GET /equipment?model=16К20` фильтрует на сервере; `POST /reports/preview` отдаёт колонки, строки, серию и сводку |
| Полный стек | `start.ps1 -WithCSharp`: C# API 5188, web 5173, PostgreSQL 55432 — health и страницы отвечают 200 |

**Вывод по клиентам:** web, desktop и Android по умолчанию работают с C#-API `:5188`; Python-режим остаётся только исторической совместимостью и в рабочем стеке не используется.

---

## 13. Остаточные ограничения

Все пункты P0 и P1 предыдущей версии чек-листа закрыты. Ниже — только внешние зависимости и ограничения среды, которые не являются нереализованными требованиями.

| № | Ограничение | Влияние | Что нужно |
|---|---|---|---|
| O-1 | Серверный FCM-push для Android (MOB-06) | Уведомления приходят при синхронизации, в том числе фоновой раз в 15 минут, а не мгновенно | Firebase-проект, `google-services.json`, серверная отправка |
| O-2 | Instrumented-тесты Android | Не запускались без устройства или эмулятора; JVM unit-тесты, lint и `assembleDebug` проходят | Устройство или эмулятор с adb |
| O-3 | HTTPS-сертификаты | Приложение поддерживает `REQUIRE_HTTPS=true`, HSTS и 307-редирект, но сертификат выдаёт reverse proxy | Caddy/Nginx/IIS с TLS |
| O-4 | Интеграция с 1С | Явная заглушка с журналом, внешних вызовов нет по условию | Реальный контур 1С |
| O-5 | Нагрузочная проверка | Короткая серия по одному маршруту, не полноценный нагрузочный тест | Профиль нагрузки и длительный прогон |
| O-6 | Python/Rust-реализации | Остаются только в архиве, в рабочем стеке не используются | Не требуется по ТЗ |

### 13.1. Закрытые блоки

| Блок | Что сделано |
|---|---|
| P0-1…P0-6 | Автоблокировка, автообновление, «Запомнить меня», восстановление пароля, действия оборудования, предпросмотр и шаблоны отчётов, активные заявки и предстоящие ТО |
| P1-1…P1-5, P1-8…P1-10 | SSE и индикатор соединения, диаграммы, презентация, руководства, тесты desktop, обработка ошибок web, импорт CSV/XLSX, парольная политика и HTTPS |
| P1-6, P1-7, P2-1…P2-5 | Локальные уведомления и WorkManager, списание материалов Android, бригады 4/5/4, моточасы, должности, описание адресов, unit-тесты Android |

---

## 14. Расхождения документа и реализации

| № | Расхождение | Что говорит документ | Что в коде | Риск |
|---|---|---|---|---|
| R1 | Push-уведомления Android | Приложение 5: push о новых заявках | Локальные уведомления и фоновая синхронизация WorkManager; FCM не подключён | Низкий: требует внешнего Firebase |
| R2 | Instrumented-тесты Android | Полный набор тестов | JVM unit-тесты 26/26, lint и сборка; instrumented компилируются, но не запускались | Низкий: ограничение среды |
| R3 | HTTPS | Защищённый канал в боевой среде | `REQUIRE_HTTPS`/HSTS/307 поддерживаются, сертификат — на reverse proxy | Низкий: эксплуатационная настройка |
| R4 | 1С | Интеграция | Явная заглушка с журналом | Не применимо к учебному стенду |
| R5 | Нагрузочная проверка | 10 000 единиц, 100 пользователей | Короткая серия 100 параллельных GET, p95 ≈ 194 мс | Низкий: не полный профиль |

Остальные расхождения предыдущей версии (права мастера, автоблокировка, автообновление, календарь, предпросмотр, шаблоны, SSE, диаграммы, презентация, руководства, бригады, моточасы, должности) закрыты.

---

## 15. Итоговая оценка

- **База данных и API** — 39/39: схема, ограничения, триггеры, функции, процедура, RBAC, транзакции, аудит, экспорт, импорт, SSE и предпросмотр отчётов.
- **Desktop** — 52/52: все обязательные экраны и сценарии Приложения 5, включая автоблокировку, автообновление, календарь, предпросмотр и шаблоны.
- **Web** — 26/26: полный набор экранов, аналитика, SSE, обработка ошибок и импорт.
- **Android** — 9/10: офлайн, фотофиксация, материалы, локальные уведомления и WorkManager; FCM — внешняя зависимость.
- **Документация** — 6/6: UML, руководство пользователя, инструкция по развёртыванию на 10 страниц, презентация 15 слайдов.
- **Проверки 08.12.2026:** backend — 77/77, desktop — 114/114, web — 110/110 (16 файлов), Android — 26/26; `npm run build`, `assembleDebug`, `lintDebug` и `test.cmd` проходят.

Все требования Приложений 5 и 6 закрыты, кроме одного частичного пункта (FCM-push) и одного неприменимого (CSRF при Bearer-токенах).

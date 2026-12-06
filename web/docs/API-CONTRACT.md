# API-контракт «ТОиР-Проф»

**Ревизия:** 1.0 от 2026-12-06  
**Область:** REST API веб-клиента, mock-реализация `web/src/api/**`, доменные типы `web/src/types.ts`.  
**Статус:** описывает фактическое поведение mock-API после исправления явных дефектов. Реальный backend ещё не реализован; требования к нему выделены отдельно.

Документ предназначен для команд backend, Android APK и desktop-клиента. Все примеры и правила ниже соответствуют коду, а не проектным пожеланиям. Если поведение когда-либо изменится, документ нужно обновлять вместе с контрактом.

---

## Содержание

1. [Назначение и общие сведения](#1-назначение-и-общие-сведения)
2. [Формат обмена и конверт ответа](#2-формат-обмена-и-конверт-ответа)
3. [Ошибки и HTTP-статусы](#3-ошибки-и-http-статусы)
4. [Авторизация и роли](#4-авторизация-и-роли)
5. [Матрица прав](#5-матрица-прав)
6. [Матрица эндпоинтов](#6-матрица-эндпоинтов)
7. [Ключевые объекты и enum-значения](#7-ключевые-объекты-и-enum-значения)
8. [Пагинация, фильтры, сортировка](#8-пагинация-фильтры-сортировка)
9. [Даты, время, деньги, идентификаторы](#9-даты-время-деньги-идентификаторы)
10. [Доменные инварианты и переходы статусов](#10-доменные-инварианты-и-переходы-статусов)
11. [Дашборд и аналитика](#11-дашборд-и-аналитика)
12. [Экспорт отчётов](#12-экспорт-отчётов)
13. [Требования к реальному backend](#13-требования-к-реальному-backend)
14. [Чек-лист интеграции APK/desktop](#14-чек-лист-интеграции-apkdesktop)
15. [Известные ограничения mock-реализации](#15-известные-ограничения-mock-реализации)
16. [Приложение: примеры ответов](#16-приложение-примеры-ответов)

---

## 1. Назначение и общие сведения

### 1.1. Назначение

API обслуживает систему технического обслуживания и ремонта (ТОиР):

- оборудование и его статусы;
- виды ТО и график обслуживания;
- заявки на ремонт и их жизненный цикл;
- списание материалов;
- бригады, пользователи и роли;
- дашборд, аналитику, поиск, уведомления;
- выгрузку отчётов.

Клиенты не должны завязываться на внутренние структуры mock-базы (`db`) или на порядок seed-данных. Контракт — это HTTP-методы, пути, параметры, конверт и доменные правила.

### 1.2. Базовый URL и режимы работы

| Режим | Как работает | Базовый URL |
|---|---|---|
| Mock (по умолчанию) | `api()` вызывает `mockDispatch` внутри вкладки, без сети | нет |
| Реальный HTTP | `api()` делает `fetch` | `VITE_API_URL`, по умолчанию `/api` |

Все пути в документе указаны относительно базового URL. Например, `GET /work-orders` в реальном режиме превращается в `GET {BASE}/work-orders`.

Особенности mock-режима:

- состояние живёт в памяти вкладки и сбрасывается при перезагрузке;
- задержка каждого запроса — 150–400 мс;
- HTTP-статус ответа отсутствует: возвращается только JSON-конверт;
- «сейчас» заморожено на `2027-03-09T12:00:00` (локальное время среды выполнения);
- все учётные записи используют демо-пароль `toir2027`;
- токены — учебная имитация JWT, не предназначенная для production.

### 1.3. Кодировки и формат

- UTF-8, JSON.
- Запросы с телом: `Content-Type: application/json`.
- Ответы: `application/json; charset=utf-8` (рекомендуется для backend).
- Авторизация: `Authorization: Bearer <accessToken>`.
- Даты и время — строки, см. раздел 9.
- Денежные значения — числа в рублях, без строкового форматирования.
- Булевы значения в JSON — `true`/`false`; в query допустимы `1`/`0`/`true`/`false` там, где это указано.

### 1.4. Версионирование

В текущем API версии в пути нет. Для реального backend рекомендуется `/api/v1` и версия контракта в OpenAPI. Ломающие изменения (удаление поля, смена типа, изменение кодов ошибок) должны сопровождаться новой версией или периодом совместимости.

### 1.5. Границы контракта

- UI-файлы, стили и страницы в аудит не входят.
- Контракт описывает API, а не конкретный экран.
- Поведение, помеченное как «ограничение mock», не является целевым для production, но должно быть учтено при интеграции.

---

## 2. Формат обмена и конверт ответа

### 2.1. Успешный ответ

```json
{
  "success": true,
  "data": {},
  "message": "OK"
}
```

### 2.2. Ошибка

```json
{
  "success": false,
  "data": null,
  "message": "Некорректно заполнены поля: equipmentId, description.",
  "error_code": "VALIDATION_ERROR"
}
```

### 2.3. Правила конверта

| Поле | Тип | Обязательность | Смысл |
|---|---|---|---|
| `success` | boolean | всегда | `true` — операция выполнена, `false` — ошибка |
| `data` | T или null | всегда | Полезная нагрузка; при ошибке `null` |
| `message` | string | всегда | Человекочитаемое сообщение на русском |
| `error_code` | string | только при ошибке | Машиночитаемый код |

Важно:

- клиент должен принимать решения по `success` и `error_code`, а не по тексту `message`;
- при `success: false` `data` всегда `null`;
- `message` не является стабильным API: тексты могут меняться;
- mock не выставляет HTTP-статус, реальный backend обязан отображать `error_code` в HTTP-статус (раздел 3);
- некоторые успешные операции возвращают `data: null` (например, `POST /auth/logout`);
- неизвестные поля в ответе клиент должен игнорировать;
- отсутствующее необязательное поле и поле со значением `null` нужно обрабатывать одинаково, если иное не указано.

### 2.4. Кэширование и сжатие

В mock нет `ETag`, `Cache-Control`, `Last-Modified`, gzip и conditional requests. Реальный backend должен явно определить политику кэширования; для оперативных данных (дашборд, заявки) разумны `no-store` или короткий TTL.

---

## 3. Ошибки и HTTP-статусы

### 3.1. Коды ошибок

| `error_code` | HTTP (рекомендуется) | Когда возникает |
|---|---:|---|
| `VALIDATION_ERROR` | 400 | Отсутствуют обязательные поля; неверный тип/формат; недопустимый enum; неверная календарная дата; неверный `group`; неизвестный материал в списании; некорректные `from`/`to` экспорта |
| `UNAUTHORIZED` | 401 | Нет access-токена; токен просрочен/повреждён/неверного типа; неверный email или пароль; неверный refresh-токен; пользователь из токена не найден/неактивен при refresh или защищённом запросе |
| `FORBIDDEN` | 403 | Роль не имеет права на операцию; мастер работает с чужим цехом; член бригады — с чужой бригадой; вход деактивированного пользователя |
| `NOT_FOUND` | 404 | Сущность по id не найдена; экспортная ссылка недействительна или истекла; неизвестный метод/путь |
| `CONFLICT` | 409 | Недопустимый переход статуса; удаление используемой сущности; недостаток материала; деактивация вида ТО с активным графиком; попытка деактивировать/понизить самого себя; повторная заявка по записи графика |
| `INTERNAL_ERROR` | 500 | Непредвиденное исключение внутри mock/backend |

Дополнительные коды клиента (не приходят с сервера):

| Код | HTTP | Смысл |
|---|---:|---|
| `NETWORK_ERROR` | 0 | Сеть недоступна, запрос не дошёл |
| `BAD_RESPONSE` | статус ответа | Ответ не является корректным JSON-конвертом |

### 3.2. Формат `VALIDATION_ERROR`

Сообщение имеет вид:

```text
Некорректно заполнены поля: field1, field2.
```

Список полей уникален, порядок — порядок проверки. Клиент может показывать сообщение целиком, но для подсветки полей должен ориентироваться на собственные правила либо на отдельный `details` (в текущем API его нет).

### 3.3. Особенности

- Неизвестный метод для известного пути, как правило, возвращает `NOT_FOUND`, а не `405 Method Not Allowed`. Исключение — запрос без токена: защищённый маршрут сначала вернёт `UNAUTHORIZED` независимо от метода.
- Неизвестный путь возвращает `NOT_FOUND` с сообщением «Маршрут ... не найден.».
- `NOT_FOUND` для сущностей формируется как «<Сущность> не найдена.»; тексты не нормативны.
- `409` не означает, что состояние частично изменилось: проверки выполняются до мутаций; однако транзакционность в mock не гарантируется при непредвиденных исключениях.
- `429 Too Many Requests`, `408`, `422`, `503` в mock не используются.

### 3.4. Отображение на клиенте

| Ситуация | Действие клиента |
|---|---|
| `401 UNAUTHORIZED` | Попытаться обновить токен; при неудаче очистить сессию и открыть вход |
| `403 FORBIDDEN` | Показать «Недостаточно прав», не повторять запрос |
| `404 NOT_FOUND` | Показать отсутствие объекта; обновить список/навигацию |
| `409 CONFLICT` | Показать сообщение и обновить состояние объекта |
| `400 VALIDATION_ERROR` | Показать ошибки полей |
| `500`/`NETWORK_ERROR` | Предложить повтор; учитывать идемпотентность |

Это рекомендуемая политика. Текущий web-клиент при неудачном refresh возвращает исходную ошибку и не очищает токены автоматически (см. 4.8); APK/desktop должны очищать сессию и открывать экран входа.

---

## 4. Авторизация и роли

### 4.1. Демо-учётные записи

Пароль всех учётных записей в mock: `toir2027`.

| Роль | Email | Зона ответственности |
|---|---|---|
| Администратор | `admin@toir-prof.ru` | полный доступ |
| Руководитель ТОиР | `egorov@toir-prof.ru`, `gromov@toir-prof.ru` | чтение, экспорт |
| Инженер по ТОиР | `belov@toir-prof.ru`, `zaytsev@toir-prof.ru` | справочники, график, заявки |
| Мастер цеха №1 | `ivanov@toir-prof.ru` | заявки и график, заявки — только WS-1 |
| Мастер цеха №2 | `petrov@toir-prof.ru` | заявки и график, заявки — только WS-2 |
| Мастер цеха №3 | `sidorov@toir-prof.ru` | заявки и график, заявки — только WS-3 |
| Член бригады №1 | `kuznetsov@toir-prof.ru`, `volkov@toir-prof.ru` | выполнение заявок BR-1 |
| Член бригады №2 | `morozov@toir-prof.ru` | выполнение заявок BR-2 |
| Член бригады №3 | `lebedev@toir-prof.ru` | выполнение заявок BR-3 |

### 4.2. Вход

`POST /auth/login`

```json
{
  "email": "admin@toir-prof.ru",
  "password": "toir2027"
}
```

Успех:

```json
{
  "success": true,
  "data": {
    "accessToken": "<token>",
    "refreshToken": "<token>",
    "user": {
      "id": "US-1",
      "email": "admin@toir-prof.ru",
      "fullName": "Администратор системы",
      "position": "Администратор",
      "role": "admin",
      "isActive": true,
      "createdAt": "2025-01-15T06:00:00.000Z"
    }
  },
  "message": "Вход выполнен."
}
```

Правила:

- `email` обрезается и приводится к нижнему регистру;
- пароль сравнивается с демо-паролем; в реальном backend — только хеш;
- неверная пара → `401 UNAUTHORIZED`;
- деактивированный пользователь с верным паролем → `403 FORBIDDEN`; при неверном пароле — `401 UNAUTHORIZED`;
- `role` в токене носит информационный характер; сервер авторизует по актуальной записи пользователя из БД;
- все успешные входы пишутся в аудит (`entityType: user`, `action: update`, `newValue: login`).

### 4.3. Токены

| Токен | TTL | Назначение |
|---|---:|---|
| access | 3600 секунд (1 час) | `Authorization: Bearer` для бизнес-запросов |
| refresh | 604800 секунд (7 суток) | только `POST /auth/refresh` |

Payload mock-токена:

```json
{
  "sub": "US-1",
  "role": "admin",
  "iat": 1796558400,
  "exp": 1796562000,
  "typ": "access"
}
```

`iat`/`exp` — пример для 2026-12-06; фактически токены подписываются по реальному `Date.now()`, а не по замороженному `MOCK_NOW`. TTL считается от реального текущего времени.

Правила проверки:

- подпись и срок действия;
- для бизнес-маршрутов требуется `typ: "access"`;
- для `/auth/refresh` требуется `typ: "refresh"`;
- access-токен нельзя использовать как refresh, и наоборот;
- токен без `typ` или с чужим `typ` отклоняется;
- refresh перечитывает пользователя из БД; если пользователь удалён/деактивирован → `401`.

Production-требования: настоящая криптоподпись, `iss`, `aud`, `alg`, защита секрета, ротация ключей. Mock-подпись — FNV-хеш, не безопасна.

### 4.4. Обновление сессии

`POST /auth/refresh`

```json
{ "refreshToken": "<refresh>" }
```

Успех возвращает новую пару и пользователя:

```json
{
  "success": true,
  "data": {
    "accessToken": "<new access>",
    "refreshToken": "<new refresh>",
    "user": { "id": "US-1", "role": "admin", "...": "..." }
  },
  "message": "Токен обновлён."
}
```

Отсутствующий или пустой `refreshToken` возвращает `401 UNAUTHORIZED`, а не `400 VALIDATION_ERROR`.

Ограничения mock:

- refresh-токен не отзывается и не ротируется: старый остаётся валидным до истечения;
- нет списка отозванных токенов;
- нет привязки к устройству/IP;
- повторный refresh возвращает новую пару, но не инвалидирует предыдущую.

### 4.5. Выход

`POST /auth/logout` — публичный маршрут.

```json
{ "success": true, "data": null, "message": "Вы вышли из системы." }
```

Сервер ничего не инвалидирует. Клиент обязан удалить оба токена и пользователя из хранилища. Для production нужен отзыв refresh-токена (или короткий список отзыва).

### 4.6. Текущий пользователь

`GET /auth/me` → `User`.

Требует access-токен. Используется для восстановления профиля после перезапуска приложения.

### 4.7. Публичные маршруты

Без `Authorization` доступны только:

- `POST /auth/login`;
- `POST /auth/refresh`;
- `POST /auth/logout`;
- `GET /export/file/:token` (токен ссылки сам является секретом).

Все остальные маршруты требуют валидный access-токен.

### 4.8. Клиентское поведение при 401

Веб-клиент `src/api/client.ts`:

1. Выполняет запрос с текущим access-токеном.
2. При `UNAUTHORIZED` (для не-auth путей) пытается обновить сессию через `POST /auth/refresh` с сохранённым refresh-токеном.
3. Обновление выполняется один раз для параллельных запросов (single-flight).
4. После успешного обновления запрос повторяется один раз.
5. Если refresh не удался, возвращается исходная ошибка; токены автоматически не очищаются.

Android/desktop должны повторить эту логику, но при неудачном refresh очищать сессию и переводить пользователя на экран входа.

### 4.9. Хранение токенов

Веб-клиент использует `localStorage`:

| Ключ | Значение |
|---|---|
| `toir.accessToken` | access-токен |
| `toir.refreshToken` | refresh-токен |
| `toir.user` | JSON пользователя |

Для APK/desktop использовать защищённое хранилище (Android Keystore, Windows Credential Manager, macOS Keychain). `localStorage` в web уязвим к XSS.

---

## 5. Матрица прав

Обозначения: `ALL` — любой активный аутентифицированный пользователь; `—` — запрещено; «свой» — ограничение по цеху/бригаде.

| Операция | admin | manager | engineer | master | brigade_member |
|---|:---:|:---:|:---:|:---:|:---:|
| Вход/refresh/logout | публично | публично | публично | публично | публично |
| Чтение справочников, заявок, графика, дашборда, аналитики, поиска, уведомлений | да | да | да | да | да |
| `GET /users` | да | — | — | — | — |
| `PUT /users/:id` | да | — | — | — | — |
| Экспорт `POST /export/report` | да | да | да | да | да |
| Оборудование: создание/изменение/удаление | да | — | да | — | — |
| Материалы: создание/изменение | да | — | да | — | — |
| Виды ТО: создание/изменение/деактивация | да | — | да | — | — |
| График ТО: создание/изменение/удаление | да | — | да | да* | — |
| График ТО: `create-request` | да | — | да | да, свой цех | — |
| Заявки: создание/изменение/удаление/назначение/отмена | да | — | да | да, свой цех | — |
| Заявки: старт | да | — | — | да, свой цех | да, своя бригада |
| Заявки: завершение | да | — | — | да, свой цех | да, своя бригада |
| Заявки: закрытие | да | — | — | да, свой цех | — |

`*` — в mock мастер может создавать/изменять/удалять записи графика любого цеха: проверка цеха есть только у `create-request` и у операций с заявками. Это известный разрыв, см. раздел 15.

Дополнительно:

- чтение заявок, оборудования, графика и справочников не ограничено цехом для мастера и бригады;
- `manager` — роль только для чтения и экспорта;
- `admin` не ограничен цехом;
- `brigade_member` не может создавать/редактировать заявки, но может начинать и завершать заявки своей бригады;
- `GET /brigades` и `GET /search` доступны всем ролям и возвращают данные пользователей (см. ограничения).

---

## 6. Матрица эндпоинтов

Всего: **53 операции** (метод + путь), **42 уникальных пути**, включая 4 публичных.

Обозначения в таблицах:

- `ALL` — любой активный аутентифицированный пользователь;
- `Paginated<T>` — `{ items, total, page, pageSize }`;
- `?` — необязательный параметр/поле;
- `*` — обязательное поле body;
- `csv` — список значений через запятую.

### 6.1. Auth

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| POST | `/auth/login` | публично | body: `email*`, `password*` | `{ accessToken, refreshToken, user }` | 401 при неверной паре, 403 при деактивации |
| POST | `/auth/refresh` | публично | body: `refreshToken*` | `{ accessToken, refreshToken, user }` | Только `typ=refresh`; старый refresh не отзывается |
| POST | `/auth/logout` | публично | — | `null` | Ничего не инвалидирует |
| GET | `/auth/me` | ALL | — | `User` | Текущий пользователь |

### 6.2. Equipment

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/equipment` | ALL | `search?`, `status?` (csv), `workshopId?`/`workshopIds?` (csv), `page?`, `pageSize?` | `Paginated<Equipment>` | Сортировка по `id` возрастанию |
| POST | `/equipment` | admin, engineer | body: `name*`, `model*`, `workshopId*`, `commissioningDate*`; `inventoryNumber?`, `factoryNumber?`, `startDate?`, `location?`, `status?`, `manufacturer?`, `warrantyUntil?`, `passportUrl?` | `Equipment` | `status` по умолчанию `active`; `inventoryNumber` по умолчанию = `id`; создаётся событие статуса |
| GET | `/equipment/status-summary` | ALL | — | `EquipmentStatusSlice[]` | Фиксированный порядок: active, repair, idle, decommissioned |
| GET | `/equipment/:id` | ALL | — | `{ equipment, workshop, history, workOrders, schedule, totalDowntimeHours }` | `history` — по возрастанию `changedAt`; `workOrders` — по убыванию `createdAt`; `schedule` — по убыванию `plannedDate` |
| PUT | `/equipment/:id` | admin, engineer | body: любые поля из create; `comment?` для события статуса | `Equipment` | Валидация до мутации; смена статуса создаёт событие |
| DELETE | `/equipment/:id` | admin, engineer | — | `{ id }` | 409 при активных заявках или активных записях графика; удаляет события статусов и все записи графика |

Особенности удаления оборудования:

- исторические заявки не удаляются и остаются с `equipmentId` на удалённый объект;
- `scheduleEntryId` исторических заявок может стать «висячим»;
- `inventoryNumber` не проверяется на уникальность.

### 6.3. Maintenance types

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/maintenance-types` | ALL | `isActive?` (`1/0/true/false`) | `MaintenanceType[]` | Без пагинации; порядок хранения |
| POST | `/maintenance-types` | admin, engineer | body: `name*`, `periodicityDays*`, `durationHours*`; `description?`, `requiresStop?`, `isActive?` | `MaintenanceType` | `periodicityDays >= 0`, `durationHours > 0`; генерируется `TO-N` |
| PUT | `/maintenance-types/:id` | admin, engineer | body: те же поля, частично | `MaintenanceType` | Деактивация блокируется при активных записях графика; обновление атомарно |
| DELETE | `/maintenance-types/:id` | admin, engineer | — | `MaintenanceType` | Не удаляет, а ставит `isActive=false`; блокируется при активных записях графика |

### 6.4. Maintenance schedule

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/maintenance-schedule` | ALL | `equipmentId?` (csv), `status?` (csv), `maintenanceTypeId?` (csv), `workshopId?`/`workshopIds?`, `from?`, `to?`, `search?`, `page?`, `pageSize?` | `Paginated<ScheduleRow>` | Сортировка `plannedDate` возр., затем `id` численно |
| GET | `/maintenance-schedule/upcoming` | ALL | `days?` (по умолчанию 7) | `ScheduleRow[]` | Сегодня..сегодня+days; исключает `done`/`canceled`; без пагинации и фильтра цеха |
| GET | `/maintenance-schedule/overdue` | ALL | — | `ScheduleRow[]` | Все просроченные; в ответе `status` принудительно `overdue` (запись в БД не меняется); без пагинации и фильтра цеха |
| POST | `/maintenance-schedule` | admin, engineer, master | body: `equipmentId*`, `maintenanceTypeId*`, `plannedDate*`; `brigadeId?`, `status?`, `note?` | `MaintenanceScheduleEntry` | Статус по умолчанию `planned`; тип ТО не проверяется на активность; мастер не ограничен цехом |
| PUT | `/maintenance-schedule/:id` | admin, engineer, master | body: поля выше, частично, включая `status` | `MaintenanceScheduleEntry` | Нет проверки переходов; можно поставить любой статус; мастер не ограничен цехом |
| DELETE | `/maintenance-schedule/:id` | admin, engineer, master | — | `{ id }` | 409, если есть активная связанная заявка |
| POST | `/maintenance-schedule/:id/create-request` | admin, engineer, master | body: — | `WorkOrder` | 409 для `done`/`canceled` или активной связанной заявки; мастер — только свой цех; создаёт плановую заявку |

`ScheduleRow` = запись графика + `equipmentName`, `equipmentModel`, `equipmentInventoryNumber`, `workshopId`, `maintenanceTypeName`, `brigadeCode?`.

### 6.5. Work orders

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/work-orders` | ALL | `status?`, `priority?`, `type?`, `equipmentId?`, `brigadeId?` (csv), `workshopId?`/`workshopIds?`, `overdue=1`, `search?`, `sort?`, `order?`, `page?`, `pageSize?` | `Paginated<WorkOrderListItem>` | `from`/`to` не поддерживаются и игнорируются |
| POST | `/work-orders` | admin, engineer, master | body: `equipmentId*`, `type*`, `priority*`, `description*`; `reason?`, `brigadeId?`, `plannedStart?`, `plannedEnd?` | `WorkOrder` | Всегда создаётся в статусе `created`; `brigadeId` сохраняется, но не переводит в `assigned`; мастер — только свой цех |
| GET | `/work-orders/:id` | ALL | — | `{ workOrder, timeline, materials, equipment, brigade, createdBy }` | `workOrder.isOverdue`; таймлайн по возрастанию `changedAt`; материалы — записи списаний с `materialName`, `unit` |
| PUT | `/work-orders/:id` | admin, engineer, master | body: `description?`, `reason?`, `type?`, `priority?`, `brigadeId?`, `plannedStart?`, `plannedEnd?` | `WorkOrder` | 409 для `completed`/`closed`/`canceled`; статус не меняется; мастер — свой цех |
| DELETE | `/work-orders/:id` | admin, engineer, master | — | `{ id }` | Только статус `created`; удаляет и события статусов; мастер — свой цех |
| POST | `/work-orders/:id/assign` | admin, engineer, master | body: `brigadeId*` | `WorkOrder` | Бригада должна существовать и быть активной; переход в `assigned`; мастер — свой цех |
| POST | `/work-orders/:id/start` | admin, master, brigade_member | body: — | `WorkOrder` | Переход в `in_progress`; оборудование не должно быть `decommissioned`; оборудование переводится в `repair`; мастер — свой цех, бригада — своя |
| POST | `/work-orders/:id/complete` | admin, master, brigade_member | body: `report*`; `materials?`: `[{ materialId, quantity }]` | `WorkOrder` | Только из `in_progress`; списание материалов; `downtimeHours`; уведомление о необходимости закрытия; скоупы как у start |
| POST | `/work-orders/:id/close` | admin, master | body: — | `WorkOrder` | Только из `completed`; освобождает оборудование, если нет других активных заявок; мастер — свой цех |
| POST | `/work-orders/:id/cancel` | admin, engineer, master | body: `reason?` | `WorkOrder` | Разрешён из активных статусов; освобождает оборудование; мастер — свой цех |

`WorkOrderListItem` = `WorkOrder` + `equipmentName`, `equipmentModel`, `brigadeCode?`, `createdByName`, `isOverdue`.

### 6.6. Materials

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/materials` | ALL | `search?`, `lowStock=1`/`true` | `Material[]` | Без пагинации; порядок хранения |
| POST | `/materials` | admin, engineer | body: `name*`, `unit*`, `quantity*`, `minQuantity*`, `price*`; `storagePlace?`, `supplier?` | `Material` | `name` ≥ 2 символов; числа ≥ 0; `storagePlace` по умолчанию «Склад №1»; генерируется `M-NNN`/`М-NNN` |
| PUT | `/materials/:id` | admin, engineer | body: те же поля, частично | `Material` | Прямое изменение остатка без отдельного документа списания |

Отдельного `DELETE /materials/:id` и отдельного эндпоинта списания нет. Списание выполняется только через `POST /work-orders/:id/complete`.

### 6.7. Brigades

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/brigades` | ALL | — | `BrigadeRow[]` | `Brigade` + `workshopName`, `activeOrders`, `loadPct`, `members`; без пагинации |

`activeOrders` считается по статусам `created`, `assigned`, `in_progress`, `awaiting_parts`. `loadPct = min(100, round(activeOrders / 5 * 100))`.

### 6.8. Users

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/users` | admin | `role?`, `search?` | `User[]` | Без пагинации; включая неактивных; поиск по ФИО, email, должности |
| PUT | `/users/:id` | admin | body: `role?`, `isActive?` (хотя бы одно) | `User` | Нельзя снять с себя admin и нельзя деактивировать себя |

Нет создания, удаления, смены пароля и сброса пароля.

### 6.9. Dashboard

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/dashboard` | ALL | — | `DashboardPayload` | Query игнорируется |
| GET | `/dashboard/violations` | ALL | — | `Violation[]` | Нарушения и просрочки |
| GET | `/analytics/dashboard` | ALL | — | `DashboardPayload` | Полный алиас `/dashboard` |

### 6.10. Analytics

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/analytics/requests-by-status` | ALL | `period?`, `from?`, `to?`, `workshopId?`/`workshopIds?`, `type?`/`workOrderType?`, `equipmentId?` | `RequestsByStatusRow[]` | Период по умолчанию — месяц; фильтр по `createdAt`; 7 строк в фиксированном порядке |
| GET | `/analytics/requests-slices` | ALL | `period?`, `from?`, `to?`, `workshopId?`/`workshopIds?`, `type?`/`workOrderType?`, `equipmentId?`, `group=type|priority` | `SliceItem[]` | По умолчанию `type`; неверный `group` → 400 |
| GET | `/analytics/downtime` | ALL | `period?`, `from?`, `to?`, `workshopId?`/`workshopIds?`, `type?`/`workOrderType?`, `equipmentId?` | `{ dynamics, top }` | Период по умолчанию — месяц; учитываются заявки с `downtimeHours > 0` и `actualEnd` в периоде; `top` — до 10 |
| GET | `/analytics/downtime/:equipmentId` | ALL | — | `DowntimeDetailRow[]` | Без периода; все простои оборудования; сортировка по дате убыванию; 404 для неизвестного оборудования |
| GET | `/analytics/materials` | ALL | `period?`, `from?`, `to?`, `workshopId?`/`workshopIds?`, `type?`/`workOrderType?`, `equipmentId?`, `materialId?` | `MaterialUsageRow[]` | Период по умолчанию — год; группировка по материалу; сортировка по стоимости убыванию |
| GET | `/analytics/schedule-completion` | ALL | `period?`, `from?`, `to?`, `workshopId?`/`workshopIds?` | `{ rows, byWorkshop, calendar }` | Период по умолчанию — год; `canceled` исключается; строки по всем видам ТО |
| GET | `/analytics/brigades` | ALL | `period?`, `from?`, `to?`, `workshopId?`/`workshopIds?` | `BrigadeEfficiencyRow[]` | Период по умолчанию — год; завершённые — по `actualEnd`; активные — без периода |

Общие правила аналитики:

- `from`/`to` переопределяют соответствующую границу периода;
- границы включительные;
- неверные даты молча игнорируются (не 400);
- пагинации нет;
- `workshopIds` и `workshopId` объединяются;
- `workOrderType` и `type` равнозначны в заявках, простоях и материалах; значение `all` игнорируется;
- `equipmentId` фильтрует по оборудованию заявки в заявках, простоях и материалах;
- `schedule-completion` и `brigades` принимают только `period`/`from`/`to` и фильтр цеха, остальные параметры игнорируются.

Значения `period`:

| `period` | Границы |
|---|---|
| `day` | текущие сутки |
| `week` | последние 7 дней, включая сегодня |
| `month` | текущий календарный месяц (по умолчанию для заявок и простоев) |
| `quarter` | текущий календарный квартал |
| `year` | текущий календарный год (по умолчанию для материалов, графика и бригад) |

Если `period` не передан, используется значение по умолчанию для эндпоинта. Неизвестное значение `period` трактуется как `month` (не как значение по умолчанию эндпоинта).

### 6.11. Search

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/search` | ALL | `q?` | `{ workOrders, equipment, users }` | Пустой `q` → пустые массивы; до 5 каждого типа; регистронезависимый поиск |

Поиск:

- заявки: номер, описание, название/модель оборудования;
- оборудование: название, модель, инвентарный номер;
- пользователи: ФИО, email, должность (включая неактивных).

Причина заявки в глобальном поиске **не участвует**; она учитывается только в `GET /work-orders?search=...`.

`users` возвращаются всем аутентифицированным ролям, хотя `GET /users` доступен только admin. Это ограничение mock/приватности.

### 6.12. Notifications

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| GET | `/notifications` | ALL | `unread=1`/`true` | `AppNotification[]` | Сортировка `createdAt` убыванию; уведомления общие для всех пользователей |
| POST | `/notifications/read-all` | ALL | — | `{ updated }` | Помечает прочитанными все уведомления |
| POST | `/notifications/:id/read` | ALL | — | `AppNotification` | 404 для неизвестного id |

Уведомления создаются:

- при создании критической заявки;
- при завершении заявки (требуется закрытие);
- seed-данные содержат также уведомления о низком остатке, графике и оборудовании, но API не создаёт их автоматически.

### 6.13. Export

| Метод | Путь | Права | Query / Body | Ответ | Примечания |
|---|---|---|---|---|---|
| POST | `/export/report` | ALL | body: `type*`, `format*`; `from?`, `to?`, `workshopId?` | `ExportLink` | `type`: requests/downtime/materials/schedule; `format`: pdf/csv; ссылка живёт 15 секунд |
| GET | `/export/file/:token` | публично | — | `ExportFilePayload` | Не бинарный файл, а JSON с содержимым; после истечения — 404 |

Подробности — в разделе 12.

---

## 7. Ключевые объекты и enum-значения

### 7.1. Enums

```ts
type UserRole = 'admin' | 'manager' | 'engineer' | 'master' | 'brigade_member';

type EquipmentStatus = 'active' | 'repair' | 'idle' | 'decommissioned';

type ScheduleStatus = 'planned' | 'assigned' | 'in_progress' | 'done' | 'overdue' | 'canceled';

type WorkOrderStatus =
  | 'created' | 'assigned' | 'in_progress' | 'awaiting_parts'
  | 'completed' | 'closed' | 'canceled';

type WorkOrderType = 'planned' | 'emergency' | 'current';

type Priority = 'low' | 'medium' | 'high' | 'critical';

type NotificationSeverity = 'info' | 'warning' | 'critical';

type AnalyticsPeriod = 'day' | 'week' | 'month' | 'quarter' | 'year';

type ExportType = 'requests' | 'downtime' | 'materials' | 'schedule';
type ExportFormat = 'pdf' | 'csv';
```

Русские подписи (для UI, не для бизнес-логики):

| Enum | Значения |
|---|---|
| `UserRole` | admin — Администратор; manager — Руководитель ТОиР; engineer — Инженер по ТОиР; master — Мастер цеха; brigade_member — Член бригады |
| `EquipmentStatus` | active — В работе; repair — В ремонте; idle — В простое; decommissioned — Выведено |
| `ScheduleStatus` | planned — Запланировано; assigned — Назначено; in_progress — Выполняется; done — Выполнено; overdue — Просрочено; canceled — Отменено |
| `WorkOrderStatus` | created — Создана; assigned — Назначена; in_progress — В работе; awaiting_parts — Ожидает материалов; completed — Выполнена; closed — Закрыта; canceled — Отменена |
| `WorkOrderType` | planned — Плановая; emergency — Аварийная; current — Текущая |
| `Priority` | low — Низкий; medium — Средний; high — Высокий; critical — Критический |

### 7.2. Пользователь и справочники

```ts
interface Workshop {
  id: string;        // WS-1
  shortName: string; // Цех №1
  name: string;      // Цех №1 · Механосборочный цех
}

interface User {
  id: string;
  email: string;
  phone?: string;
  fullName: string;
  position: string;
  role: UserRole;
  workshopId?: string;
  brigadeId?: string;
  isActive: boolean;
  createdAt: string;
}

interface Brigade {
  id: string;
  code: string;
  name: string;
  specialization: string;
  workshopId?: string;
  memberIds: string[];
  isActive: boolean;
}

interface BrigadeRow extends Brigade {
  workshopName: string;
  activeOrders: number;
  loadPct: number;
  members: User[];
}
```

### 7.3. Оборудование

```ts
interface Equipment {
  id: string;
  inventoryNumber: string;
  name: string;
  model: string;
  factoryNumber?: string;
  commissioningDate: string; // YYYY-MM-DD
  startDate?: string;        // YYYY-MM-DD
  workshopId: string;
  location?: string;
  status: EquipmentStatus;
  manufacturer?: string;
  warrantyUntil?: string;    // YYYY-MM-DD
  passportUrl?: string;
  createdAt: string;
  updatedAt: string;
}

interface EquipmentStatusEvent {
  id: string;
  equipmentId: string;
  status: EquipmentStatus;
  changedAt: string;
  comment?: string;
}

interface EquipmentStatusSlice {
  status: EquipmentStatus;
  count: number;
}
```

`GET /equipment/:id` возвращает дополнительно `workshop: Workshop | null` и `totalDowntimeHours: number` (сумма `downtimeHours` по заявкам оборудования).

### 7.4. Виды ТО и график

```ts
interface MaintenanceType {
  id: string;                // TO-1
  name: string;
  description: string;
  periodicityDays: number;   // 0 — по факту
  durationHours: number;
  requiresStop: boolean;
  isActive: boolean;
}

interface MaintenanceScheduleEntry {
  id: string;
  equipmentId: string;
  maintenanceTypeId: string;
  plannedDate: string;       // YYYY-MM-DD
  status: ScheduleStatus;
  brigadeId?: string;
  createdAt: string;
  note?: string;
}

interface ScheduleRow extends MaintenanceScheduleEntry {
  equipmentName: string;
  equipmentModel: string;
  equipmentInventoryNumber: string;
  workshopId: string;
  maintenanceTypeName: string;
  brigadeCode?: string;
}
```

### 7.5. Заявки

```ts
interface WorkOrder {
  id: string;
  number: string;              // Z-2027-0012
  equipmentId: string;
  workshopId: string;
  type: WorkOrderType;
  priority: Priority;
  status: WorkOrderStatus;
  description: string;
  reason?: string;
  brigadeId?: string;
  createdById: string;
  createdAt: string;
  plannedStart?: string;
  plannedEnd?: string;
  actualStart?: string;
  actualEnd?: string;
  completionReport?: string;
  downtimeHours?: number;
  scheduleEntryId?: string;
  updatedAt: string;
}

interface WorkOrderListItem extends WorkOrder {
  equipmentName: string;
  equipmentModel: string;
  brigadeCode?: string;
  createdByName: string;
  isOverdue: boolean;
}

interface WorkOrderStatusEvent {
  id: string;
  workOrderId: string;
  status: WorkOrderStatus;
  changedById: string;
  changedAt: string;
  comment?: string;
}

interface WorkOrderDetail {
  workOrder: WorkOrder & { isOverdue: boolean };
  timeline: WorkOrderStatusEvent[];
  materials: Array<MaterialWriteOff & { materialName: string; unit: string }>;
  equipment: Equipment | null;
  brigade: Brigade | null;
  createdBy: User | null;
}
```

### 7.6. Материалы

```ts
interface Material {
  id: string;
  code: string;
  name: string;
  unit: string;
  quantity: number;     // остаток
  minQuantity: number;
  price: number;        // ₽ за единицу
  storagePlace: string;
  supplier?: string;
}

interface MaterialWriteOff {
  id: string;
  workOrderId: string;
  materialId: string;
  quantity: number;
  priceAtWriteOff: number;
  createdAt: string;
  comment?: string;
  writtenOffById: string;
}
```

### 7.7. Уведомления и экспорт

```ts
interface AppNotification {
  id: string;
  type: 'work_order' | 'schedule' | 'equipment' | 'material' | 'system';
  title: string;
  body: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
  severity: NotificationSeverity;
}

interface ExportLink {
  url: string;        // /export/file/<token> — относительный путь
  expiresAt: string;  // ISO
}

interface ExportFilePayload {
  filename: string;
  mimeType: string;
  content: string;
  size: number;       // длина строки, не байты
  expiresAt: string;
}
```

### 7.8. Пагинация и дашборд

```ts
interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

interface DashboardKpis {
  equipmentTotal: number;
  equipmentInRepair: number;
  activeWorkOrders: number;
  overdueWorkOrders: number;
  completedThisMonth: number;
  completionRatePct: number;
  downtimeHoursMonth: number;
  downtimeTrendPct: number;
  avgCompletionDays: number;
  avgCompletionTrendDays: number;
  scheduleCompletionPct: number;
  scheduleMonthPlan: number;
}

interface DashboardPayload {
  kpis: DashboardKpis;
  equipmentStatus: EquipmentStatusSlice[];
  requestsByWorkshop: Array<{ workshopId: string; created: number; completed: number }>;
  dynamics30d: Array<{ date: string; created: number; completed: number }>;
  downtimeTop: Array<{ equipmentId: string; label: string; hours: number }>;
  violations: Violation[];
  recentWorkOrders: WorkOrder[];
}

interface Violation {
  id: string;
  kind: 'overdue_request' | 'expiring_request' | 'interval_exceeded' | 'overdue_maintenance';
  severity: 'critical' | 'warning';
  text: string;
  link: string;
}
```

### 7.9. Аналитика

```ts
interface RequestsByStatusRow {
  status: WorkOrderStatus;
  count: number;
  pct: number;
  avgDays: number;
}

interface SliceItem {
  label: string;
  value: number;
}

interface DowntimeDynamicsPoint {
  date: string;  // YYYY-MM-DD
  hours: number;
}

interface DowntimeRow {
  equipmentId: string;
  workshopId: string;
  hours: number;
  pct: number;
  reason: string;
}

interface DowntimeDetailRow {
  workOrderNumber: string;
  date: string;
  hours: number;
  reason: string;
}

interface MaterialUsageRow {
  materialId: string;
  name: string;
  unit: string;
  quantity: number;
  cost: number;
  budgetPct: number;
  workOrderNumbers: string[];
}

interface ScheduleCompletionRow {
  maintenanceTypeId: string;
  planned: number;
  done: number;
  pct: number;
  overdue: number;
}

interface WorkshopScheduleCompletion {
  workshopId: string;
  planned: number;
  done: number;
  pct: number;
}

interface BrigadeEfficiencyRow {
  brigadeId: string;
  workshopId: string;
  completed: number;
  avgDays: number;
  loadPct: number;
  overdue: number;
  rating: number; // 0..5
}
```

Ответы-обёртки:

- `GET /analytics/downtime` → `{ dynamics: DowntimeDynamicsPoint[], top: DowntimeRow[] }`;
- `GET /analytics/schedule-completion` → `{ rows: ScheduleCompletionRow[], byWorkshop: WorkshopScheduleCompletion[], calendar: MaintenanceScheduleEntry[] }`.

---

## 8. Пагинация, фильтры, сортировка

### 8.1. Пагинация

Пагинация есть только у:

- `GET /equipment`;
- `GET /maintenance-schedule`;
- `GET /work-orders`.

Параметры:

| Параметр | По умолчанию | Ограничение |
|---|---:|---:|
| `page` | 1 | нечисловое/≤0 → 1; дробное округляется вниз, минимум 1 |
| `pageSize` | 25 | нечисловое/≤0 → 25; больше 200 → 200; дробное округляется вниз, минимум 1 |

Ответ:

```json
{ "items": [], "total": 0, "page": 1, "pageSize": 25 }
```

Правила:

- `total` — общее число записей после фильтрации;
- страница за пределами данных возвращает пустой `items`, но корректные `total`, `page`, `pageSize`;
- порядок внутри страницы должен быть стабильным; для этого в API добавлены tie-breaker'ы;
- клиенты не должны запрашивать `pageSize` больше 200: фактический размер будет урезан. Это особенно важно для отчётов, которые сейчас запрашивают 500/1000 (см. ограничения).

### 8.2. Фильтры

Общие правила:

- несколько значений передаются через запятую: `status=created,assigned`;
- значения enum чувствительны к регистру (используйте нижний регистр);
- пустая строка обычно эквивалентна отсутствию параметра;
- `workshopId` и `workshopIds` взаимозаменяемы и объединяются;
- неизвестные query-параметры игнорируются (кроме явно описанных ошибок);
- фильтры не влияют на права: чтение всё равно проверяется по токену.

| Эндпоинт | Параметры фильтрации |
|---|---|
| `GET /equipment` | `search` (название/модель/инв. номер), `status` (csv), `workshopId/workshopIds` |
| `GET /maintenance-types` | `isActive` (`1/0/true/false`) |
| `GET /maintenance-schedule` | `equipmentId` (csv), `status` (csv), `maintenanceTypeId` (csv), `workshopId/workshopIds`, `from/to` по `plannedDate`, `search` по оборудованию |
| `GET /work-orders` | `status`, `priority`, `type`, `equipmentId`, `brigadeId` (csv), `workshopId/workshopIds`, `overdue=1`, `search` по номеру/описанию/причине/оборудованию |
| `GET /materials` | `search` (название/код/место хранения), `lowStock=1/true` (`quantity <= minQuantity`) |
| `GET /users` | `role`, `search` (ФИО/email/должность) |
| `GET /analytics/requests-by-status`, `/requests-slices`, `/downtime`, `/materials` | `period`, `from`, `to`, `workshopId/workshopIds`, `type/workOrderType`, `equipmentId`; для материалов ещё `materialId` |
| `GET /analytics/schedule-completion`, `/analytics/brigades` | `period`, `from`, `to`, `workshopId/workshopIds` |
| `GET /analytics/downtime/:equipmentId` | фильтры игнорируются |
| `GET /notifications` | `unread=1/true` |

Особые случаи:

- `GET /work-orders` **не поддерживает** `from`/`to`: они игнорируются. Отчёт по заявкам фильтрует дату на клиенте после загрузки;
- `GET /maintenance-schedule` обрезает `from`/`to` до 10 символов и сравнивает строки с `plannedDate`; календарная валидность не проверяется;
- `GET /analytics/*`, кроме `GET /analytics/downtime/:equipmentId`, принимает `from`/`to` как дату или ISO-строку; неверное значение молча игнорируется;
- `GET /export/report` проверяет первые 10 символов `from`/`to` как календарную дату; остаток строки не проверяется, поэтому `2027-03-09T12:00:00Z` допустим, а `2027-02-30` — нет;
- `overdue=1` у заявок срабатывает только на строку `1`, не на `true`.

### 8.3. Сортировка заявок

`GET /work-orders`:

| Параметр | Значение |
|---|---|
| `sort` | `createdAt`, `updatedAt`, `plannedEnd`, `priority`, `number`; суффикс `_asc`/`_desc` |
| `order` | `asc` или `desc`; `asc` имеет приоритет |

Алгоритм:

1. Ключ — часть `sort` до `_`; неизвестный ключ → `createdAt`.
2. Направление: `asc`, если суффикс `_asc` **или** `order=asc`; иначе `desc`.
3. По умолчанию: `createdAt_desc` — новые сверху.
4. При равенстве ключей — по `number` возрастанию (добавлено для стабильности).
5. `plannedEnd` отсутствует → `0` (в `desc` такие записи в конце, в `asc` — в начале).
6. `priority`: low=1, medium=2, high=3, critical=4; `priority_desc` — сначала critical.

Другие сортировки:

- оборудование — `id` возрастание;
- график, upcoming, overdue — `plannedDate` возрастание, затем `id` численно;
- история оборудования — `changedAt` возрастание;
- заявки оборудования — `createdAt` убывание;
- график оборудования — `plannedDate` убывание;
- уведомления — `createdAt` убывание;
- материалы/бригады/пользователи — порядок хранения (seed/добавление);
- аналитика — согласно описанию строк.

---

## 9. Даты, время, деньги, идентификаторы

### 9.1. Форматы

| Тип | Формат | Пример | Где используется |
|---|---|---|---|
| Момент времени | ISO 8601, UTC (`...Z`) | `2027-03-09T09:00:00.000Z` | `createdAt`, `updatedAt`, `changedAt`, `actualStart/End`, `expiresAt` |
| Дата без времени | `YYYY-MM-DD` | `2027-03-09` | `commissioningDate`, `startDate`, `warrantyUntil`, `plannedDate`, фильтры `from/to` |
| Деньги | number, ₽ | `850.5` | `price`, `priceAtWriteOff`, `cost` |
| Проценты | number 0..100 | `37.5` | `pct`, `budgetPct`, `completionRatePct`, `loadPct` |
| Часы | number, 1 знак | `10.5` | `downtimeHours`, `hours` |
| Количество | number | `2`, `0.25` | `quantity` |

`from`/`to` в аналитике принимают как `YYYY-MM-DD`, так и ISO-строку; в экспорте берутся первые 10 символов. Для календарных полей (`commissioningDate`, `plannedDate`, `warrantyUntil` и т. п.) используется строгая проверка `YYYY-MM-DD`.

`plannedStart`/`plannedEnd` заявки возвращаются в том виде, в котором их передал клиент (seed и `create-request` используют ISO UTC). Если клиент передал строку без зоны, она не нормализуется и может трактоваться иначе разными клиентами; в production такие поля нужно хранить в UTC.

### 9.2. Часовой пояс

- mock использует локальный часовой пояс среды выполнения для определения «дня» (`localDay`, `startOfDay`, `endOfDay`);
- `MOCK_NOW` задан как `2027-03-09T12:00:00` без `Z`, то есть в локальном времени;
- при сериализации `Date.toISOString()` выдаёт UTC;
- в результате границы дня зависят от часового пояса браузера/машины.

Примеры в этом документе приведены для `UTC+3` (Москва). В другой таймзоне те же seed-значения сдвинутся. Для production необходимо зафиксировать часовой пояс предприятия (например, `Europe/Moscow`) на сервере и документировать его. Клиенты не должны вычислять бизнес-границы периода самостоятельно; лучше отправлять `from`/`to` и получать готовые агрегаты.

### 9.3. «Сейчас» в mock

`MOCK_NOW = 2027-03-09T12:00:00` (локальное время; при `UTC+3` это `2027-03-09T09:00:00.000Z`). Все временные метки, которые API создаёт при мутациях (`createdAt`, `updatedAt`, `changedAt`, `actualStart`, `actualEnd`, аудит, уведомления), выставляются через `nowIso()` от этой даты, поэтому:

- `createdAt` новых записей одинаковы;
- `actualStart`/`actualEnd` и `downtimeHours` считаются от замороженного времени;
- отчёты и имена экспортных файлов датируются `2027-03-09`.

При этом TTL access/refresh-токенов и экспортной ссылки считается по реальному `Date.now()`, а не по `MOCK_NOW`. Поэтому `iat`/`exp` токена и `expiresAt` ссылки не соответствуют 2027 году. Это особенность mock.

Реальный backend обязан использовать реальное серверное время и не полагаться на клиентские часы.

### 9.4. Идентификаторы

| Сущность | Формат | Пример | Генерация |
|---|---|---|---|
| Пользователь | `US-N` | `US-1` | seed, без создания |
| Оборудование | `EQ-NNN` | `EQ-001` | max+1 |
| Вид ТО | `TO-N` | `TO-1` | max+1 |
| Запись графика | `MS-N` | `MS-1` | max+1 |
| Заявка | `Z-YYYY-NNNN` | `Z-2027-0026` | max+1 в рамках года |
| Материал | `M-NNN` / код `М-NNN` | `M-011` | max+1 |
| Бригада | `BR-N` | `BR-1` | seed |
| Уведомление | `NF-N` | `NF-7` | max+1 |
| Списание | `MR-N` | `MR-39` | max+1 |
| Событие заявки | `WOE-N` | `WOE-100` | последовательность |
| Событие оборудования | `ESE-N` | `ESE-40` | max+1 |
| Аудит | `AU-N` | `AU-1` | max+1 |

Важно:

- у заявки `id === number` (для seed и новых записей);
- ID человекочитаемые, не UUID;
- генерация max+1 не защищена от гонок; в production нужны последовательности/уникальные индексы;
- `inventoryNumber` не гарантирует уникальность;
- клиент не должен генерировать ID и номер заявки.

### 9.5. Пустые значения

- необязательные поля могут отсутствовать или быть `undefined` (в JSON — отсутствовать);
- в detail-объектах отсутствующие связи могут быть `null` (`equipment`, `brigade`, `createdBy`);
- пустые строки в query обычно игнорируются;
- пустой `reason`/`note` превращается в `undefined`;
- `data: null` допустим для успешных операций без полезной нагрузки.

---

## 10. Доменные инварианты и переходы статусов

### 10.1. Машина статусов заявки

Разрешённые переходы (серверная таблица `WORK_ORDER_TRANSITIONS`):

| Из \ В | assigned | in_progress | awaiting_parts | completed | closed | canceled |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| created | да | — | — | — | — | да |
| assigned | — | да | да | — | — | да |
| in_progress | — | — | да | да | — | да |
| awaiting_parts | да | да | — | — | — | да |
| completed | — | — | — | — | да | — |
| closed | — | — | — | — | — | — |
| canceled | — | — | — | — | — | — |

API-операции:

| Операция | Требуемый статус | Новый статус | Дополнительно |
|---|---|---|---|
| `assign` | created, awaiting_parts | assigned | `brigadeId` обязателен, бригада активна |
| `start` | assigned, awaiting_parts | in_progress | оборудование не `decommissioned`; `actualStart=now`; оборудование → `repair` |
| `complete` | in_progress | completed | `report` обязателен; материалы списываются; `actualEnd=now`; `downtimeHours`; уведомление |
| `close` | completed | closed | освобождение оборудования, если нет других активных заявок |
| `cancel` | created, assigned, in_progress, awaiting_parts | canceled | причина необязательна; освобождение оборудования |

Ограничения:

- перехода в `awaiting_parts` через API нет: статус встречается только в seed-данных и в таблице переходов;
- `PUT /work-orders/:id` не меняет статус;
- повторный вызов действия, которое уже выполнено, вернёт `409 CONFLICT` (недопустимый переход);
- `start` из `awaiting_parts` перезаписывает `actualStart`;
- `complete` без `report` → `400`;
- `complete` с пустым `materials` допустим;
- `close`/`cancel` освобождают оборудование только если у него не осталось других активных заявок.

### 10.2. Создание заявки

- обязательные поля: `equipmentId`, `type`, `priority`, `description`;
- `description` сервер проверяет только на непустоту (UI требует ≥ 10 символов);
- `type` ∈ planned/emergency/current; `priority` ∈ low/medium/high/critical;
- `brigadeId`, если указан, должен существовать и быть активным;
- `plannedStart`/`plannedEnd`, если указаны, должны быть непустыми строками, которые парсит `new Date`; строгий формат ISO 8601 и порядок дат не проверяются;
- статус всегда `created`;
- `brigadeId` сохраняется, но событие `assigned` и статус `assigned` не создаются; для назначения нужно вызвать `assign`;
- критическая заявка создаёт уведомление;
- статус оборудования не проверяется: заявку можно создать и для `decommissioned`; `start` по ней вернёт `409`;
- мастер может создать заявку только по оборудованию своего цеха.

### 10.3. Обновление и удаление заявки

`PUT`:

- нельзя редактировать `completed`, `closed`, `canceled`;
- можно менять `description`, `reason`, `type`, `priority`, `brigadeId`, `plannedStart`, `plannedEnd`;
- `description` не может быть пустым;
- `brigadeId` должен быть активным;
- даты — непустые строки, которые парсит `new Date`; строгий ISO 8601 не проверяется;
- обновление атомарно: при ошибке валидации объект не меняется;
- `updatedAt` выставляется в «сейчас».

`DELETE`:

- только статус `created`;
- удаляет заявку и её события статусов;
- мастер — только свой цех;
- возвращает `{ id }`.

### 10.4. Оборудование

- создание/изменение/удаление — admin/engineer;
- создание требует `name`, `model`, `workshopId`, `commissioningDate`;
- даты `commissioningDate`, `startDate`, `warrantyUntil` проверяются по календарю; `commissioningDate` нельзя очистить через `PUT`;
- `status` ∈ active/repair/idle/decommissioned;
- `workshopId` должен существовать;
- изменение статуса создаёт `EquipmentStatusEvent`;
- удаление запрещено, если есть активная заявка или активная запись графика (planned/assigned/in_progress/overdue);
- удаление удаляет все записи графика оборудования (включая done/canceled) и события статусов, но не исторические заявки;
- `start` заявки переводит оборудование в `repair` (если оно не decommissioned и не repair);
- `close`/`cancel` возвращают оборудование в `active`, если нет других активных заявок и статус был `repair`;
- `PUT /equipment/:id` позволяет напрямую поставить любой статус, включая `decommissioned`; отдельного эндпоинта вывода из эксплуатации нет.

### 10.5. Виды ТО

- создание: `name`, `periodicityDays >= 0`, `durationHours > 0`;
- `periodicityDays = 0` означает «по факту»;
- деактивация (`DELETE` или `PUT isActive=false`) запрещена, если есть активная запись графика (`planned`, `assigned`, `in_progress`, `overdue`);
- `DELETE` — мягкая деактивация, объект остаётся в БД;
- повторная активация возможна через `PUT isActive=true`;
- создание не проверяет уникальность имени.

### 10.6. График ТО

- создание: `equipmentId`, `maintenanceTypeId`, `plannedDate` (календарная дата);
- `brigadeId`, если указан, должен существовать (активность не проверяется);
- `status` по умолчанию `planned`; можно сразу создать в любом статусе;
- нет проверки, что вид ТО активен;
- нет проверки, что дата в будущем;
- `PUT` позволяет менять оборудование, вид ТО, дату, статус, бригаду, примечание;
- переходы статусов графика не проверяются: можно поставить `done`/`canceled`/`overdue` вручную;
- удаление запрещено, если есть активная связанная заявка;
- `create-request`:
  - запрещён для `done`/`canceled`;
  - запрещён, если уже есть активная заявка по этой записи;
  - мастер — только по оборудованию своего цеха;
  - создаёт заявку `type=planned`, `priority=high` для просроченной записи и `medium` иначе;
  - `plannedStart` = `plannedDate` 09:00 локального времени, `plannedEnd` = +`durationHours`;
  - `brigadeId` переносится; статус `assigned`, если бригада указана, иначе `created`;
  - `reason` = `Запись графика <id>`, `scheduleEntryId` = id записи;
  - статус самой записи графика не меняется; завершение/закрытие созданной заявки тоже не переводит запись в `done` — её нужно обновлять отдельным `PUT`.

### 10.7. Списание материалов

Выполняется в `POST /work-orders/:id/complete`.

Правила:

- `materials` — массив объектов `{ materialId: string, quantity: number }`;
- `quantity` должна быть конечным числом > 0;
- `materialId` должен существовать;
- остаток проверяется **суммарно по материалу**: несколько строк с одним `materialId` складываются; если суммарно не хватает — `409 CONFLICT`, никакие остатки не меняются;
- при успехе остаток уменьшается на каждую строку (округление до 2 знаков), создаётся отдельная запись `MaterialWriteOff` на каждую строку;
- `priceAtWriteOff` фиксирует цену на момент списания;
- `comment` = `Списание по заявке <number>`;
- `writtenOffById` = текущий пользователь;
- заявка переходит в `completed`, `actualEnd` = сейчас, `downtimeHours` = часы от `actualStart` (или 0), округление 1 знак;
- создаётся уведомление «требует закрытия»;
- повторный `complete` вернёт `409` (статус уже не `in_progress`).

Ограничения:

- нет отдельного документа списания/возврата;
- `PUT /materials/:id` может изменить остаток напрямую, без списания;
- нет проверки отрицательного остатка при ручном изменении (валидируется только `>= 0`);
- нет партионного учёта и складов.

### 10.8. Пользователи

- `GET /users` и `PUT /users/:id` — только admin;
- обновляются только `role` и `isActive`;
- нельзя снять роль admin с самого себя;
- нельзя деактивировать самого себя;
- роль — только из enum;
- нет создания/удаления пользователей;
- нет смены/сброса пароля;
- деактивированный пользователь не может войти (403) и не проходит refresh (401).

### 10.9. Скоупы

- `admin` — без ограничений по цеху;
- `engineer` — без ограничений по цеху;
- `master` — операции с заявками только по своему `workshopId`; `create-request` — только по оборудованию своего цеха;
- `brigade_member` — `start`/`complete` только для заявок своей `brigadeId`;
- чтение заявок/оборудования/графика не ограничено;
- график ТО (create/update/delete) мастером не ограничен цехом — известный разрыв;
- назначение бригады не проверяет, что бригада относится к цеху заявки.

---

## 11. Дашборд и аналитика

### 11.1. `GET /dashboard` и `GET /analytics/dashboard`

Оба возвращают `DashboardPayload`; query игнорируется. Расчёт от `MOCK_NOW`/текущего месяца.

#### KPI

| Поле | Формула |
|---|---|
| `equipmentTotal` | всего оборудования |
| `equipmentInRepair` | оборудование со статусом `repair` |
| `activeWorkOrders` | заявки в статусах `created`, `assigned`, `in_progress`, `awaiting_parts` |
| `overdueWorkOrders` | активные заявки с `plannedEnd < now` |
| `completedThisMonth` | `completed`/`closed` с `actualEnd` в текущем месяце |
| `completionRatePct` | `completedThisMonth / заявки, созданные в текущем месяце * 100`, максимум 100, округление 1 |
| `downtimeHoursMonth` | сумма `downtimeHours` завершённых за месяц |
| `downtimeTrendPct` | изменение к прошлому месяцу; 0, если в прошлом месяце 0 |
| `avgCompletionDays` | среднее `completionDays` завершённых за месяц |
| `avgCompletionTrendDays` | разница с прошлым месяцем (минус = быстрее) |
| `scheduleCompletionPct` | `done / записи со сроком <= today и не canceled * 100` |
| `scheduleMonthPlan` | число записей графика с `plannedDate` в текущем месяце |

`completionDays(wo) = max(0, (actualEnd ?? now) - (actualStart ?? createdAt)) / 86400000`.

#### Остальные блоки

- `equipmentStatus` — 4 статуса в фиксированном порядке;
- `requestsByWorkshop` — по каждому цеху: создано и завершено за текущий месяц;
- `dynamics30d` — 30 дней, включая сегодня; `created` по `createdAt`, `completed` по `actualEnd`, день определяется локально;
- `downtimeTop` — топ-5 по сумме `downtimeHours`; если в текущем месяце нет завершённых заявок, берутся все заявки с `downtimeHours > 0` (смешение периодов — известное ограничение);
- `recentWorkOrders` — последние 10 по `createdAt` убыванию, при равенстве — по номеру возрастанию;
- `violations` — см. ниже.

### 11.2. Нарушения (`GET /dashboard/violations`)

| `kind` | Severity | Условие |
|---|---|---|
| `overdue_request` | critical | активная заявка с `plannedEnd < now` |
| `expiring_request` | warning | активная заявка, до `plannedEnd` больше 0 и не более 24 часов |
| `overdue_maintenance` | warning | запись графика просрочена (`status=overdue` или `plannedDate < today` и не done/canceled) |
| `interval_exceeded` | warning | после последней записи `done` (по `plannedDate`) прошло больше `periodicityDays`; `periodicityDays > 0`; оборудование не decommissioned |

Сортировка: critical сверху, затем по `id`; дубликаты по `kind + text` удаляются. ID присваиваются до дедупликации, поэтому после фильтрации возможны пропуски.

### 11.3. Аналитика

#### `GET /analytics/requests-by-status`

- период по умолчанию — месяц;
- фильтр по `createdAt`, цеху, типу, оборудованию;
- 7 строк в порядке: created, assigned, in_progress, awaiting_parts, completed, closed, canceled;
- `count`, `pct` от общего, `avgDays` по `completionDays` (для незавершённых — до now).

#### `GET /analytics/requests-slices`

- `group=type` (по умолчанию) или `priority`;
- неверный `group` → `400`;
- период по умолчанию — месяц;
- возвращает фиксированный набор категорий, включая нулевые.

#### `GET /analytics/downtime`

- период по умолчанию — месяц;
- только заявки с `downtimeHours > 0` и `actualEnd` в периоде;
- `dynamics` — по дням от начала периода, не более 120 точек; если период длиннее 120 дней, дни после 120-го не возвращаются;
- `top` — до 10 оборудования по часам, по убыванию;
- `reason` — причина последней по дате заявки или подпись типа;
- `pct` — доля от общего простоя.

#### `GET /analytics/downtime/:equipmentId`

- без периода и фильтров;
- все заявки оборудования с `downtimeHours > 0`;
- сортировка по дате убыванию;
- 404, если оборудование не найдено.

#### `GET /analytics/materials`

- период по умолчанию — год;
- учитываются списания с `createdAt` в периоде, у которых заявка проходит фильтры;
- `materialId` — дополнительный фильтр;
- группировка по материалу;
- `quantity` и `cost` округляются до 2 знаков;
- `budgetPct` — доля стоимости материала в общей стоимости;
- `workOrderNumbers` — уникальные номера заявок;
- сортировка по стоимости убыванию.

#### `GET /analytics/schedule-completion`

- период по умолчанию — год;
- учитываются записи с `plannedDate` в периоде, кроме canceled;
- `rows` — по всем видам ТО, включая нулевые;
- `byWorkshop` — по выбранным/всем цехам;
- `calendar` — записи, сортировка по `plannedDate` возрастанию.

#### `GET /analytics/brigades`

- период по умолчанию — год;
- `completed` — completed/closed с `actualEnd` в периоде;
- `active` — активные заявки без ограничения периода;
- `loadPct = min(100, round(active / 5 * 100))`;
- `overdue` — активные с `plannedEnd < now`;
- `avgDays` — среднее `completionDays`;
- `rating = clamp(0..5, 5 - overdue*0.5 - max(0, avgDays-2)*0.2)`, округление 1;
- порядок — порядок бригад в БД.

---

## 12. Экспорт отчётов

### 12.1. Создание ссылки

`POST /export/report`

```json
{
  "type": "requests",
  "format": "csv",
  "from": "2027-02-01",
  "to": "2027-03-09",
  "workshopId": "WS-1"
}
```

Поля:

| Поле | Обязательность | Правила |
|---|---|---|
| `type` | да | `requests`, `downtime`, `materials`, `schedule` |
| `format` | да | `pdf`, `csv` |
| `from` | нет | валидная `YYYY-MM-DD` (допускается ISO, берутся первые 10 символов) |
| `to` | нет | то же |
| `workshopId` | нет | без проверки существования; неизвестный → пустая выборка |

Ответ:

```json
{
  "success": true,
  "data": {
    "url": "/export/file/exp-m9x1k2-a8f3d1",
    "expiresAt": "2026-12-06T12:00:15.000Z"
  },
  "message": "Ссылка на отчёт сформирована. Она действует 15 секунд."
}
```

Правила:

- ссылка относительная; клиент должен присоединить базовый URL/оригин;
- TTL — 15 секунд реального времени (`Date.now()`), не mock-времени;
- файл формируется только при `GET`;
- можно скачать несколько раз в течение TTL;
- после TTL или для неизвестного токена — `404 NOT_FOUND`;
- `from > to` не проверяется: выборка будет пустой;
- `from`/`to` отсутствуют — без ограничения по дате (все данные);
- `size` — размер файла в байтах;
- PDF — настоящий PDF (A4, альбомная ориентация, кириллический шрифт); `content` — base64, `encoding: "base64"`;
- CSV — BOM UTF-8, разделитель `;`, перевод строк `\r\n`, экранирование кавычек; `content` — текст, `encoding: "utf8"`.

### 12.2. Получение файла

`GET /export/file/:token` — публично.

```json
{
  "success": true,
  "data": {
    "filename": "requests_2027-03-09.csv",
    "mimeType": "text/csv;charset=utf-8",
    "content": "…",
    "encoding": "utf8",
    "size": 1234,
    "expiresAt": "2026-12-06T12:00:15.000Z"
  },
  "message": "Файл сформирован."
}
```

Имя файла: `<type>_<YYYY-MM-DD>.<format>`, дата берётся из `MOCK_NOW` (в примере — `2027-03-09`). `expiresAt` при этом рассчитывается по реальному `Date.now()`, поэтому в mock имя файла и срок жизни ссылки могут относиться к разным датам. `expiresAt` в примере — условный.

`encoding` определяет формат `content`: `utf8` — обычный текст (CSV), `base64` — содержимое бинарного файла (PDF).

### 12.3. Состав отчётов

| Тип | Фильтр | Колонки |
|---|---|---|
| `requests` | заявки, `createdAt` в периоде, цех | Номер; Оборудование; Цех; Тип; Приоритет; Статус; Создана; План окончания; Простой, ч |
| `downtime` | `downtimeHours > 0`, `actualEnd` в периоде, цех | Заявка; Оборудование; Цех; Дата; Часы простоя; Причина |
| `materials` | списания `createdAt` в периоде; цех — через заявку | Материал; Количество; Ед.; Сумма, руб.; Заявка |
| `schedule` | `plannedDate` в периоде, цех — через оборудование | Оборудование; Вид ТО; Плановая дата; Статус; Бригада |

`requests` включает все статусы, включая canceled/closed. `schedule` включает canceled, если дата в периоде.

---

## 13. Требования к реальному backend

Раздел обязателен для команды backend: mock — не production.

### 13.1. HTTP и формат

- Сохранить конверт `{ success, data, message, error_code }`.
- Отображать `error_code` в HTTP-статус по таблице раздела 3.
- Возвращать `Content-Type: application/json; charset=utf-8`.
- Для неизвестного пути — 404 с `NOT_FOUND`; для известного пути с неверным методом — 405 или 404, но зафиксировать выбор в контракте.
- Включить CORS для web-клиента: `Access-Control-Allow-Origin` (allowlist), `Authorization`, `Content-Type`, методы `GET/POST/PUT/DELETE/OPTIONS`, preflight `OPTIONS`.
- Не использовать cookie-аутентификацию, если клиенты уже используют Bearer; иначе потребуется CSRF-защита.
- Включить TLS, HSTS, сжатие.
- Версионировать API (`/api/v1`) и вести OpenAPI.

### 13.2. Идентификаторы и уникальность

- Заменить max+1 на последовательности/БД-генераторы.
- Уникальные индексы: номер заявки в рамках года, код материала, инвентарный номер (если бизнес требует), id.
- Не полагаться на `id === number`; клиенты должны использовать `id` для URL.
- Добавить `version`/`updatedAt` для оптимистичной блокировки.

### 13.3. Идемпотентность и транзакции

- `POST /work-orders`, `POST /work-orders/:id/*`, `POST /export/report` должны поддерживать `Idempotency-Key` (или клиентский request id).
- `complete` выполнять в одной транзакции: проверка статуса, проверка остатков, списание, write-offs, смена статуса, событие, уведомление.
- Уникальный частичный индекс: одна активная заявка на `scheduleEntryId`.
- Запрет отрицательного остатка на уровне БД (`CHECK quantity >= 0`).
- Повторный `complete` должен быть либо идемпотентным, либо давать `409`; зафиксировать поведение.
- `POST /export/report` может создавать несколько ссылок; это допустимо, но токен должен быть одноразовым или короткоживущим.

### 13.4. Конкурентность

- Статусные переходы выполнять атомарно (`UPDATE ... WHERE status = expected`).
- При конфликте — `409 CONFLICT` с обновлённым состоянием или кодом.
- Не использовать чтение-изменение-запись без блокировки.
- Для scheduling/assign — проверять, что бригада и оборудование принадлежат одному цеху (или явно разрешить межцеховые работы).
- Ограничить параллельные изменения одной заявки.

### 13.5. Безопасность

- Настоящие JWT: подпись, `iss`, `aud`, `exp`, `iat`, `typ`; короткий access, ротация refresh, отзыв.
- Пароли — Argon2/bcrypt, не хранить в открытом виде, не логировать.
- Rate limiting: login, refresh, поиск, экспорт; `429` + `Retry-After`.
- Защита от перебора, блокировка/задержка после неудачных входов.
- Не возвращать пользователей в `/search` и `/brigades` ролям без права на `/users`; либо явно ограничить поля.
- Ограничить мастеру управление графиком своим цехом.
- Валидировать, что бригада относится к цеху заявки.
- Санитизировать поисковые строки, ограничить длину `q`.
- Не отдавать stack trace в `message`.
- Аудит: писать create/update/delete/status_change; добавить защищённый `GET /audit` при необходимости.
- Уведомления — per-user, а не глобальные.

### 13.6. Файлы и экспорт

- Вернуть бинарный файл или signed URL с `Content-Disposition: attachment`.
- Настоящий PDF (или явно `text/plain`, если PDF не поддерживается).
- `size` — в байтах; `mimeType` — корректный.
- Одноразовый токен, TTL, привязка к пользователю; не делать файл публичным без подписи.
- Абсолютный URL или документированный base URL.
- Ограничить объём экспорта; для больших отчётов — асинхронная задача + статус.
- Валидировать `from <= to`, существование `workshopId`, допустимые `type/format`.

### 13.7. Пагинация и сортировка

- Стабильный tie-breaker во всех списках.
- `pageSize` cap (например, 200) и явная ошибка/предупреждение при превышении.
- Для больших данных — cursor-based пагинация.
- Не менять порядок между страницами при обновлении данных; или использовать snapshot/cursor.
- Добавить пагинацию для материалов, пользователей, бригад, видов ТО, уведомлений при росте данных.

### 13.8. Даты и время

- Серверная таймзона предприятия, явно задокументированная.
- Принимать `YYYY-MM-DD` для дат и ISO 8601 для моментов.
- Не интерпретировать дату без времени в UTC неявно.
- Валидировать календарные даты (не 2027-02-30).
- Возвращать `expiresAt` в UTC.
- Не использовать клиентское время для бизнес-расчётов.

### 13.9. Лимиты и наблюдаемость

- Лимиты: размер body, число материалов в `complete`, длина поиска, число фильтров.
- `429` при превышении; `Retry-After`.
- Request ID, структурные логи, метрики, трассировка.
- Health-check.
- Политика ошибок 5xx и повторных попыток.

### 13.10. Чего не хватает в контракте

Для production желательно добавить:

- `GET /workshops` (сейчас ID цехов захардкожены WS-1..WS-3);
- `GET /audit` или журнал изменений;
- управление пользователями (создание, блокировка, сброс пароля);
- отдельные операции списания/возврата материалов;
- перевод заявки в `awaiting_parts` и обратно;
- bulk-операции;
- per-user уведомления;
- `OPTIONS`/CORS;
- OpenAPI и sandbox.

---

## 14. Чек-лист интеграции APK/desktop

### 14.1. Сеть и конфигурация

- [ ] HTTPS, настраиваемый base URL, без хардкода `localhost`.
- [ ] `Content-Type: application/json`, `Accept: application/json`.
- [ ] Таймауты connect/read, retry с backoff для GET и идемпотентных операций.
- [ ] Обработка `NETWORK_ERROR` и `BAD_RESPONSE`.
- [ ] Поддержка gzip, если backend включит.
- [ ] CORS не нужен для нативных клиентов, но нужен для web.

### 14.2. Аутентификация

- [ ] `POST /auth/login`, сохранить access + refresh + user.
- [ ] `Authorization: Bearer <access>` на всех защищённых запросах.
- [ ] Для login/refresh/logout/export file заголовок Authorization не обязателен; не полагаться на него.
- [ ] Хранить токены в Keystore/Keychain/Credential Manager.
- [ ] Обновлять access по 401 или заранее по `exp`.
- [ ] Single-flight refresh; повторять исходный запрос один раз.
- [ ] При неудачном refresh — очистить сессию, открыть вход.
- [ ] `POST /auth/logout` и локальная очистка.
- [ ] Учитывать `typ` и TTL; не парсить JWT как доверенный источник роли.
- [ ] Роль/скоуп брать из `user` и ответов сервера.

### 14.3. Данные

- [ ] Разбирать конверт, проверять `success`/`error_code`.
- [ ] Не показывать `message` как единственный источник истины.
- [ ] Поддержать `data: null` и отсутствующие optional-поля.
- [ ] Пагинация: `page/pageSize`, cap 200; не запрашивать 500/1000.
- [ ] Для отчётов — либо все страницы, либо серверный экспорт.
- [ ] CSV-фильтры: URL-encode, запятые, нижний регистр enum.
- [ ] Даты: `YYYY-MM-DD` для дат, ISO для моментов; не смешивать.
- [ ] Деньги: number в рублях; форматирование — на клиенте.
- [ ] ID: использовать `id`, не генерировать; `number` — для отображения.
- [ ] Сортировка: не полагаться на порядок без tie-breaker; использовать `sort`.
- [ ] `plannedEnd` может отсутствовать; `equipment`/`brigade`/`createdBy` в detail могут быть `null`.
- [ ] `isOverdue` — вычисляемое поле, не хранить как статус.

### 14.4. Доменные действия

- [ ] Создание заявки: статус `created`; при выборе бригады всё равно вызвать `assign`, если нужен `assigned`.
- [ ] Старт: только assigned/awaiting_parts; оборудование станет `repair`.
- [ ] Завершение: report + материалы; при 409 обновить заявку.
- [ ] Закрытие: только completed; после — оборудование может вернуться в active.
- [ ] Отмена: активные статусы; причина необязательна.
- [ ] Не пытаться менять статус через `PUT`.
- [ ] Не пытаться перевести в `awaiting_parts` — API этого не умеет.
- [ ] Учитывать скоупы мастера/бригады; показывать 403.
- [ ] При завершении помнить: повторный запрос не должен повторно списывать материалы.

### 14.5. Экспорт

- [ ] `POST /export/report` непосредственно перед скачиванием.
- [ ] Присоединить base URL к относительному `url`.
- [ ] Скачать в течение 15 секунд.
- [ ] Разбирать JSON `ExportFilePayload`, а не бинарный поток.
- [ ] Декодировать `content` по `encoding`: CSV — UTF-8, PDF — base64.
- [ ] `size` — размер файла в байтах.
- [ ] Обработать 404 «ссылка истекла» и запросить новую.
- [ ] Сохранять файл с `filename` и `mimeType`.

### 14.6. UI/UX-интеграция

- [ ] 401 → refresh/вход; 403 → «нет прав»; 409 → конфликт и обновление.
- [ ] Ошибки валидации — по полям, не только toast.
- [ ] Загрузка/пустые состояния для пагинированных списков.
- [ ] Не кэшировать уведомления как персональные: в mock они общие.
- [ ] Не показывать пользователей из `/search` ролям без прав, если backend это не разрешает.
- [ ] Учитывать отсутствие `GET /workshops`: использовать известные WS-1..WS-3 или запросить у backend.

---

## 15. Известные ограничения mock-реализации

### P0 — блокеры production

1. **Mock вместо сервера.** Состояние в памяти вкладки, сброс при перезагрузке, задержка 150–400 мс, нет HTTP-статусов, CORS, rate limiting.
2. **Учебная аутентификация.** Пароль `toir2027` у всех, секрет токена в коде, примитивная подпись, нет отзыва refresh, logout ничего не делает, refresh не ротируется.
3. **Нет транзакций и идемпотентности.** Возможны дубли при retry, гонки max+1, частичные изменения при исключениях.
4. **Экспорт — JSON, а не бинарный поток.** PDF/CSV передаются в `content` с полем `encoding`, TTL 15 секунд, ссылка относительная; нет `Content-Disposition`.
5. **Нет production-ограничений.** Нет 429, лимитов body, блокировок перебора, аудита доступа.

### P1 — функциональные/безопасностные разрывы

6. **График ТО не скоупится для мастера.** Мастер может создавать/менять/удалять записи любого цеха; `create-request` скоупится.
7. **Утечка пользователей.** `/search` и `/brigades` возвращают пользователей всем ролям, хотя `/users` — только admin.
8. **Нет `GET /workshops`.** ID цехов захардкожены в UI (WS-1..WS-3).
9. **`awaiting_parts` недостижим через API.** Нет операции перехода; статус есть только в seed.
10. **`POST /work-orders` с `brigadeId` не назначает заявку.** Статус остаётся `created`; чтобы получить `assigned`, нужен отдельный `assign`. Исключение — `create-request` по графику: при наличии бригады он сразу создаёт заявку в `assigned`.
11. **Нет проверки цеха бригады.** Можно назначить бригаду другого цеха.
12. **Пагинация урезает отчёты.** Клиенты запрашивают 500/1000, сервер отдаёт максимум 200; отчёт может быть неполным.
13. **Нет пагинации** у материалов, пользователей, бригад, видов ТО, уведомлений.
14. **`GET /work-orders` игнорирует `from`/`to`.** Отчёт по заявкам фильтрует дату на клиенте после загрузки.
15. **Даты в аналитике.** Неверные `from`/`to` молча игнорируются; `schedule` сравнивает строки; время зависит от локальной TZ.
16. **Удаление оборудования/графика оставляет висячие ссылки.** Исторические заявки сохраняют `equipmentId`/`scheduleEntryId`.
17. **Остаток можно менять напрямую** через `PUT /materials/:id`, без списания и истории.
18. **Дашборд смешивает периоды.** При отсутствии завершённых за месяц `downtimeTop` берёт все заявки с простоями.
19. **Статусы графика произвольны.** Нет валидации переходов; можно поставить `done`/`canceled` вручную; завершение связанной заявки не переводит запись в `done`. Создание заявки, записи графика или `create-request` не блокирует оборудование в `decommissioned`; `start` по такой заявке вернёт `409`.
20. **Экспорт не валидирует `from <= to` и `workshopId`.**
21. **`analytics/downtime/:equipmentId` игнорирует период и фильтры.**
22. **Нет 405.** Неизвестный метод известного пути → 404.
23. **Нет ETag/Cache-Control/conditional GET.**
24. **Нет per-user уведомлений.** Прочтение общее.
25. **Нет журнала аудита через API.** Аудит пишется в память, но недоступен.

### P2 — удобство и развитие

26. Нет bulk-операций, импорта, массового назначения.
27. Нет `GET /materials/:id`.
28. Нет создания/удаления пользователей и смены пароля.
29. Нет rate limit и `Retry-After`.
30. Нет request id/трассировки.
31. Нет OpenAPI/JSON Schema.
32. Нет проверки уникальности инвентарного номера и имени вида ТО.
33. Нет ограничения длины `description`, `reason`, `note`, `search`.
34. Нет подписи файлов и бинарной отдачи с `Content-Disposition`.

---

## 16. Приложение: примеры ответов

Примеры сокращены: показаны только значимые поля. Если не указано иное, значения соответствуют seed-данным при часовом поясе `UTC+3`.

### 16.1. Список заявок

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "Z-2027-0025",
        "number": "Z-2027-0025",
        "equipmentId": "EQ-003",
        "workshopId": "WS-1",
        "type": "planned",
        "priority": "medium",
        "status": "created",
        "description": "Квартальное ТО горизонтально-расточного станка.",
        "reason": "График ТО",
        "createdById": "US-4",
        "createdAt": "2027-03-09T08:30:00.000Z",
        "plannedStart": "2027-03-17T06:00:00.000Z",
        "plannedEnd": "2027-03-18T14:00:00.000Z",
        "updatedAt": "2027-03-09T08:30:00.000Z",
        "equipmentName": "Горизонтально-расточной станок",
        "equipmentModel": "2М614",
        "createdByName": "Белов И.А.",
        "isOverdue": false
      }
    ],
    "total": 26,
    "page": 1,
    "pageSize": 25
  },
  "message": "OK"
}
```

### 16.2. Детали заявки

```json
{
  "success": true,
  "data": {
    "workOrder": {
      "id": "Z-2027-0012",
      "number": "Z-2027-0012",
      "status": "in_progress",
      "isOverdue": false
    },
    "timeline": [
      { "id": "WOE-1", "workOrderId": "Z-2027-0012", "status": "created", "changedAt": "…" },
      { "id": "WOE-2", "workOrderId": "Z-2027-0012", "status": "assigned", "changedAt": "…" },
      { "id": "WOE-3", "workOrderId": "Z-2027-0012", "status": "in_progress", "changedAt": "…" }
    ],
    "materials": [],
    "equipment": { "id": "EQ-001", "name": "Токарно-винторезный станок", "model": "16К20" },
    "brigade": { "id": "BR-1", "code": "Бригада №1" },
    "createdBy": { "id": "US-6", "fullName": "Иванов И.И." }
  },
  "message": "OK"
}
```

### 16.3. Ошибки

```json
{
  "success": false,
  "data": null,
  "message": "Недостаточно материала «Подшипник 6-205»: остаток 4 шт.",
  "error_code": "CONFLICT"
}
```

```json
{
  "success": false,
  "data": null,
  "message": "Некорректно заполнены поля: equipmentId, description.",
  "error_code": "VALIDATION_ERROR"
}
```

### 16.4. Экспорт

```json
{
  "success": true,
  "data": {
    "filename": "materials_2027-03-09.csv",
    "mimeType": "text/csv;charset=utf-8",
    "content": "\uFEFFМатериал;Количество;Ед.;Сумма, руб.;Заявка\r\n…",
    "size": 512,
    "expiresAt": "2026-12-06T12:00:15.000Z"
  },
  "message": "Файл сформирован."
}
```

`expiresAt` — условный пример реального времени; имя файла использует mock-дату `2027-03-09`.

---

## Примечание о проверках

Актуальность документа проверяется:

```powershell
& 'C:\Program Files\nodejs\node.exe' 'node_modules\vitest\vitest.mjs' run
& 'C:\Program Files\nodejs\node.exe' 'node_modules\typescript\bin\tsc' --noEmit
```

На момент ревизии: 51 тест, 7 файлов, TypeScript без ошибок.

Если меняются `handlers.ts`, `types.ts`, `client.ts` или `seed.ts`, этот документ нужно обновить в том же изменении.

# ТОиР-Проф — C# API

Единственный backend системы «ТОиР-Проф»: ASP.NET Core / .NET 10, PostgreSQL 17,
REST API `/api/v1`. HTTP API, JWT/RBAC, отчёты, импорт, уведомления,
HTTP-интеграция с 1С, миграции и тесты выполняются кодом C#; Python для запуска не нужен.

Сохранены 53 операции исходного командного контракта, 19 дополнительных
операций предыдущего backend, серверный предпросмотр отчётов, поток событий,
обмен с 1С и Gemini-помощник — всего **77 зарегистрированных операций**. Базовые URL: `/api/v1` и `/api`,
JSON в camelCase. Демо-аккаунты прежние.

SQL-файлы схемы, триггеров, функций и процедуры находятся в
[`sql/`](sql/): это требуемые заданием механизмы самой СУБД. Клиенты обращаются
к API, а не к базе напрямую.

## Быстрый запуск

Из корня репозитория:

```powershell
.\setup.cmd      # один раз: PostgreSQL, роли, базы, схема, демо-данные
.\start.cmd      # API + web
```

| Адрес | Назначение |
|---|---|
| <http://127.0.0.1:5188/api/v1> | базовый URL API |
| <http://127.0.0.1:5188/docs> | Swagger UI |
| <http://127.0.0.1:5188/openapi.json> | OpenAPI-схема |
| <http://127.0.0.1:5188/health> | проверка здоровья |

Демо-администратор: **admin@toir-prof.ru / toir2027**. Остальные учётные
записи — в [docs/development/TEST-ACCOUNT.md](../docs/development/TEST-ACCOUNT.md).

Остановка — `.\stop.cmd`, состояние — `.\status.cmd`. Для доступа с телефона:
`.\start.cmd -ApiHost 0.0.0.0`.

## Gemini помощник

Для Android-помощника задайте `GEMINI_API_KEY` только в `backend/.env` или в
переменных окружения сервера. Необязательный `GEMINI_MODEL` по умолчанию равен
`gemini-flash-latest`. После изменения переменных перезапустите API.
При временной ошибке Gemini 500/502/503 сервер повторяет запрос и переключается
на `gemini-flash-lite-latest`. Резервную модель можно изменить через
`GEMINI_FALLBACK_MODEL`.
`POST /api/v1/assistant` принимает `mode: "chat"`, `question`, необязательные
`orderId` и `history` (до 12 сообщений с `role: user|model` и `text`). В ответе
есть `answer` и, если пользователь явно просил изменить описание открытой незавершённой заявки,
`editProposal` с текстом предложения. Старые режимы `question` и
`rewrite_report` сохранены. Контекст берётся только из доступных пользователю
заявок. Изменение применяется отдельным запросом
`POST /api/v1/work-orders/{item_id}/description` с `description` и
`expectedDescription` после явного подтверждения. Сервер проверяет права,
статус и актуальность исходного описания. API использует серверный ключ в
заголовке `x-goog-api-key`; Android ключ не получает.

Интеграция 1С, локальный симулятор и необязательные примерные данные описаны в
[`docs/ONEC.md`](../docs/ONEC.md) и [`docs/EXAMPLE-DATA.md`](../docs/EXAMPLE-DATA.md).

## Запуск без корневых скриптов

Нужны **.NET SDK 10** и PostgreSQL 17 с расширением `btree_gist`.

1. Скопируйте `.env.example` в `.env`.
2. Задайте `DATABASE_URL` (Npgsql connection string или PostgreSQL URI).
3. Задайте случайный `JWT_SECRET` длиной не менее 32 символов.

```powershell
dotnet restore ToirProf.slnx --locked-mode
dotnet run --project src/Toir.Api --no-launch-profile -- --migrate
dotnet run --project src/Toir.Api --no-launch-profile -- --seed
dotnet run --project src/Toir.Api --no-launch-profile --urls http://localhost:5188
```

Либо используйте [`scripts/start-local.ps1`](scripts/start-local.ps1) после
настройки `.env`. Откройте `ToirProf.slnx` в Visual Studio с поддержкой .NET 10
или в VS Code с C# tooling.

## Docker (изолированный вариант)

Docker-сценарий не используется основным стендом, но сохранён для автономного
запуска API. В каталоге `backend/`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

- Swagger: <http://localhost:8000/docs>
- API: `http://localhost:8000/api/v1`
- PostgreSQL на хосте: порт 5433, внутри контейнера — 5432.

Другой порт API:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -ApiPort 8001
```

`docker compose down` сохраняет данные: скрипт остановки не использует `-v`.
Compose-проект называется `toir-prof-csharp` и использует собственный том.
Прежние данные Python-стенда автоматически не переносятся.

В Linux/macOS: `sh scripts/setup.sh`.

## База данных

- Портативный кластер: `127.0.0.1:55432`.
- Рабочая база: `toir_csharp`; тестовая: `toir_test_csharp`.
- Роль приложения: `toir_app`; администратор кластера: `toir_setup`.
- Пароли и `DATABASE_URL` — в `runtime/.env`; суперпользовательский пароль —
  в `runtime/pg-super.password`.

Схема и сиды применяются командами `Toir.Api --migrate` и `--seed`; корневой
`start.cmd` делает это автоматически. Резервная копия — `.\backup.cmd`.

Тесты очищают только базу, имя которой начинается с `toir_test`. Не указывайте
рабочую базу в `TEST_DATABASE_URL`.

## HTTPS и доверие к прокси

По умолчанию API работает по HTTP: `REQUIRE_HTTPS=false`, это удобно для
локального стенда. Для внешнего развёртывания задайте в `runtime\.env` или
окружении:

```dotenv
REQUIRE_HTTPS=true
```

При включении API:

- применяет `ForwardedHeaders` для `X-Forwarded-For`, `X-Forwarded-Proto` и
  `X-Forwarded-Host`;
- добавляет HSTS `max-age=31536000; includeSubDomains`;
- отвечает 307 на HTTP-запросы, перенаправляя на `https://<host>:443`.

TLS завершается на Caddy/Nginx/IIS; Kestrel не обязан сам слушать 443.
Поскольку API доверяет forwarded-заголовкам, публикуйте его только за
контролируемым reverse proxy. Пример Nginx и пояснения — в
[руководстве по развёртыванию](../docs/DEPLOYMENT.md). Для SSE отключите
буферизацию прокси (`proxy_buffering off`), иначе события придут пачкой.

## Сортировка, предпросмотр и события

- `GET /equipment?sortBy=inventoryNumber&sortDir=desc`. Допустимые поля:
  `inventoryNumber`, `name`, `model`, `status`, `commissionedOn`, `location`.
- `GET /maintenance-schedule?sortBy=plannedDate&sortDir=desc`. Допустимые поля:
  `plannedDate`, `status`, `equipment`, `maintenanceType`, `brigade`.
- Неизвестное поле или направление возвращает 400; без параметров сохраняется
  обычный порядок.
- `POST /api/v1/reports/preview` (алиас `/api/reports/preview`) принимает
  `{ "type": "requests|downtime|materials|schedule", "dateFrom": "...", "dateTo": "..." }`
  и возвращает `{ title, columns, rows, series, summary }` из реальных агрегатов
  с учётом роли и цеха.
- `GET /api/v1/events` (алиас `/api/events`) — Server-Sent Events. При
  подключении приходит `event: ready` с `data: {"type":"ready"}`, каждые 15
  секунд — комментарий `: heartbeat`, после успешных мутаций — `event: changed`
  с `{"type","id","status","timestamp"}`. Авторизация — `Authorization: Bearer`
  или `?access_token=...` для браузерного `EventSource`.

```powershell
curl.exe -N -H "Authorization: Bearer $TOKEN" http://127.0.0.1:5188/api/v1/events
```

События публикуются после commit транзакции. У каждого подписчика ограниченная
очередь, поэтому медленный клиент не блокирует обработку запросов.

## Тесты

Все тесты проекта из корня:

```powershell
.\test.cmd
```

Только backend:

```powershell
$env:TEST_DATABASE_URL='Host=127.0.0.1;Port=55432;Database=toir_test_csharp;Username=toir_app;Password=<из runtime\.env>'
dotnet test ToirProf.slnx -c Release
```

Изолированный Docker-вариант:

```powershell
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from tests
docker compose -f docker-compose.test.yml down
```

Актуальные результаты и ограничения — в [`docs/VERIFICATION.md`](docs/VERIFICATION.md);
машинно-читаемая сводка — в [`docs/test-results.json`](docs/test-results.json).

## Структура исходников

```text
backend/
  ToirProf.slnx
  src/Toir.Api/
    Program.cs           Запуск, middleware, Swagger, ошибки, лимиты
    Api.cs               Транзакция запроса и Idempotency-Key
    Security.cs          Argon2id, JWT, refresh/revocation, аутентификация
    Infrastructure.cs    Конфигурация, Npgsql, JSON, валидация, сериализация
    Domain.cs            Скоупы, выборки и доменные вспомогательные операции
    Catalogs.cs          Оборудование, материалы и виды ТО
    Schedules.cs         График и создание плановых заявок
    WorkOrders.cs        Полный жизненный цикл заявки и списания
    People.cs            Пользователи, роли, бригады, поиск, уведомления
    Analytics.cs         Dashboard и аналитика
    Reports.cs           Серверный предпросмотр отчётов
    EventHub.cs          Server-Sent Events и fan-out подписчиков
    Files.cs             PDF/CSV/XLSX, краткоживущие ссылки, атомарный импорт
    Housekeeping.cs      Напоминания и очистка временных данных
    Bootstrap.cs         Миграция и сиды на C#
  tests/Toir.Tests/      xUnit-интеграционные тесты на PostgreSQL
  sql/                   Схема, триггеры, 2 функции, процедура, данные
  docs/                  Контракт, инструкции, схема, результаты проверки
  api/postman/           Коллекция и окружение
  assets/                Шрифт для кириллицы и лицензия
  scripts/               PowerShell/sh для запуска
```

NuGet-версии зафиксированы в csproj и `packages.lock.json`. Сборка Docker
использует `dotnet restore --locked-mode`. SQL и шрифт копируются в publish
output: переносится вся папка publish, а не только DLL.

## Роли и безопасность

| Роль | Доступ |
|---|---|
| `admin` | Все операции, пользователи, аудит |
| `manager` | Чтение, аналитика, отчёты, аудит |
| `engineer` | Справочники, график, заявки; без списания материалов |
| `master` | Оборудование и заявки своего цеха |
| `brigade_member` | Заявки своей бригады |

Пароли — Argon2id; при создании и смене пароля требуются минимум 8 символов,
заглавная и строчная буквы, цифра и специальный символ (иначе 400 с
`details.password`). Демонстрационный пароль `toir2027` остаётся рабочим для
существующих учётных записей. JWT access — 1 час, refresh — 7 дней с ротацией и
отзывом; rate limit — 100 запросов/мин на пользователя и 10/мин на вход с IP.
Любой активный член назначенной бригады может начинать, приостанавливать,
возобновлять, завершать работы, списывать материалы и прикладывать фото;
назначение, закрытие и отмена доступны только master/engineer/admin. Подробнее
см. [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) и
[`docs/INTEGRATION.md`](docs/INTEGRATION.md).

## Демо-пользователи

Общий учебный пароль: **toir2027**.

| Роль | Email | Область |
|---|---|---|
| admin | admin@toir-prof.ru | все операции |
| manager | egorov@toir-prof.ru | главный инженер, чтение, отчёты, аудит |
| manager | gromov@toir-prof.ru | начальник РМС, чтение, отчёты, аудит |
| engineer | belov@toir-prof.ru, zaytsev@toir-prof.ru | справочники, график, заявки |
| master | ivanov@toir-prof.ru | WS-1 |
| master | petrov@toir-prof.ru | WS-2 |
| master | sidorov@toir-prof.ru | WS-3 |
| brigade_member | kuznetsov@toir-prof.ru (бригадир), volkov@toir-prof.ru, sokolov@toir-prof.ru, popov@toir-prof.ru | BR-1, 4 человека |
| brigade_member | morozov@toir-prof.ru (бригадир), novikov@toir-prof.ru, fedorov@toir-prof.ru, mikhailov@toir-prof.ru, semenov@toir-prof.ru | BR-2, 5 человек |
| brigade_member | lebedev@toir-prof.ru (бригадир), pavlov@toir-prof.ru, krylov@toir-prof.ru, orlov@toir-prof.ru | BR-3, 4 человека |

Сиды включают 21 пользователя (13 членов бригад), 3 цеха, 3 бригады, 15 единиц оборудования,
6 видов ТО, 10 материалов, 18 записей графика из Приложения 6 и
демонстрационные закрытые заявки. Должности хранятся в необязательном поле
`users.position`. Цены материалов и закрытые заявки — учебные дополнения, а не
исходные факты приложения. Часовой пояс предприятия — Europe/Moscow.

## Документация

- [Корневой README](../README.md) — запуск, сборка, тесты, диагностика.
- [Индекс документации](../docs/README.md).
- [Руководство по развёртыванию](../docs/DEPLOYMENT.md).
- [Руководство пользователя](../docs/USER-GUIDE.md).
- [UML-диаграммы](../docs/diagrams/).
- [OpenAPI](docs/openapi.json), [Postman](api/postman/).

## Лицензии и происхождение

Noto Sans распространяется с SIL OFL в `assets/FONT-LICENSE.txt`. Для учебного
некоммерческого использования QuestPDF включён режим Community; условия для
других сценариев см. <https://www.questpdf.com/license/>. Другие зависимости
задаются в csproj и сохраняют лицензии своих авторов.

Проект подготовлен с помощью ИИ. Команде следует изучить и адаптировать код
перед защитой. Это учебный стенд с демонстрационными аккаунтами; для внешней
эксплуатации нужны свои пароли/секрет, HTTPS, резервное копирование и отдельная
проверка безопасности.

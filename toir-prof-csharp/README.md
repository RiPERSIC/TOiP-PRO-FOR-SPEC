# ТОиР-Проф — backend на C#

Раздел Стёпы полностью перенесён с Python на **C# / ASP.NET Core / .NET 10**. HTTP API, работа с данными, JWT/RBAC, отчёты, импорт, уведомления, 1С-заглушка, миграции и тесты выполняются кодом C#. Python для запуска и тестирования этой версии не нужен.

База остаётся **PostgreSQL 17**. SQL-файлы схемы, триггеров, функций и процедуры сохранены: это требуемые заданием механизмы самой СУБД. Клиенты обращаются к C# API, а не к базе напрямую.

Сохранены все **53 операции исходного командного контракта** и 19 дополнительных операций предыдущего backend: всего **72 бизнес-операции**. Базовые URL: `/api/v1` и `/api`. JSON — camelCase. Демо-аккаунты прежние.

## Быстрый запуск через Docker

1. Распакуйте архив в отдельную папку `toir-prof-csharp`.
2. Откройте Docker Desktop.
3. Откройте PowerShell в папке с `docker-compose.yml` и выполните:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

Скрипт создаёт `.env` со случайным секретом, собирает .NET-приложение, запускает PostgreSQL, применяет SQL-схему и сиды, запускает API.

- Swagger: <http://localhost:8000/docs>
- OpenAPI: <http://localhost:8000/openapi.json>
- Проверка сервера: <http://localhost:8000/health>
- URL клиентов: `http://localhost:8000/api/v1`
- Демо-администратор: **admin@toir-prof.ru / toir2027**

Порт PostgreSQL на машине — 5433; внутренний порт контейнера — 5432. Это позволяет сохранить ранее созданный Python-стенд на его старом порте БД.

Если старый API занимает порт 8000, остановите **его API-контейнер** в Docker Desktop или сначала запустите C# параллельно на другом порте:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1 -ApiPort 8001
```

В этом случае Swagger: <http://localhost:8001/docs>, API: `http://localhost:8001/api/v1`. Передавайте этот адрес разработчикам клиентов. Смена языка backend сама по себе не требует менять URL или JSON, если после переключения вы используете прежний порт 8000.

```powershell
docker compose ps
docker compose logs api
docker compose down
```

`down` сохраняет данные; скрипт остановки не использует `-v`. Новый Compose-проект называется `toir-prof-csharp` и по умолчанию использует собственный том. Ваши прежние данные автоматически не удаляются и не переносятся. Подробнее — [переключение с Python](docs/SWITCH-FROM-PYTHON.md).

В Linux/macOS: `sh scripts/setup.sh`.

## Запуск без Docker

Нужны **.NET SDK 10** и PostgreSQL 17 с расширением `btree_gist`. На машине создайте базу и пользователя, затем:

1. Скопируйте `.env.example` в `.env`.
2. Задайте DATABASE_URL (Npgsql connection string или PostgreSQL URI).
3. Задайте случайный JWT_SECRET длиной не менее 32 символов.

```powershell
dotnet restore ToirProf.slnx --locked-mode
dotnet run --project src/Toir.Api --no-launch-profile -- --migrate
dotnet run --project src/Toir.Api --no-launch-profile -- --seed
dotnet run --project src/Toir.Api --no-launch-profile --urls http://localhost:8000
```

Или используйте `scripts/start-local.ps1` после настройки `.env`. Откройте `ToirProf.slnx` в Visual Studio с поддержкой .NET 10 либо в VS Code с C# tooling.

### Запуск вместе с основным стендом

Из корня проекта C# API поднимается одной командой:

```powershell
.\start.cmd -WithCSharp
```

Скрипт создаёт отдельную базу `toir_csharp` (рабочая `toir` Python-стенда не
затрагивается), применяет схему, заполняет демо-данные и запускает API на
`http://127.0.0.1:5188`; `stop.cmd` останавливает его вместе с остальными
процессами. Десктоп запускается флагом `-Desktop`.

## Кто подключается к API

| Участник | Материалы |
|---|---|
| Лёха — web | `docs/INTEGRATION.md`, `docs/openapi.json`, `examples/web-client.ts` |
| Даня — desktop | Swagger, `examples/ClientExample.cs`, Postman |
| Лев — APK | OpenAPI, Postman, адрес сервера; для Android Emulator `10.0.2.2` вместо localhost |
| Серёга — документы/диаграммы | `docs/DATABASE.md`, SQL, `docs/REQUIREMENTS.md`, `docs/VERIFICATION.md` |

Для реального телефона/компьютера используйте LAN-IP машины с сервером. CORS для web задаётся через `CORS_ORIGINS`; нативным клиентам браузерный CORS не требуется.

## Демо-пользователи

Общий учебный пароль: **toir2027**.

| Роль | Email | Область |
|---|---|---|
| admin | admin@toir-prof.ru | Все операции |
| manager | egorov@toir-prof.ru, gromov@toir-prof.ru | Чтение, отчёты, аудит |
| engineer | belov@toir-prof.ru, zaytsev@toir-prof.ru | Справочники, график, заявки; без списания |
| master | ivanov@toir-prof.ru | WS-1 |
| master | petrov@toir-prof.ru | WS-2 |
| master | sidorov@toir-prof.ru | WS-3 |
| brigade_member | kuznetsov@toir-prof.ru, volkov@toir-prof.ru | BR-1 |
| brigade_member | morozov@toir-prof.ru | BR-2 |
| brigade_member | lebedev@toir-prof.ru | BR-3 |

Сиды включают 15 единиц оборудования, 3 цеха, 3 бригады, 6 видов ТО, 10 материалов, 18 записей графика из Приложения 6 и 3 дополнительные закрытые заявки для демонстрации. Цены материалов и закрытые заявки — учебные дополнения, а не исходные факты приложения. График сохранён на 2027 год; время сервера не заморожено. Часовой пояс предприятия Europe/Moscow.

## Структура исходников

```text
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
  People.cs            Пользователи, роли, бригады, поиск, уведомления, 1С
  Analytics.cs         Dashboard и аналитика
  Files.cs             PDF/CSV/XLSX, краткоживущие ссылки, атомарный импорт
  Housekeeping.cs      Напоминания и очистка временных данных
  Bootstrap.cs         Миграция и сиды на C#
tests/Toir.Tests/       xUnit-интеграционные тесты на PostgreSQL
sql/                   Схема, триггеры, 2 функции, процедура, данные
docs/                  Контракт, инструкции, схема, результаты проверки
api/postman/           Коллекция и окружение
assets/                Шрифт для кириллицы и лицензия
scripts/               PowerShell/sh для запуска
```

NuGet-версии зафиксированы в csproj и `packages.lock.json`. Сборка Docker использует `dotnet restore --locked-mode`. SQL и шрифт копируются в publish output: переносится вся папка publish, а не только DLL.

## Проверки

Тесты очищают только отдельную базу, имя которой начинается с `toir_test`. Не указывайте рабочую базу в TEST_DATABASE_URL.

```powershell
$env:TEST_DATABASE_URL='Host=localhost;Port=5433;Database=toir_test_csharp;Username=toir;Password=toir-test'
dotnet test ToirProf.slnx
```

Изолированный Docker-вариант:

```powershell
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from tests
docker compose -f docker-compose.test.yml down
```

Что фактически проверено — в `docs/VERIFICATION.md`. Клиенты команды в этот архив не входят и требуют отдельного интеграционного прогона.

## Лицензии и происхождение

Noto Sans распространяется с SIL OFL в `assets/FONT-LICENSE.txt`. Для учебного некоммерческого использования QuestPDF включён режим Community; условия для других сценариев см. <https://www.questpdf.com/license/>. Другие зависимости задаются в csproj и сохраняют лицензии своих авторов.

Проект подготовлен с помощью ИИ. Команде следует изучить и адаптировать код перед защитой. Это учебный стенд с демонстрационными аккаунтами; для внешней эксплуатации нужны свои пароли/секрет, HTTPS, резервное копирование и отдельная проверка безопасности.

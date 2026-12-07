# ТОиР-Проф

Учебный стенд системы управления техническим обслуживанием и ремонтами (ТОиР)
АО «Приволжский машиностроительный завод». В одном каталоге собраны веб-клиент,
REST API на FastAPI, Windows-клиент мастера на Rust, Android-клиент бригады,
переносимая база PostgreSQL с демо-данными, дампы и скрипты локального запуска.
Docker и права администратора для основного сценария не нужны.

> Кроме Python-backend в репозитории есть C#-реализация: `toir-prof-csharp/`
> (ASP.NET Core) и `desktop-csharp/` (Avalonia). Обе используют общий контракт
> `/api/v1`, но отдельную базу `toir_csharp`, и не мешают Python-стенду.

## Состав репозитория

| Путь | Назначение |
|---|---|
| `web/` | React 18 + TypeScript + Vite 5, mock- и real-режимы |
| `windows/` | Rust/egui — рабочее место мастера: заявки, справочники, приёмка, отчёты |
| `android/` | Kotlin/XML — клиент бригады: заявки, фото, очередь операций |
| `desktop-csharp/` | Avalonia 11 / .NET 10 — десктоп мастера |
| `toir-prof-csharp/` | ASP.NET Core / .NET 10 — C#-реализация API |
| `toir-prof-backend/` | FastAPI, SQL, тесты, Docker-конфигурация |
| `database/` | схема, сиды, функции, триггеры, переносимые дампы |
| `docs/` | требования, отчёты, материалы разработки, архив |
| `scripts/` | bootstrap, start, status, stop, deploy |
| `runtime/` | локальный PostgreSQL и состояние процессов; создаётся автоматически, в git не входит |
| `start.cmd`, `stop.cmd`, `setup.cmd`, `status.cmd`, `backup.cmd`, `test-account.cmd` | обёртки для запуска из Проводника |

Каталог `runtime/` появляется после первого запуска. В нём лежат бинарники
портативного PostgreSQL 17.6, кластер `pgdata`, логи и `processes.json`; этот
каталог намеренно исключён из git.

## Требования

- Windows 10/11 x64.
- PowerShell 5.1+ (входит в Windows).
- Python 3.13+ — проверено на 3.13.17; `bootstrap.ps1` допускает 3.11+,
  Docker-образ использует Python 3.14.
- Node.js 20+ и npm — проверено на Node.js 24.22.3 / npm 12.0.2.
- PostgreSQL 17.x; портативный PostgreSQL 17.6 скачивается автоматически при
  первом запуске (около 314 МБ).
- `curl.exe` и `tar.exe` из Windows 10/11.
- Для Docker-варианта backend — Docker Desktop с Linux containers.
- Для Windows-клиента — Rust stable (edition 2024) и MSVC/Windows SDK.
- Для Android-клиента — Android Studio, JDK 25 и SDK 37.
- Для C#-компонентов — .NET SDK 10; без них стенд работает на Python/Node.

## Быстрый старт

Из корня проекта:

```powershell
.\setup.cmd   # необязательно: подготовить окружение без запуска
.\start.cmd   # подготовить (если нужно) и запустить весь стенд
```

`start.cmd` сам вызывает `scripts\bootstrap.ps1`, поэтому отдельный `setup.cmd`
нужен только для подготовки окружения без запуска. Первый запуск создаёт
`toir-prof-backend\.env`, Python venv, устанавливает npm-зависимости, скачивает
портативный PostgreSQL 17.6, инициализирует кластер и загружает демо-данные.
Нужен интернет; повторные запуски используют готовое окружение.

После запуска доступны:

| Адрес | Что это |
|---|---|
| <http://localhost:5173> | веб-клиент в mock-режиме, реальный API не нужен |
| <http://localhost:5174> | веб-клиент с FastAPI и PostgreSQL |
| <http://127.0.0.1:8000/api/v1> | базовый URL API |
| <http://127.0.0.1:8000/docs> | Swagger UI |
| <http://127.0.0.1:8000/health> | проверка здоровья API |

При первом запуске создаётся администратор `admin@toir-prof.ru` со случайным
паролем; логин и пароль записываются в `runtime/first-login.txt`. Файл не входит
в git — откройте его перед первым входом.

Для проверки клиентов есть отдельная тестовая учётка `test@toir-prof.ru` /
`Test12345678!`. Команда `test-account.cmd` создаёт её, сбрасывает пароль и
записывает актуальные данные в `runtime/test-login.txt`.

Демонстрационные пользователи из [`docs/development/TEST-ACCOUNT.md`](docs/development/TEST-ACCOUNT.md)
(`admin`, `ivanov`, `kuznetsov` и другие с паролем `toir2027`) существуют только
в базе с загруженными демо-данными, а не в чистой установке через `setup.cmd`.

Только один режим:

```powershell
.\scripts\start.ps1 -Mode mock   # только 5173
.\scripts\start.ps1 -Mode real   # только 5174
```

C# API и десктоп запускаются по желанию, поверх основного стенда:

```powershell
.\start.cmd -WithCSharp            # C# API на 5188 и отдельная БД toir_csharp
.\start.cmd -WithCSharp -Desktop   # плюс Avalonia-десктоп, подключённый к C# API
```

Первый запуск с `-WithCSharp` создаёт базу `toir_csharp`, применяет схему
и заполняет демо-данные; Python-база `toir` при этом не изменяется.

Состояние, остановка и логи:

```powershell
.\status.cmd
.\stop.cmd
```

- Логи API и веб-клиентов: `toir-prof-backend\.local\api.log`,
  `web-mock.log`, `web-real.log`.
- Лог PostgreSQL: `runtime\postgres\postgres.log`.
- Порты: PostgreSQL `55432`, API `8000`, mock-web `5173`, real-web `5174`,
  C# API `5188` (при `-WithCSharp`).

## База данных

Портативный кластер работает на `127.0.0.1:55432`; роль приложения — `toir`,
пароль `toir-local`, базы `toir` (рабочая) и `toir_test` (только для тестов).
Аутентификация `trust` допустима только для localhost и учебного стенда.

В `database/` лежат:

- `toir_full.sql` — схема и данные в plain SQL;
- `toir.dump` — архив для `pg_restore`;
- `toir_schema.sql`, `toir_data.sql` — схема и данные раздельно;
- `sql/` — исходные `schema.sql`, `seed.sql`, `functions.sql`, `triggers.sql`,
  `procedures.sql`;
- `row-counts.csv` — контрольные количества строк.

Восстановление, проверка и перенос описаны в [`database/README.md`](database/README.md).
Не восстанавливайте дамп поверх рабочей `toir` без резервной копии.

## Проверки

### Backend

Нужна запущенная PostgreSQL и отдельная тестовая база, имя которой начинается
с `toir_test`. Рабочую `toir` указывать нельзя — тесты очищают базу:

```powershell
cd toir-prof-backend
$env:TEST_DATABASE_URL = 'postgresql://USER:PASSWORD@127.0.0.1:55432/toir_test_local'
.\.venv\Scripts\python.exe -m pytest --tb=short
```

Актуальный прогон: `58 passed, 1 warning` (предупреждение Starlette об `httpx`).
Подробности и пример строки подключения — в
[`toir-prof-backend/README.md`](toir-prof-backend/README.md#проверки).

Docker-вариант:

```powershell
cd toir-prof-backend
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from tests
docker compose -f docker-compose.test.yml down
```

### Веб-клиент

```powershell
cd web
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Актуальный прогон: `72 passed` в 12 файлах; `typecheck` и production-сборка
проходят, результат сборки — `web/dist`.

### Windows-клиент (Rust)

```powershell
cd windows
cargo test --locked
cargo build --release --locked
```

Результат сборки — `windows\target\release\toir-prof.exe`.

### Android-клиент

```powershell
cd android
.\build-prototype.ps1            # APK: app\build\outputs\apk\debug\app-debug.apk
.\build-prototype.ps1 -DeviceTests
```

Локальные unit-тесты лежат в `android/app/src/test`, instrumentation — в
`android/app/src/androidTest`. Нужны JDK 25 и SDK 37.

### C# backend и десктоп

Отдельная тестовая база `toir_test_csharp` (имя обязано начинаться с `toir_test`):

```powershell
cd toir-prof-csharp
$env:TEST_DATABASE_URL = 'Host=127.0.0.1;Port=55432;Database=toir_test_csharp;Username=toir;Password=toir-local'
dotnet test .\ToirProf.slnx -c Release
```

```powershell
cd desktop-csharp
dotnet test .\Toir.Prof.Desktop.sln -c Release
```

Актуальный прогон: backend `54 passed`, десктоп `48 passed`. Подробности —
в [`toir-prof-csharp/README.md`](toir-prof-csharp/README.md) и
[`desktop-csharp/README.md`](desktop-csharp/README.md).

## Развёртывание

Скрипт собирает переносимый снимок проекта в `artifacts/deploy`:

```powershell
.\scripts\deploy.cmd
```

Эквивалентный вызов PowerShell с параметрами:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy.ps1 `
  -TargetDir artifacts\deploy -ApiPort 8000
```

| Параметр | По умолчанию | Назначение |
|---|---|---|
| `-TargetDir` | `artifacts\deploy` | каталог результата; относительный путь считается от корня проекта |
| `-ApiPort` | `8000` | порт API, встраиваемый в production-сборку web как `http://localhost:<port>/api/v1` |
| `-SkipWebBuild` | выкл. | использовать существующий `web/dist`, не собирать заново |
| `-SkipTests` | выкл. | не запускать тесты backend и web |
| `-Zip` | выкл. | дополнительно упаковать результат в zip рядом с `TargetDir` |

Что делает скрипт:

1. Проверяет путь и не даёт удалить что-либо за пределами `TargetDir`.
2. Если не указан `-SkipTests`, запускает `pytest` (при доступной тестовой БД) и
   `npm.cmd test`.
3. Если не указан `-SkipWebBuild`, собирает web с `VITE_USE_MOCK=false` и
   `VITE_API_URL=http://localhost:<ApiPort>/api/v1`.
4. Копирует backend без `.venv`, `.env`, `.local`, кэшей и логов; production-сборку
   web; SQL-схему и сиды; скрипты; корневой README.
5. Копирует `windows/`, `android/`, `desktop-csharp/`, `toir-prof-csharp/`, если
   такие каталоги есть; отсутствующие пропускает с предупреждением.
6. Пишет `DEPLOY-INFO.txt` и маркер `.toir-deploy`, при `-Zip` создаёт архив.

Структура результата:

```text
artifacts\deploy\
  toir-prof-backend\   FastAPI, SQL, тесты, docs
  web\                 production-сборка Vite
  database\            schema.sql, seed.sql, functions.sql, triggers.sql, procedures.sql
  scripts\             bootstrap/start/status/stop/deploy
  README.md
  DEPLOY-INFO.txt
  windows\             (если есть) Rust-клиент
  android\             (если есть) Kotlin-клиент
  desktop-csharp\      (если есть) Avalonia-десктоп
  toir-prof-csharp\    (если есть) C# backend
```

Не копируются: `runtime/`, `.env`, `.venv`, `node_modules`, дампы рабочей БД,
логи и секреты. Повторный запуск идемпотентен: скрипт пересоздаёт только свои
подкаталоги. Если `TargetDir` не пуст и не помечен `.toir-deploy`, скрипт
остановится и попросит выбрать пустой каталог.

Deploy-снимок — это не установщик. Backend в нём требует Python-окружения и
PostgreSQL, `web/` — статическая сборка, C#-компонентам нужен .NET SDK 10.
Для локального стенда запускайте `start.cmd` из исходного репозитория.

## Резервная копия

Рабочая база доступна через портативный `pg_dump`:

```powershell
$bin = '.\runtime\postgres\pgsql\bin'
New-Item -ItemType Directory -Force .\artifacts\backups | Out-Null
& "$bin\pg_dump.exe" -h 127.0.0.1 -p 55432 -U toir -Fc `
  -f ".\artifacts\backups\toir-$(Get-Date -Format yyyyMMdd-HHmmss).dump" toir
```

Каталог `artifacts/` исключён из git. Готовые переносимые дампы также лежат в
`database/`; не заменяйте ими рабочую базу без проверки.

## Диагностика

**Порт занят.** `start.ps1` проверяет `8000`, `5173`, `5174` и завершается с
ошибкой, если порт слушает другой процесс. Посмотрите `.\status.cmd`, остановите
стенд `.\stop.cmd` или найдите процесс:

```powershell
Get-NetTCPConnection -LocalPort 8000 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

**PostgreSQL не запускается.** Проверьте `runtime\postgres\postgres.log` и статус:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\toir-prof-backend\scripts\dev-db.ps1 status
```

Проект должен лежать в ASCII-пути без кириллицы; иначе передайте `-PgRoot` в
`dev-db.ps1`. Если архив PostgreSQL повреждён, удалите
`runtime\postgresql-17.6-1-windows-x64-binaries.zip` и повторите `setup.cmd`.

**Python или venv.** Проверьте `python --version` (нужен 3.13+). Если venv
повреждён, удалите `toir-prof-backend\.venv` и снова запустите `setup.cmd`.

**Node.js и web.** Нужен Node.js 20+. Если сборка падает из-за зависимостей:

```powershell
cd web
npm.cmd install
npm.cmd run build
```

**API не отвечает.** Проверьте `http://127.0.0.1:8000/health`, лог
`toir-prof-backend\.local\api.log` и переменную `VITE_API_URL`. Для real-режима
открывайте `http://localhost:5174`, для mock — `http://localhost:5173`. При
запросах с другого origin backend должен разрешать его в `CORS_ORIGINS`.

**Первый запуск долгий.** Скачивание PostgreSQL 17.6 (~314 МБ) и установка
зависимостей требуют интернета и нескольких минут. Это происходит один раз.

**PowerShell не запускает `.ps1`.** Обёртки `.cmd` уже используют
`-ExecutionPolicy Bypass`; при прямом вызове скрипта добавьте этот параметр.

## Документация

- [`docs/README.md`](docs/README.md) — индекс требований, отчётов, разработки и архива.
- [`toir-prof-backend/README.md`](toir-prof-backend/README.md) — API, роли, бизнес-правила.
- [`toir-prof-backend/docs/LOCAL-WINDOWS.md`](toir-prof-backend/docs/LOCAL-WINDOWS.md) — запуск без Docker.
- [`toir-prof-backend/docs/DATABASE.md`](toir-prof-backend/docs/DATABASE.md) — схема и ограничения БД.
- [`web/README.md`](web/README.md) — веб-клиент, mock/real, печать и экспорт.
- [`database/README.md`](database/README.md) — дампы и восстановление.

## Ограничения

- Стенд учебный: пароль `toir-local`, `trust`-аутентификация PostgreSQL и
  демонстрационные учётные записи допустимы только для localhost.
- Обновление данных в web — polling (60 с на дашборде); WebSocket/SSE не реализован.
- Docker-конфигурация включена, но основной локальный путь — портативный
  PostgreSQL без Docker.
- C# API и десктоп — параллельная реализация для проверки стека; Python-backend
  остаётся основным для web и Android.

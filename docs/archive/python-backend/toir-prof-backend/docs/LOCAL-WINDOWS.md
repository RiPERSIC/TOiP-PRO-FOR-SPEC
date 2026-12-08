# Локальный запуск на Windows без Docker и без прав администратора

Проверено 06.12.2026: Windows x64, Python 3.13.17, PostgreSQL 17.6 (portable binaries), обычный пользователь без прав администратора. Docker, `psql` в PATH и служба PostgreSQL не нужны.

## Размещение проекта

Весь стенд лежит в одной папке с ASCII-путём:

```text
toir-prof\
  toir-prof-backend\   # FastAPI, тесты, .venv, .env
  web\                 # React + Vite
  database\            # дампы и исходные SQL-файлы
  runtime\postgres\    # портативный PostgreSQL 17.6
  scripts\             # общий запуск и остановка
```

PostgreSQL на Windows может не работать, если каталог данных содержит не-ASCII символы. Поэтому портативный кластер хранится внутри проекта в `runtime\postgres` и запускается с ASCII-путём:

```text
runtime\postgres\pgsql     # бинарники PostgreSQL 17.6
runtime\postgres\pgdata    # кластер (UTF-8, trust, порт 55432)
runtime\postgres\postgres.log
```

Исходники, `.venv`, `.env` и логи API остаются в каталоге проекта. Каталог `.local/` добавлен в `.gitignore`.

## 1. PostgreSQL уже в комплекте

Скачивать и распаковывать ничего не нужно: бинарники и инициализированный кластер с демо-данными поставляются вместе с проектом. Проверка:

```powershell
Test-Path ..\runtime\postgres\pgsql\bin\pg_ctl.exe   # True
Test-Path ..\runtime\postgres\pgdata\PG_VERSION      # True
```

Другой ASCII-путь можно передать параметром `-PgRoot`, например `-PgRoot C:\toir-pg`; путь не должен содержать кириллицу или пробелы. Если кластер удалён, `dev-db.ps1 init` создаст пустой, после чего выполните `app.bootstrap init` и `app.bootstrap seed`.

## 2. Инициализировать и запустить БД

`scripts/dev-db.ps1` идемпотентен: `init` создаёт кластер при первом запуске, затем запускает PostgreSQL, создаёт роль и базы. Повторный `init` не удаляет данные.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 init
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 status
```

Параметры кластера:

| Параметр | Значение |
|---|---|
| Адрес | `127.0.0.1` |
| Порт | `55432` |
| Суперпользователь кластера | `postgres`, trust-аутентификация только с localhost |
| Роль приложения | `toir` / пароль `toir-local` |
| Базы | `toir` (рабочая), `toir_test` (только для тестов), владелец `toir` |
| Кодировка / локаль | UTF8 / C |
| Часовой пояс сервера | Europe/Moscow (наследуется от Windows) |

Команды управления:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 stop
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 restart
```

`init`/`start` также переустанавливают пароль роли `toir` в `toir-local`, чтобы состояние было предсказуемым. Это только локальный учебный стенд; снаружи порт не слушается.

## 3. Создать venv и установить зависимости

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
```

На Python 3.13.17 все закреплённые версии установились колёсами, изменения пинов не потребовались. `requirements-dev.txt` включает `requirements.txt`.

## 4. Создать `.env`

`.env` уже в `.gitignore`; не коммитьте его. Из корня `toir-prof-backend`:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes); $rng.Dispose()
$secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$font = (Resolve-Path .\assets\NotoSans-Regular.ttf).Path
$lines = @(
  'POSTGRES_DB=toir',
  'POSTGRES_USER=toir',
  'POSTGRES_PASSWORD=toir-local',
  'DATABASE_URL=postgresql://toir:toir-local@127.0.0.1:55432/toir',
  "JWT_SECRET=$secret",
  "PDF_FONT=$font",
  'CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173,http://localhost:3000',
  'PUBLIC_API_URL=http://localhost:8000',
  'RATE_LIMIT=100',
  'LOGIN_RATE_LIMIT=10'
)
[System.IO.File]::WriteAllLines((Join-Path (Get-Location) '.env'), $lines, (New-Object System.Text.UTF8Encoding($false)))
```

`JWT_SECRET` — 64 hex-символа (32 случайных байта). `PDF_FONT` — абсолютный Windows-путь к поставляемому шрифту; нужен для кириллицы в PDF. Если проект перенесли, путь в `.env` нужно обновить. Pydantic читает `.env` как UTF-8, поэтому кириллица в пути к шрифту допустима.

## 5. Применить схему и загрузить демо-данные

```powershell
.\.venv\Scripts\python.exe -m app.bootstrap init
.\.venv\Scripts\python.exe -m app.bootstrap seed
```

Обе команды повторяемые. `init` не пересоздаёт существующую БД и проверяет контрольную сумму миграции `001`. `seed` не сбрасывает изменённые пароли и не дублирует записи. Ожидаемый вывод `seed`:

```text
Demo data ready: 15 equipment, 3 workshops, 3 brigades, 10 materials, 18 schedule entries, 12 users
Demo password: toir2027 (change before external deployment)
```

## 6. Запустить API

```powershell
New-Item -ItemType Directory -Force -Path .\.local | Out-Null
$api = Start-Process -FilePath (Resolve-Path '.\.venv\Scripts\python.exe') `
  -ArgumentList '-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8000','--no-access-log' `
  -WorkingDirectory (Get-Location).Path `
  -RedirectStandardOutput '.\.local\api.out.log' `
  -RedirectStandardError '.\.local\api.log' `
  -WindowStyle Hidden -PassThru
$api.Id
```

Основной журнал Uvicorn — `.local\api.log` (stderr), служебный stdout — `.local\api.out.log`. PID из `$api.Id` — это процесс-лаунчер venv; фактический сервер слушает порт:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 8000 | Select-Object LocalAddress,LocalPort,OwningProcess
```

Проверка:

```powershell
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/health).StatusCode   # 200
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/docs).StatusCode     # 200
$body = @{ email='admin@toir-prof.ru'; password='toir2027' } | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/auth/login `
  -ContentType 'application/json' -Body $body
$h = @{ Authorization = "Bearer $($login.data.accessToken)" }
(Invoke-WebRequest -UseBasicParsing -Uri http://127.0.0.1:8000/api/v1/equipment -Headers $h).StatusCode
(Invoke-WebRequest -UseBasicParsing -Uri http://127.0.0.1:8000/api/v1/work-orders -Headers $h).StatusCode
```

В PowerShell 5.1 кириллица в выводе JSON может отображаться как mojibake из-за кодовой страницы консоли; сами ответы API корректны в UTF-8. Для читаемого вывода:

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
```

Остановка API (останавливайте процесс-владелец порта, а не только лаунчер):

```powershell
$apiPid = (Get-NetTCPConnection -State Listen -LocalPort 8000).OwningProcess
Stop-Process -Id $apiPid -Force
```

Демо-вход: `admin@toir-prof.ru` / `toir2027`. Остальные пользователи и роли — в `README.md`. Базовый URL: `http://localhost:8000/api/v1`, алиас: `http://localhost:8000/api`.

## 7. Запустить интеграционные тесты

Тесты используют только базу, имя которой начинается с `toir_test`; перед каждым тестом её таблицы очищаются. Не указывайте в `TEST_DATABASE_URL` рабочую базу.

```powershell
$env:TEST_DATABASE_URL = 'postgresql://toir:toir-local@127.0.0.1:55432/toir_test'
.\.venv\Scripts\python.exe -m pytest --tb=short
```

Ожидаемый результат на этой машине:

```text
52 passed, 1 warning
```

Предупреждение Starlette о будущей замене транспорта `httpx` в `TestClient` не является падением. Три теста добавлены для контрактных проверок: русские подписи и фиксированный порядок категорий в `/analytics/requests-slices`, ограничение динамики простоя 120 днями в `/analytics/downtime`, а также русские заголовки и значения в CSV-экспорте.

## 8. Полная остановка и очистка

```powershell
# 1. API
$apiPid = (Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue).OwningProcess
if ($apiPid) { Stop-Process -Id $apiPid -Force }

# 2. PostgreSQL
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 stop

# 3. По желанию: удалить одноразовые артефакты
Remove-Item -Recurse -Force ..\runtime\postgres\pgdata             # данные БД
Remove-Item -Recurse -Force .\.local                               # логи API и старые журналы
Remove-Item -Recurse -Force .\.venv                                # окружение Python
Remove-Item -Force .\.env                                          # локальный секрет
```

Удаление `runtime\postgres\pgdata` уничтожает учебную БД без возможности восстановления. Для повторного запуска после очистки выполните шаги 2–6 заново; `dev-db.ps1 init` создаст пустой кластер.

## Ограничения

- Нет Docker и нет прав администратора: PostgreSQL не регистрируется как служба и не стартует автоматически после перезагрузки. После перезагрузки выполните `dev-db.ps1 start` и заново запустите API.
- Кластер и бинарники лежат в `runtime\postgres` внутри проекта. Если проект перенести в каталог с кириллицей, PostgreSQL может не запуститься; используйте ASCII-путь или параметр `-PgRoot` (порт и учётные данные те же).
- `trust`-аутентификация и пароль `toir-local` допустимы только для localhost и учебного стенда. Для внешнего доступа нужны HTTPS, собственные пароли, отдельный `JWT_SECRET` и настройка firewall.
- Данные не резервируются. Скрипт не делает backup/restore и не запускает `pg_dump`.
- Проверено на Python 3.13.17. README также упоминает Python 3.14; закреплённые зависимости совместимы с 3.13, для 3.14 отдельный прогон здесь не выполнялся.

# ТОиР-Проф

Учебный стенд системы управления техническим обслуживанием и ремонтами (ТОиР)
АО «Приволжский машиностроительный завод». Финальная версия — полностью на C#:

- **backend** — ASP.NET Core / .NET 10, REST API `/api/v1`;
- **web** — React 18 + TypeScript + Vite 5, работает через C# API;
- **android** — Kotlin-клиент бригады, работает через C# API;
- **desktop** — Avalonia 11 / .NET 10, рабочее место мастера.

Python-бэкенд, Rust-клиент и старые SQL-дампы перенесены в архив
[`docs/archive/`](docs/archive/) и в рабочем стенде не используются.

## Дерево проекта

```text
TOiP-PRO-FOR-SPEC\
├─ backend\                  C# API: ASP.NET Core, SQL, тесты
├─ web\                      веб-клиент: React + TypeScript + Vite
├─ android\                  Android-клиент бригады: Kotlin
├─ desktop\                  десктоп мастера: Avalonia / .NET 10
├─ dist\                     готовые сборки (в git не входит)
│  ├─ android\TOiR-Prof-debug.apk
│  └─ desktop\win-x64\Toir.Prof.Desktop.exe
├─ docs\
│  ├─ requirements\          требования (Приложения 5 и 6)
│  ├─ development\           материалы разработки, тестовые учётки
│  ├─ reports\               отчёты
│  └─ archive\               архив: python-backend\, windows-rust\
├─ scripts\                  PowerShell-скрипты управления стендом
├─ runtime\                  PostgreSQL, .env, логи (создаётся автоматически)
├─ setup.cmd                 установка окружения
├─ start.cmd                 запуск стенда
├─ status.cmd                состояние процессов
├─ stop.cmd                  остановка
├─ backup.cmd                резервная копия БД
├─ build.cmd                 сборка desktop, web и APK в dist\
├─ test.cmd                  все тесты
├─ web-check.cmd             браузерная проверка работающего сайта (Python/Playwright)
└─ README.md
```

## Требования

- Windows 10/11 x64, PowerShell 5.1+.
- .NET SDK 10 или новее.
- Node.js 20+ и npm.
- PostgreSQL 17.x; портативная версия 17.6 скачивается автоматически
  (~315 МБ) при первом `setup.cmd`.
- Для Android: Android Studio, JDK 25 и Android SDK 37.

## Быстрый старт

```powershell
.\setup.cmd    # подготовить окружение без запуска (необязательно)
.\start.cmd    # подготовить при необходимости и запустить стенд
```

После запуска:

| Адрес | Что это |
|---|---|
| <http://localhost:5173> | веб-клиент через C# API |
| <http://127.0.0.1:5188/api/v1> | базовый URL C# API |
| <http://127.0.0.1:5188/docs> | Swagger UI |
| <http://127.0.0.1:5188/health> | проверка здоровья API |

Демо-вход: **`admin@toir-prof.ru` / `toir2027`**. Остальные демо-учётки —
в [`docs/development/TEST-ACCOUNT.md`](docs/development/TEST-ACCOUNT.md).

Опции запуска:

```powershell
.\start.cmd -Desktop          # плюс Avalonia-десктоп из dist\desktop
.\start.cmd -ApiHost 0.0.0.0  # API доступен в локальной сети (для Android)
.\status.cmd                  # состояние API, web и PostgreSQL
.\stop.cmd                    # остановить процессы, данные сохраняются
```

## Сборка

```powershell
.\build.cmd                   # desktop + web + APK
.\build.cmd -SkipAndroid      # только desktop и web
```

Результаты:

- `dist\desktop\win-x64\Toir.Prof.Desktop.exe` — self-contained десктоп;
- `dist\android\TOiR-Prof-debug.apk` — debug-APK;
- `web\dist\` — production-сборка сайта.

## Тесты

Дополнительная часть: **1С, Python-проверки и необязательные примерные данные**:

```cmd
exampledata.cmd              REM явно добавить учебный парк, историю ремонтов и календарь
onec-demo.cmd                REM локальный симулятор 1С, отдельное окно
test-python.cmd              REM Python: API + PostgreSQL + обмен 1С
test-python.cmd -Desktop     REM плюс клики настоящего Windows-приложения
test-python.cmd -Web         REM плюс браузерные проверки запущенного сайта
web-check.cmd                REM только браузер: вход, все вкладки, аналитика, итог
```

`exampledata.cmd` не вызывается при обычной установке/запуске и не создаёт дубли.
Подключения C# API к PostgreSQL работают с **Pooling=false**: соединение открывается
на время операции и закрывается по завершении.
Размещённый API и нативная обработка 1С (EPF/CFE): [onec/README.md](onec/README.md).
Порядок публикации API и веба: [DEPLOY-HOSTED.md](DEPLOY-HOSTED.md).
Настройка 1С и кнопка в desktop: [docs/ONEC.md](docs/ONEC.md);
состав примеров: [docs/EXAMPLE-DATA.md](docs/EXAMPLE-DATA.md);
запуск и покрытие Python: [qa/README.md](qa/README.md).

```powershell
.\test.cmd            # backend + desktop + web + Android
```

Отдельные наборы:

| Команда | Что проверяет |
|---|---|
| `dotnet test backend\ToirProf.slnx -c Release` | C# API, 78 тестов (нужна `TEST_DATABASE_URL`) |
| `dotnet test desktop\Toir.Prof.Desktop.sln -c Release` | Avalonia-десктоп, 114 тестов |
| `npm.cmd test` в `web\` | веб-клиент, 110 тестов |
| `gradlew.bat :app:testDebugUnitTest` в `android\` | Android unit-тесты |
| `web-check.cmd` | браузерный сценарий: вход, 8 вкладок, аналитика и фильтр цехов (нужен `start.cmd`) |
| `python test\web\run.py` | 10 браузерных проверок боевого сайта на Selenium: клики по меню, KPI, таблицам, фильтрам и отчётам; `--headed` показывает окно браузера, адрес меняется через `TOIR_WEB_URL` |
| `python test\web\live.py` | открывает обычное окно Edge/Chrome и кликает прямо в нём; окно остаётся открытым после проверок |

Браузерные проверки `test/web` не требуют локального стенда и PowerShell:
установка и запуск описаны в [test/web/README.md](test/web/README.md).

`test.cmd` сам поднимает PostgreSQL, создаёт `toir_test_csharp` и выставляет
`TEST_DATABASE_URL`. Имя тестовой базы обязано начинаться с `toir_test` —
тесты очищают её данные.

## База данных

Портативный кластер: `127.0.0.1:55432`. Роль приложения — `toir_app`,
суперпользователь кластера — `toir_setup`; пароли хранятся в `runtime\`.

- `toir_csharp` — рабочая база C# API (демо-данные);
- `toir_test_csharp` — тестовая база.

Схема и сиды применяются автоматически: `Toir.Api --migrate` и `--seed`.
Подключение задаётся в `runtime\.env` (`DATABASE_URL`, `JWT_SECRET`).

Резервная копия:

```powershell
.\backup.cmd                  # в backups\
.\backup.cmd -OutputDirectory D:\backups
```

## Диагностика

```powershell
.\status.cmd
```

- Логи API: `runtime\logs\api.log`, web: `runtime\logs\web.log`.
- Браузерный отчёт: `artifacts\web-scan\report.json`, снимки ошибок — рядом.
- Лог PostgreSQL: `runtime\postgres\postgres.log`.
- Порты: PostgreSQL `55432`, C# API `5188`, web `5173`.

**Порт занят.** `start.cmd` проверяет порты и завершается с ошибкой, если порт
слушает чужой процесс. Найдите процесс:

```powershell
Get-NetTCPConnection -LocalPort 5188 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

**PostgreSQL не запускается.** Проверьте `runtime\postgres\postgres.log`. Если
архив повреждён, удалите `runtime\postgresql-17.6-1-windows-x64-binaries.zip`
и повторите `setup.cmd`.

**Web не собирается.** Проверьте Node.js 20+ и переустановите зависимости:

```powershell
cd web
npm.cmd ci
npm.cmd run build
```

**PowerShell не запускает `.ps1`.** Обёртки `.cmd` уже используют
`-ExecutionPolicy Bypass`; при прямом вызове добавьте этот параметр.

## Документация

- [`docs/README.md`](docs/README.md) — индекс документации.
- [`backend/README.md`](backend/README.md) — API, роли, бизнес-правила.
- [`web/README.md`](web/README.md) — веб-клиент, режимы, печать и экспорт.
- [`android/README.md`](android/README.md) — Android-клиент бригады.
- [`desktop/README.md`](desktop/README.md) — десктоп мастера.
- [`РУКОВОДСТВО.md`](РУКОВОДСТВО.md) — краткое руководство пользователя.

## Ограничения

- Стенд учебный: демонстрационные пароли допустимы только для localhost.
- Обновление данных в web — polling; WebSocket/SSE не реализован.
- `runtime\`, `dist\`, `web\dist\`, `node_modules\` и секреты в git не входят.
- Python- и Rust-реализации сохранены только в архиве и не поддерживаются.

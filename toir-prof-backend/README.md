# ТОиР-Проф — раздел Стёпы

Готовый исходный проект backend: PostgreSQL 17, FastAPI, REST API, JWT/RBAC, SQL-ограничения и аудит, реальные PDF/CSV/XLSX, импорт оборудования и материалов, учебная заглушка 1С.

Основание: Приложения 5 и 6, план распределения `123.md` и переданный командой `API-CONTRACT.md` версии 1.0 от 06.12.2026. Сохранена терминология контракта: camelCase, `repair`, `canceled`, `done`, маршруты `/maintenance-schedule`, строковые ID `WS-1`, `EQ-001` и т. п. У новых записей ID — случайная UUID-строка; клиенты не должны конструировать ID самостоятельно.

**Перед подключением существующего web прочитайте [изменения контракта](docs/INTEGRATION.md).** Скачивание экспорта теперь возвращает настоящий бинарный файл, а не JSON с текстом. Также исправлены ограничения доступа и бизнес-правила mock. Это backend версии 1.1, а не буквальное воспроизведение дефектов mock 1.0.

## Быстрый запуск с Docker

Нужны Docker Engine / Docker Desktop с Compose. На Windows Docker Desktop должен работать в режиме Linux containers.

В PowerShell из корня проекта:

```powershell
powershell -NoProfile -File .\scripts\setup.ps1
```

Скрипт создаёт `.env` со случайным JWT_SECRET, собирает API, запускает PostgreSQL, применяет схему и загружает демонстрационные данные. Результат:

- Swagger: <http://localhost:8000/docs>
- OpenAPI JSON: <http://localhost:8000/openapi.json>
- Проверка: <http://localhost:8000/health>
- Базовый URL клиентов: `http://localhost:8000/api/v1`
- Совместимый алиас базового URL: `http://localhost:8000/api`

В Linux/macOS: `sh scripts/setup.sh` (нужен Python 3 для генерации секрета).

```powershell
docker compose ps
docker compose logs api
docker compose down
```

`down` сохраняет данные. Параметр `-v` удаляет том базы, поэтому обычный скрипт остановки его не использует.

## Демо-пользователи

Пароль всех учебных аккаунтов: **toir2027**. Это только демонстрационные учётные записи.

| Роль | Email | Область |
|---|---|---|
| admin | admin@toir-prof.ru | Всё |
| manager | egorov@toir-prof.ru, gromov@toir-prof.ru | Чтение и экспорт |
| engineer | belov@toir-prof.ru, zaytsev@toir-prof.ru | Справочники, график, свои заявки; без списания |
| master | ivanov@toir-prof.ru | Цех WS-1 |
| master | petrov@toir-prof.ru | Цех WS-2 |
| master | sidorov@toir-prof.ru | Цех WS-3 |
| brigade_member | kuznetsov@toir-prof.ru, volkov@toir-prof.ru | BR-1 |
| brigade_member | morozov@toir-prof.ru | BR-2 |
| brigade_member | lebedev@toir-prof.ru | BR-3 |

Сиды включают 15 единиц оборудования, 3 цеха, 3 бригады, 6 видов ТО, 10 материалов, 18 записей графика на 2027 год из Приложения 6 и 3 демонстрационные закрытые заявки относительно реального серверного времени. Цены материалов и история закрытых заявок — дополнительные учебные данные, а не факты из Приложения 6. Времена TP в нормативах заданы примерными значениями внутри диапазонов из приложения.

**Время не заморожено на 09.03.2027.** Часовой пояс предприятия — Europe/Moscow. JWT, срок ссылок и проверки дат работают по реальным часам сервера.

## Запуск без Docker

Пошаговая инструкция для Windows без Docker и без прав администратора (portable PostgreSQL 17, отдельный venv, `.env`, запуск API и тестов): **[docs/LOCAL-WINDOWS.md](docs/LOCAL-WINDOWS.md)**.

Проверенная среда: Python 3.14 и PostgreSQL 17.12. PostgreSQL должен поддерживать расширение `btree_gist` (входит в стандартный образ `postgres:17`).

1. Создайте отдельную базу `toir` и пользователя с правом создавать таблицы и расширение `btree_gist` в этой базе.
2. Скопируйте `.env.example` в `.env`, задайте DATABASE_URL и случайный JWT_SECRET.
3. Из корня проекта запустите:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
powershell -NoProfile -File .\scripts\start-local.ps1
```

Первую команду используют для значения JWT_SECRET. Скрипт создаёт `.venv`, устанавливает зависимости, применяет миграцию, сиды и запускает API.

Ручной эквивалент:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.bootstrap init
.\.venv\Scripts\python.exe -m app.bootstrap seed
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
```

Миграции и сиды повторяемые; повторный запуск не удаляет данные и не сбрасывает изменённые пароли. Контрольная сумма схемы предотвращает незаметное применение изменённой миграции к существующей базе. Для дальнейших релизов нужны новые миграции, а не редактирование уже применённой `001`.

## Что передать одноклассникам

| Кому | Что открыть |
|---|---|
| Лёхе (web) | `docs/INTEGRATION.md`, `docs/openapi.json`, `examples/web-client.ts` |
| Дане (desktop) | Swagger, `docs/INTEGRATION.md`, Postman; требуется HTTP-клиент, а не прямой доступ к БД |
| Льву (APK) | Те же контракт и Postman; Android Emulator использует `http://10.0.2.2:8000/api/v1` |
| Серёге | `docs/DATABASE.md`, SQL-файлы, `docs/REQUIREMENTS.md`, `docs/VERIFICATION.md` |

На реальном телефоне или чужом компьютере вместо localhost укажите LAN-IP машины с API. Порт 8000 должен быть доступен в локальной сети. Для внешней эксплуатации нужны HTTPS, собственные пароли и отдельный секрет; поставляемая Compose-конфигурация предназначена для учебного стенда.

## Структура

```text
app/                  HTTP API, доменные операции, доступ к SQL, безопасность, отчёты
sql/schema.sql        Таблицы, PK/FK/UNIQUE/CHECK, индексы, запрет пересечений бригад
sql/triggers.sql      Защита статусов и дат, списание со склада, аудит
sql/functions.sql     Расчёт простоев и следующей даты ТО
sql/procedures.sql    Сводный отчёт по цеху
sql/seed.sql          Предметные данные Приложения 6
api/postman/          Коллекция запросов и окружение
docs/                 Контракт, схема, соответствие требованиям, отчёт о проверке
examples/             Шаблоны импорта и пример HTTP-клиента
tests/                Интеграционные тесты на настоящем PostgreSQL
assets/               Шрифт для кириллицы в PDF и его лицензия
scripts/              Запуск и остановка
```

## Проверки

Тесты очищают **только отдельную тестовую базу**. Её имя обязательно начинается с `toir_test`. Никогда не используйте для TEST_DATABASE_URL базу с нужными данными.

Docker-вариант:

```powershell
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from tests
docker compose -f docker-compose.test.yml down
```

Локальный вариант с заранее созданной отдельной базой:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
$env:TEST_DATABASE_URL='postgresql://toir:toir-test@localhost:55432/toir_test'
.\.venv\Scripts\python.exe -m pytest --tb=short
```

Результаты фактического прогона и ограничения проверки перечислены в [VERIFICATION.md](docs/VERIFICATION.md). Docker-конфигурация включена; её запуск зависит от наличия Docker на машине.

Для регенерации OpenAPI, Postman и XLSX-примеров:

```powershell
.\.venv\Scripts\python.exe -m app.bootstrap artifacts
```

Postman-коллекция содержит все маршруты и сохраняет токены после login/refresh. Для операций над сущностью установите `entityId` нужного типа. Это каталог запросов для ручной проверки, а не сценарий, который следует бездумно запускать сверху вниз: часть операций изменяет данные и требует подготовленного состояния.

Код и документация подготовлены с помощью ИИ и проверены автоматическими тестами. Команде следует изучить реализацию и адаптировать её к своим клиентам перед защитой.

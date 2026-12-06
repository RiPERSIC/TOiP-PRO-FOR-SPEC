# ТОиР-Проф API

FastAPI + PostgreSQL, JWT/RBAC и общий REST-контракт для сайта, Windows и Android. Основной URL — `/api/v1`, совместимый алиас — `/api`.

## Windows: установка и запуск

Из корня всего проекта запустите `setup.cmd`, затем `start.cmd`. Нужны Python 3.13+ и PostgreSQL 17+ (установленный либо portable в `runtime/postgres/pgsql`). Готовая поставка содержит Node.js и собранный сайт; при наличии `web/dist/index.html` npm не требуется.

Setup создаёт отдельный кластер внутри `runtime/postgres/pgdata`, порт 55432, применяет миграции 001/002 и создаёт только администратора. Оборудование, заявки, цеха, бригады и пользователи добавляются через Windows-клиент/API. Производственная установка не вызывает `seed` и не создаёт демонстрационные записи.

Случайные секреты находятся в игнорируемом `runtime/.env`. Первичный email и пароль — в `runtime/first-login.txt`; они не выводятся в Git или журналы. Повторный setup не сбрасывает пароль администратора и не удаляет данные.

- API: `http://127.0.0.1:8000/docs`
- Сайт: `http://localhost:5173`
- Android Emulator: `http://10.0.2.2:8000/api/v1`
- Телефон: запустите `start.cmd -ApiHost 0.0.0.0`, укажите в приложении LAN-IP компьютера и порт 8000.
- `status.cmd` проверяет состояние, `backup.cmd` создаёт архив, `stop.cmd` останавливает только процессы этой папки.

## Bootstrap без Windows-скриптов

Задайте `DATABASE_URL`, уникальный `JWT_SECRET`, `BOOTSTRAP_ADMIN_EMAIL` и `BOOTSTRAP_ADMIN_PASSWORD` длиной не менее 12 символов, затем выполните:

```sh
python -m app.bootstrap init
python -m app.bootstrap admin
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`admin` добавляет базовые роли и одну учётную запись, без каталогов или заявок. Повторный вызов не меняет существующий пароль. Docker Compose использует те же команды init/admin; замените все `REPLACE_` значения из `.env.example` перед запуском. Docker в этом сеансе отдельно не проверялся.

## Контракт и мобильные операции

- [Интеграция общего API](docs/INTEGRATION.md).
- [Android: фото, документы, бригадир и офлайн-операции](docs/ANDROID.md).
- [OpenAPI JSON](docs/openapi.json).
- [База данных](docs/DATABASE.md).

Создание цеха: `POST /workshops {code,name}` (администратор). Создание бригады: `POST /brigades {code,name,specialization,workshopId?,isActive?}` (администратор или мастер своего цеха). Назначение бригадира: `PUT /brigades/{id}/leader {leaderId}`.

## Проверки

Тесты используют только отдельную БД с именем, начинающимся на `toir_test`, и очищают её содержимое. Никогда не задавайте рабочую БД в `TEST_DATABASE_URL`.

```powershell
$env:TEST_DATABASE_URL = 'postgresql://test_user:password@127.0.0.1:55439/toir_test_android'
.\.venv\Scripts\python.exe -m pytest --tb=short
```

Последний полный прогон: 58 тестов успешно на отдельном PostgreSQL 19, одно предупреждение Starlette/httpx. Проверены роли, фото, документы, безопасный повтор, офлайн-времена, создание каталогов и bootstrap администратора без начальных данных.

Установочные скрипты проверены в Windows PowerShell 5 из пути с пробелом: setup → start → status → backup → восстановление архива в новую отдельную БД → stop. Рабочая база после setup: 1 администратор, 0 оборудования, 0 заявок, 0 цехов и 0 бригад. Все локальные конфигурации, архивы, живые данные и секреты исключены из Git.

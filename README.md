# ТОиР-Проф — учебный стенд

Один самодостаточный каталог: исходники, портативный PostgreSQL с демо-данными, дампы и скрипты запуска. Docker и права администратора не нужны.

```text
toir-prof\
  toir-prof-backend\   FastAPI, SQL-схема, тесты, .venv, .env
  web\                 React + Vite, mock- и real-режимы
  database\            полный дамп, схема, данные, исходные SQL-файлы
  runtime\postgres\    портативный PostgreSQL 17.6 и кластер с демо-данными
  scripts\             bootstrap.ps1, start.ps1, stop.ps1, status.ps1
  start.cmd            запуск двойным щелчком
  stop.cmd             остановка двойным щелчком
```

## Быстрый запуск

Из корня проекта двойным щелчком по `start.cmd` или командой:

```powershell
.\start.cmd
```

При первом запуске скрипт сам создаёт `.env`, Python venv, устанавливает зависимости, скачивает портативный PostgreSQL 17.6 (~314 МБ) и загружает демо-данные. Это занимает несколько минут и требует интернет. Повторные запуски используют уже готовое окружение.

Скрипт запускает PostgreSQL на `127.0.0.1:55432`, API на `127.0.0.1:8000` и два веб-клиента:

| Адрес | Режим | Данные |
|---|---|---|
| http://localhost:5173 | mock | встроенный mock-бэкенд, сеть не нужна |
| http://localhost:5174 | real | FastAPI + PostgreSQL |

Демо-вход в обоих режимах: `admin@toir-prof.ru` / `toir2027`.

Только один режим:

```powershell
.\scripts\start.ps1 -Mode mock   # только 5173
.\scripts\start.ps1 -Mode real   # только 5174
```

Состояние и остановка:

```powershell
.\scripts\status.ps1
.\stop.cmd
```

Логи API и веб-клиентов: `toir-prof-backend\.local\*.log`.

## Git

Репозиторий: https://github.com/RiPERSIC/TOiP-PRO-FOR-SPEC

```powershell
git clone https://github.com/RiPERSIC/TOiP-PRO-FOR-SPEC.git
cd TOiP-PRO-FOR-SPEC
```

В git входят исходники, документация, дампы `database\` и артефакты проверки печати. Каталог `runtime\` (бинарники PostgreSQL и живой кластер, около 1 ГБ) исключён через `.gitignore`; после клонирования базу нужно восстановить из `database\` по инструкции `database\README.md`.

## База данных

`runtime\postgres\pgdata` — уже инициализированный кластер с рабочими демо-данными (`toir`) и тестовой базой (`toir_test`). PostgreSQL запускается как обычный процесс, не как служба.

`database` содержит переносимые копии:

- `toir_full.sql` — полный дамп схемы и данных;
- `toir.dump` — архив для `pg_restore`;
- `toir_schema.sql`, `toir_data.sql` — раздельно схема и данные;
- `sql\` — исходные `schema.sql`, `seed.sql`, `functions.sql`, `triggers.sql`, `procedures.sql`;
- `row-counts.csv` — контрольные количества строк.

Восстановление и перенос описаны в `database\README.md`.

## Проверки

Бэкенд (нужна запущенная PostgreSQL):

```powershell
cd toir-prof-backend
$env:TEST_DATABASE_URL = 'postgresql://toir:toir-local@127.0.0.1:55432/toir_test'
.\.venv\Scripts\python.exe -m pytest --tb=short
```

Ожидается `52 passed, 1 warning` (предупреждение Starlette про `httpx`).

Веб-клиент:

```powershell
cd web
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Ожидается `72 passed` в 12 файлах, затем успешные typecheck и production build.

## Документация

- `toir-prof-backend\README.md` — API, роли, бизнес-правила.
- `toir-prof-backend\docs\LOCAL-WINDOWS.md` — запуск без Docker.
- `toir-prof-backend\docs\DATABASE.md` — схема и ограничения БД.
- `toir-prof-backend\docs\VERIFICATION.md` — результаты проверки.
- `web\README.md` — веб-клиент, mock/real, печать и экспорт.
- `web\print-check\README.md` — готовые PDF и постраничные скриншоты печати.

## Ограничения

- Бригады по API-контракту доступны только для чтения (`GET /brigades`); CRUD не добавлялся.
- `POST /users` на бэкенде есть, но UI администратора управляет ролью и активностью без отдельной формы создания.
- Обновление данных в web — polling (60 с на дашборде); WebSocket/SSE не реализован.
- Docker, desktop- и APK-клиенты в этом комплекте не проверялись.
- Пароль `toir-local` и `trust`-аутентификация PostgreSQL допустимы только для localhost и учебного стенда.

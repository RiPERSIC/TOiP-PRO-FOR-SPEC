# База данных

В комплекте два взаимодополняющих представления БД.

## 1. Рабочий кластер

`..\runtime\postgres\pgdata` — портативный PostgreSQL 17.6 с базами (при первом запуске `start.cmd` скачивает бинарники и создаёт кластер автоматически):

| База | Назначение |
|---|---|
| `toir` | рабочая БД с демо-данными |
| `toir_test` | только для pytest, очищается тестами |

Параметры: `127.0.0.1:55432`, пользователь `toir`, пароль `toir-local`, UTF-8. Кластер запускается скриптом `..\scripts\start.ps1` или напрямую:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ..\toir-prof-backend\scripts\dev-db.ps1 start
```

## 2. Переносимые дампы

| Файл | Что внутри | Как восстановить |
|---|---|---|
| `toir_full.sql` | схема + данные, plain SQL | `psql -f toir_full.sql` |
| `toir.dump` | схема + данные, custom format | `pg_restore -d toir toir.dump` |
| `toir_schema.sql` | только схема | `psql -f toir_schema.sql` |
| `toir_data.sql` | только данные | `psql -f toir_data.sql` |
| `sql\*.sql` | исходные файлы проекта | `psql -f sql\schema.sql` и т. д. |

Дампы сняты с рабочей базы `toir` без владельцев и привилегий, поэтому восстанавливаются под любой ролью.

## Восстановление в новый кластер

```powershell
$bin = '..\runtime\postgres\pgsql\bin'
$env:PGPASSWORD = 'toir-local'

# пустая база; создаёт суперпользователь кластера, владелец — toir
& "$bin\createdb.exe" -h 127.0.0.1 -p 55432 -U postgres -O toir toir_restore

# вариант 1: plain SQL
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir_restore -v ON_ERROR_STOP=1 -f .\toir_full.sql

# вариант 2: custom dump
& "$bin\pg_restore.exe" -h 127.0.0.1 -p 55432 -U toir -d toir_restore --no-owner --no-privileges .\toir.dump
```

После восстановления проверьте количество строк:

```powershell
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir_restore -c "SELECT count(*) FROM equipment;"
```

Контрольные значения лежат в `row-counts.csv`; версия сервера — в `version.txt`.

## Важно

- Не восстанавливайте дамп поверх работающей `toir` без резервной копии: `toir_full.sql` содержит `DROP ... IF EXISTS`.
- Тесты используют только базы с префиксом `toir_test`.
- Если каталог проекта перенесён в путь с кириллицей, PostgreSQL может не запуститься. Держите проект в ASCII-пути или передайте `-PgRoot` в `dev-db.ps1`.

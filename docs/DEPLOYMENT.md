# Руководство по развёртыванию ТОиР-Проф

Документ описывает установку, настройку, сопровождение и обновление учебного
стенда ТОиР-Проф: C# API, PostgreSQL, веб-клиент, десктоп мастера и
Android-клиент. Основной сценарий — Windows 10/11; для backend предусмотрен
изолированный Docker-вариант.

Версии для печати и передачи: [DEPLOYMENT.pdf](DEPLOYMENT.pdf) и
[DEPLOYMENT.docx](DEPLOYMENT.docx). Исходный Markdown остаётся основным
источником; PDF и DOCX пересобираются скриптом `docs/build_docs.py`.

## 1. Состав стенда

| Компонент | Технологии | Адрес по умолчанию |
|---|---|---|
| C# API | ASP.NET Core / .NET 10 | <http://127.0.0.1:5188/api/v1> |
| Swagger UI | Swashbuckle | <http://127.0.0.1:5188/docs> |
| PostgreSQL | 17.x, портативный кластер | `127.0.0.1:55432` |
| Веб-клиент | React 18, TypeScript, Vite 5 | <http://localhost:5173> |
| Десктоп | Avalonia 11, .NET 10 | `dist\desktop\win-x64\Toir.Prof.Desktop.exe` |
| Android | Kotlin, Gradle | `dist\android\TOiR-Prof-debug.apk` |

Поток данных:

```text
web / desktop / android
          │ HTTPS или HTTP, JSON + JWT
          ▼
      C# API :5188
          │ Npgsql, SQL, транзакции
          ▼
   PostgreSQL :55432
```

Клиенты не обращаются к PostgreSQL напрямую. Все проверки прав, остатков,
переходов статусов и идемпотентности выполняет API и SQL-триггеры.

## 2. Требования

### 2.1. Обязательные

- Windows 10/11 x64, PowerShell 5.1 или новее.
- .NET SDK 10.0.100+.
- Node.js 20+ и npm.
- PostgreSQL 17.x. Если сервер не найден, `setup.cmd` скачивает портативную
  сборку 17.6 (~315 МБ) в `runtime\postgres`.
- Свободные порты `55432`, `5188`, `5173`.
- Не менее 3 ГБ свободного диска для runtime, зависимостей и сборок.

### 2.2. Для сборки Android

- JDK 25.
- Android SDK 37: platform 37, build-tools 37, platform-tools.
- Переменная `ANDROID_HOME` или `ANDROID_SDK_ROOT`, либо стандартный путь
  `%LOCALAPPDATA%\Android\Sdk`.

### 2.3. Для Docker-варианта

- Docker Desktop с Linux-контейнерами.
- Свободные порты `8000` и `5433` (можно изменить параметрами скрипта).

Проверка версий:

```powershell
dotnet --version
node --version
npm.cmd --version
java -version
```

## 3. Быстрая установка на Windows

Из корня репозитория:

```powershell
.\setup.cmd
```

Скрипт выполняет:

1. Проверяет .NET SDK и Node.js.
2. Находит PostgreSQL 17 или скачивает портативную сборку.
3. Создаёт `runtime\.env` со случайными `DATABASE_URL` и `JWT_SECRET`.
4. Создаёт кластер `runtime\postgres\pgdata` с UTF-8 и ролью `toir_setup`.
5. Создаёт роль приложения `toir_app`, базы `toir_csharp` и
   `toir_test_csharp`.
6. Устанавливает веб-зависимости через `npm ci`, если их нет.
7. Применяет схему (`--migrate`) и демо-данные (`--seed`).
8. Записывает `runtime\config.json` с найденными путями и портами.

Повторный запуск сохраняет существующие данные, пароли и секреты. Пароль
суперпользователя кластера хранится в `runtime\pg-super.password`.

После установки:

```powershell
.\start.cmd
```

Проверка:

```powershell
.\status.cmd
```

Ожидаемый результат: API и web отвечают `200`, PostgreSQL — `True`.

Остановка:

```powershell
.\stop.cmd
```

Скрипт останавливает только процессы этой папки, проверяя PID, время запуска
и командную строку. Чужие процессы по номеру порта не завершаются.

## 4. Запуск и параметры

| Команда | Действие |
|---|---|
| `.\start.cmd` | PostgreSQL, миграции, сиды, C# API, web |
| `.\start.cmd -Desktop` | то же плюс Avalonia-десктоп |
| `.\start.cmd -ApiHost 0.0.0.0` | API слушает локальную сеть |
| `.\start.cmd -WebHost 0.0.0.0` | сайт доступен в локальной сети |
| `.\status.cmd` | состояние процессов и HTTP-проверки |
| `.\stop.cmd` | корректная остановка |
| `.\backup.cmd` | резервная копия рабочей базы |
| `.\build.cmd` | сборка desktop, web и APK в `dist\` |
| `.\test.cmd` | все автоматические тесты |

`start.cmd` при отсутствии `runtime\config.json` запускает установку
автоматически. Если проект уже запущен, повторный старт завершается ошибкой:
используйте `status.cmd` или `stop.cmd`.

Логи запущенных процессов:

- `runtime\api.out.log`, `runtime\api.err.log`;
- `runtime\web.out.log`, `runtime\web.err.log`;
- `runtime\postgres.log`.

`status.cmd` дополнительно проверяет `http://127.0.0.1:5188/health` и
`http://127.0.0.1:5173/`.

## 5. Конфигурация

### 5.1. `runtime\config.json`

Файл создаётся установкой и содержит абсолютные или относительные пути:

```json
{
  "pgBin": "runtime\\postgres\\pgsql\\bin",
  "node": "C:\\Program Files\\nodejs\\node.exe",
  "dotnet": "C:\\Program Files\\dotnet\\dotnet.exe",
  "databasePort": 55432,
  "apiPort": 5188,
  "webPort": 5173
}
```

Пути перепроверяются при каждом запуске: если инструмент найден в `PATH`,
используется он. Порты можно изменить вручную, но тогда нужно обновить
`CORS_ORIGINS` и адреса клиентов.

### 5.2. `runtime\.env`

```dotenv
DATABASE_URL=postgresql://toir_app:<пароль>@127.0.0.1:55432/toir_csharp
JWT_SECRET=<случайная строка не короче 32 символов>
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
RATE_LIMIT=100
LOGIN_RATE_LIMIT=10
```

| Переменная | Назначение |
|---|---|
| `DATABASE_URL` | строка подключения Npgsql или PostgreSQL URI |
| `JWT_SECRET` | ключ подписи access/refresh-токенов, минимум 32 символа |
| `CORS_ORIGINS` | разрешённые origin сайта через запятую |
| `RATE_LIMIT` | запросов в минуту на пользователя или IP |
| `LOGIN_RATE_LIMIT` | попыток входа/refresh в минуту на IP |

`runtime\.env` и `runtime\pg-super.password` не входят в Git. Не переиспользуйте
демонстрационные секреты на внешнем стенде.

### 5.3. Параметры ASP.NET Core

| Переменная | Значение по умолчанию | Назначение |
|---|---|---|
| `ASPNETCORE_URLS` | `http://127.0.0.1:5188` | адреса API при ручном запуске |
| `ASPNETCORE_ENVIRONMENT` | `Production` | окружение |
| `ConnectionStrings__Default` | из `DATABASE_URL` | альтернативная строка подключения |

API также принимает стандартные настройки логирования .NET. Не включайте
подробные логи с токенами и телами запросов на внешнем стенде.

## 6. База данных

### 6.1. Кластер и базы

| Объект | Назначение |
|---|---|
| `runtime\postgres\pgdata` | данные портативного кластера |
| `toir_setup` | суперпользователь кластера |
| `toir_app` | роль приложения |
| `toir_csharp` | рабочая база |
| `toir_test_csharp` | тестовая база |

Подключение к рабочей базе:

```powershell
$env:PGPASSWORD = (Get-Content runtime\pg-super.password -Raw).Trim()
runtime\postgres\pgsql\bin\psql.exe `
  -h 127.0.0.1 -p 55432 -U toir_setup -d toir_csharp
```

### 6.2. Схема и данные

- `backend\sql\schema.sql` — таблицы, ключи, CHECK, индексы.
- `backend\sql\triggers.sql` — защита статусов, склада, дат и аудита.
- `backend\sql\functions.sql` — простой и следующая дата ТО.
- `backend\sql\procedures.sql` — сводный отчёт по цеху.
- `backend\sql\seed.sql` — данные Приложения 6.

Применение:

```powershell
dotnet run --project backend\src\Toir.Api -- --migrate
dotnet run --project backend\src\Toir.Api -- --seed
```

`start.cmd` делает это автоматически при каждом запуске. Сиды идемпотентны:
повторный запуск не создаёт дубликаты.

### 6.3. Резервное копирование

```powershell
.\backup.cmd
.\backup.cmd -OutputDirectory D:\backups
```

Создаётся custom-format дамп `toir_csharp-ГГГГММДД-ЧЧММСС-ммм.dump` со всеми
данными, включая фото и документы, хранящиеся в PostgreSQL.

Восстановление в новую базу:

```powershell
.\stop.cmd
$env:PGPASSWORD = (Get-Content runtime\pg-super.password -Raw).Trim()
$bin = 'runtime\postgres\pgsql\bin'
& "$bin\createdb.exe" -h 127.0.0.1 -p 55432 -U toir_setup toir_restore
& "$bin\pg_restore.exe" -h 127.0.0.1 -p 55432 -U toir_setup `
  -d toir_restore --no-owner --clean --if-exists backups\toir_csharp-....dump
```

Проверьте восстановленную базу до переключения приложения. Не удаляйте
рабочую базу и не копируйте `pgdata` во время работы PostgreSQL как замену
резервной копии. Для переноса на другой компьютер используйте дамп.

### 6.4. Очистка и переустановка

Полная переустановка удаляет данные. Сначала сделайте резервную копию, затем:

```powershell
.\stop.cmd
Remove-Item runtime\postgres\pgdata -Recurse -Force
Remove-Item runtime\config.json -Force
.\setup.cmd
```

Файл `runtime\.env` можно сохранить, чтобы не менять пароль приложения и
`JWT_SECRET`. Если пароль роли потерян, удалите `runtime\.env`; установка
создаст новый.

## 7. Сборка артефактов

```powershell
.\build.cmd
.\build.cmd -SkipAndroid
.\build.cmd -SkipDesktop -SkipWeb
```

Результаты:

| Артефакт | Путь |
|---|---|
| Десктоп | `dist\desktop\win-x64\Toir.Prof.Desktop.exe` |
| Ярлык десктопа | `dist\desktop\win-x64\Запустить десктоп (C# API).cmd` |
| APK | `dist\android\TOiR-Prof-debug.apk` |
| Web | `web\dist\` |

### 7.1. Локальные данные десктопа

| Путь | Содержимое |
|---|---|
| `%APPDATA%\ToirProf\settings.json` | адрес API, последний email, шаблоны отчётов |
| `%LOCALAPPDATA%\ToirProf\session.bin` | refresh-токен для «Запомнить меня», шифрование DPAPI (CurrentUser) |
| `%LOCALAPPDATA%\ToirProf\drafts\` | черновики форм, сохраняемые при закрытии диалога |

Пароль в файлах не хранится. Переменная `TOIR_API_URL` при запуске перекрывает
адрес из `settings.json`. Удаление `session.bin` завершает сохранённую сессию,
но не затрагивает базу и очередь операций.

Десктоп публикуется как self-contained single-file под `win-x64`. Для другой
платформы:

```powershell
dotnet publish desktop\src\Toir.Prof.Desktop\Toir.Prof.Desktop.csproj `
  -c Release -r linux-x64 --self-contained true `
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true `
  -o dist\desktop\linux-x64
```

APK подписан debug-ключом и предназначен для тестирования, не для публикации
в магазине приложений.

## 8. Тестирование

Полный прогон:

```powershell
.\test.cmd
```

Скрипт поднимает PostgreSQL, создаёт/очищает `toir_test_csharp`, выставляет
`TEST_DATABASE_URL` и запускает:

| Набор | Тестов |
|---|---:|
| C# API (xUnit, PostgreSQL) | 54 |
| Avalonia desktop (xUnit, headless) | 48 |
| Web (Vitest) | 76 |
| Android unit (JUnit) | 1 |

Отдельные наборы:

```powershell
dotnet test backend\ToirProf.slnx -c Release
dotnet test desktop\Toir.Prof.Desktop.sln -c Release
cd web; npm.cmd test
cd android; .\gradlew.bat :app:testDebugUnitTest
```

Правила:

- `TEST_DATABASE_URL` должен указывать на базу, имя которой начинается с
  `toir_test`. Тесты очищают данные.
- Для Android instrumentation-тестов нужно устройство или эмулятор:
  `.\gradlew.bat :app:connectedDebugAndroidTest`.
- Живой интеграционный тест Android принимает `apiUrl`, `apiEmail`,
  `apiPassword`; без них он пропускается.
- Docker-вариант: `docker compose -f backend\docker-compose.test.yml up --build
  --abort-on-container-exit --exit-code-from tests`.

Результаты backend сохраняются в `backend\docs\test-results.json`. Исторические
отчёты могут содержать старые числа; актуальны вывод `test.cmd` и дата прогона.

## 9. Развёртывание в локальной сети

### 9.1. API и сайт

```powershell
.\stop.cmd
.\start.cmd -ApiHost 0.0.0.0 -WebHost 0.0.0.0
```

Разрешите входящие подключения к портам `5188` и `5173` в частной сети Windows.
Не открывайте PostgreSQL `55432` наружу.

### 9.2. Android

1. Соберите APK: `.\build.cmd` или `cd android; .\gradlew.bat assembleDebug`.
2. Установите APK на телефон.
3. На экране входа укажите `http://<LAN-IP-компьютера>:5188/api/v1`.
4. Для эмулятора используйте `http://10.0.2.2:5188/api/v1`.

Если телефон не подключается, проверьте:

```powershell
ipconfig
Test-NetConnection <LAN-IP> -Port 5188
```

Также проверьте профиль сети Windows (частная), firewall и что API запущен
именно с `-ApiHost 0.0.0.0`.

### 9.3. CORS

Если сайт открывается не с `localhost:5173`, добавьте его origin в
`runtime\.env`:

```dotenv
CORS_ORIGINS=http://localhost:5173,http://192.168.1.10:5173
```

Перезапустите стенд. Origin должен включать схему и порт, без пути и
завершающего `/`.

## 10. Внешнее развёртывание

Учебный стенд не предназначен для прямого размещения в интернете. Для
внешнего доступа необходимы HTTPS, собственные секреты, резервное
копирование и проверка безопасности.

### 10.1. Общая схема

```text
Интернет
   │ HTTPS 443
   ▼
Reverse proxy (Caddy / Nginx / IIS ARR)
   ├─ /            → web (статические файлы)
   └─ /api, /docs  → C# API :5188
```

Рекомендуется публиковать API и сайт на одном домене, чтобы не расширять
CORS. PostgreSQL остаётся во внутренней сети.

### 10.2. HTTPS, HSTS и доверие к прокси

В локальном стенде API работает по HTTP. Для внешнего развёртывания включите в
окружении API или `runtime\.env`:

```dotenv
REQUIRE_HTTPS=true
```

Тогда ASP.NET Core:

- обрабатывает `X-Forwarded-For`, `X-Forwarded-Proto` и `X-Forwarded-Host`
  (`ForwardLimit=1`); API доверяет прокси, поэтому не публикуйте Kestrel напрямую;
- добавляет HSTS `max-age=31536000; includeSubDomains`;
- перенаправляет HTTP-запросы на HTTPS кодом 307, порт 443.

Схема: клиент → HTTPS :443 → reverse proxy → HTTP :5188. Прокси обязан
передавать `Host`, `X-Forwarded-For` и `X-Forwarded-Proto: https`. Если Kestrel
слушает HTTPS сам, настройте сертификат через
`ASPNETCORE_Kestrel__Certificates__Default__Path` и
`ASPNETCORE_Kestrel__Certificates__Default__Password`.

Для SSE в location `/api/` отключите буферизацию (`proxy_buffering off`) и
увеличьте `proxy_read_timeout`, иначе события будут приходить пачками.

### 10.3. Секреты

1. Сгенерируйте новый `JWT_SECRET` не короче 32 символов.
2. Замените пароль `toir_app` и `toir_setup`.
3. Смените все демонстрационные пароли или отключите демо-пользователей.
4. Ограничьте `CORS_ORIGINS` реальным доменом.
5. Не включайте `runtime\.env` и дампы в образы и репозиторий.

### 10.4. Пример Nginx

```nginx
server {
    listen 443 ssl http2;
    server_name toir.example.ru;

    ssl_certificate     /etc/ssl/toir/fullchain.pem;
    ssl_certificate_key /etc/ssl/toir/privkey.pem;

    root /var/www/toir/web;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:5188;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }

    location /docs {
        proxy_pass http://127.0.0.1:5188;
    }

    location /openapi.json {
        proxy_pass http://127.0.0.1:5188;
    }
}
```

При обратном прокси настройте передачу `X-Forwarded-*`. При
`REQUIRE_HTTPS=true` API обрабатывает их сам; при выключенном флаге IP в аудите
и rate limit будет адресом прокси.

### 10.5. Linux-служба API

```ini
[Unit]
Description=TOiR-Prof C# API
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/toir/backend
EnvironmentFile=/opt/toir/runtime/.env
ExecStart=/usr/bin/dotnet /opt/toir/backend/publish/Toir.Api.dll --urls http://127.0.0.1:5188
Restart=on-failure
User=toir

[Install]
WantedBy=multi-user.target
```

Перед запуском опубликуйте backend:

```bash
dotnet publish backend/src/Toir.Api/Toir.Api.csproj -c Release -o backend/publish
```

Скопируйте `backend/sql` и `backend/assets` в каталог публикации: API читает
SQL-файлы и шрифт из относительных путей.

### 10.6. Docker-вариант

```powershell
cd backend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

Порты по умолчанию: API `8000`, PostgreSQL на хосте `5433`. Другой порт:

```powershell
.\scripts\setup.ps1 -ApiPort 8080
```

Остановка без удаления данных:

```powershell
docker compose down
```

`docker compose down -v` удаляет том с базой. Не используйте его без резервной
копии.

## 11. Обновление версии

1. Сделайте резервную копию и убедитесь, что она читается.
2. Остановите стенд: `.\stop.cmd`.
3. Получите новую версию: `git pull` или распакуйте архив.
4. Выполните `.\setup.cmd` — он обновит зависимости, схему и сиды.
5. Прогоните `.\test.cmd`.
6. Запустите `.\start.cmd`.
7. Проверьте вход, список заявок и формирование PDF.

Схема применяется идемпотентно. Если обновление меняет структуру таблиц,
сначала проверьте миграцию на копии рабочей базы. Для отката используйте
предыдущую версию кода и резервную копию; автоматического rollback нет.

Перенос данных Python-стенда не выполняется автоматически. Старая реализация
и дампы находятся в `docs\archive\python-backend`; перенос требует отдельного
сопоставления схем.

## 12. Мониторинг и сопровождение

Минимальный набор:

- `status.cmd` — процессы и HTTP-проверки;
- `/health` — состояние API и подключения к БД;
- `runtime\postgres.log` — ошибки PostgreSQL;
- `runtime\api.err.log`, `runtime\web.err.log` — ошибки процессов;
- журнал аудита в интерфейсе администратора;
- свободное место на диске под `runtime\postgres\pgdata` и `backups\`.

Рекомендуемый график резервного копирования — ежедневно для рабочей базы и
перед каждым обновлением. Проверяйте восстановление не реже раза в месяц.

## 13. Диагностика

### Порт занят

```powershell
Get-NetTCPConnection -LocalPort 5188 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
Get-Process -Id <PID>
```

Остановите процесс, который занимает порт, или измените порт в
`runtime\config.json` и `CORS_ORIGINS`.

### PostgreSQL не запускается

- Проверьте `runtime\postgres\postgres.log`.
- Убедитесь, что версия данных совпадает с бинарниками:
  `runtime\postgres\pgdata\PG_VERSION`.
- Удалите устаревший `postmaster.pid`, только если процесс PostgreSQL точно не
  работает.
- При повреждённом архиве удалите
  `runtime\postgresql-17.6-1-windows-x64-binaries.zip` и повторите `setup.cmd`.
- Не копируйте `pgdata` с другой версии PostgreSQL.

### API отвечает ошибкой 500

1. Смотрите `runtime\api.err.log`.
2. Проверьте `DATABASE_URL` и доступность PostgreSQL.
3. Убедитесь, что схема применена: `--migrate`.
4. Проверьте, что `backend\sql` и `backend\assets` лежат рядом с публикацией.

### Web не собирается

```powershell
node --version
cd web
npm.cmd ci
npm.cmd run build
```

Нужен Node.js 20+. Очистка кеша: удалить `web\node_modules` и повторить
`npm.cmd ci`.

### Android не собирается

- Проверьте JDK 25: `java -version`.
- Проверьте `ANDROID_HOME` и наличие platform 37.
- Запустите `.\gradlew.bat --version`.
- При ошибке лицензий откройте Android Studio и примите лицензии SDK.

### Десктоп не подключается

- API запущен, `/health` отвечает.
- Адрес заканчивается на `/api/v1`.
- `TOIR_API_URL` не переопределён старым значением.
- Проверьте настройки в `%APPDATA%\ToirProf\settings.json`.

### Тесты падают на базе

- `TEST_DATABASE_URL` указывает на `toir_test_csharp`.
- PostgreSQL запущен на `55432`.
- Нет параллельного прогона, который очищает ту же базу.
- Для backend-тестов задан `JWT_SECRET` из `runtime\.env`.

## 14. Чек-лист приёмки

- [ ] `setup.cmd` завершился без ошибок.
- [ ] `status.cmd` показывает API, web и PostgreSQL.
- [ ] Вход `admin@toir-prof.ru` / `toir2027` работает.
- [ ] Swagger открывается на `/docs`.
- [ ] `test.cmd`: backend 54, desktop 48, web 76, Android unit 1.
- [ ] `build.cmd` создаёт EXE и APK.
- [ ] Десктоп: «Запомнить меня», автоблокировка, календарь ТО, предпросмотр и шаблоны отчётов работают.
- [ ] Создание → назначение → старт → завершение → закрытие заявки проходит.
- [ ] PDF, CSV и XLSX формируются и открываются.
- [ ] Android подключается по LAN-адресу; фоновая синхронизация и локальные уведомления работают.
- [ ] `backup.cmd` создаёт дамп, восстановление в новую базу проверено.
- [ ] Демонстрационные пароли заменены перед внешним доступом.
- [ ] HTTPS и reverse proxy настроены, PostgreSQL не опубликован.

## 15. Ограничения

- Основные скрипты рассчитаны на Windows PowerShell 5.1.
- Docker-вариант backend не включает web/desktop/Android.
- Автоматическая установка создаёт демонстрационные данные и пароли.
- Автоблокировка десктопа в демонстрационной сборке — 15 секунд бездействия.
- Внешняя 1С не подключена.
- Нет встроенного мониторинга, алертов, сбора логов и автоматического отката.
- Android: нет публикации в магазинах и FCM/серверного push.

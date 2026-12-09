# Бесплатное тестовое размещение

Для одного дня испытаний подходят [Render Free Web Service](https://render.com/docs/free) для C# API и [Render Free Postgres](https://render.com/docs/free) для базы. Сайт можно собрать как статический проект на [Cloudflare Pages](https://developers.cloudflare.com/pages/). Бесплатный API Render засыпает после 15 минут простоя; первый запрос при пробуждении может выполняться около минуты. Бесплатная база Render действует 30 дней, затем требует перехода на платный план; резервные копии на этом плане не предоставляются.

## API и база

1. Создайте **отдельную тестовую** PostgreSQL-базу в Render. Не переносите рабочую базу без резервной копии.
2. Создайте Web Service из GitHub-репозитория. Root Directory: `backend`, Runtime: Docker, Instance Type: Free. Dockerfile находится в `backend/Dockerfile`; порт берётся из `PORT` Render.
3. Задайте секреты в Environment: `DATABASE_URL` (внутренний URL новой базы), `JWT_SECRET` (случайные 32+ символов), `REQUIRE_HTTPS=true`, `CORS_ORIGINS=https://<имя-сайта>.pages.dev`. Не публикуйте эти значения в Git.
4. После развёртывания откройте локальный терминал в каталоге `backend`, задайте `DATABASE_URL` внешнего подключения к **тестовой** базе и выполните `dotnet run --project src/Toir.Api -- --migrate`. При необходимости тестовых данных запустите `--seed` только на тестовой базе. Бесплатный Render не даёт shell в контейнере.
5. Проверьте `https://<имя-api>.onrender.com/health`. В Android укажите `https://<имя-api>.onrender.com/api/v1`.

Серверный ИИ адаптер использует `GEMINI_API_KEY` и необязательный `GEMINI_MODEL` (по умолчанию `gemini-flash-latest`). Пока ключ не задан, `/assistant` сообщает, что Gemini API не настроен. Секрет задаётся только в переменных окружения сервера; его нельзя помещать в Android, Vite-переменные или Git.

Демонстрационный 1С-сервер из архива слушает `127.0.0.1:8091` только на том же компьютере, что и API. Облачный API на Render не сможет обратиться к этому адресу вашего ПК. Для удалённого теста 1С потребуется отдельный доступный по HTTPS сервис и `ONEC_URL` в настройках API.

## Сайт

Создайте проект Cloudflare Pages из того же GitHub-репозитория: Root Directory `web`, Build Command `npm run build`, Output Directory `dist`. Установите build variable `VITE_API_URL=https://<имя-api>.onrender.com/api/v1`. Добавьте точный адрес сайта в `CORS_ORIGINS` API и перезапустите сервис. Для клиентских маршрутов Pages создаёт SPA fallback, если в `dist` нет `404.html`.

## Где хранить базу

База на домашнем ПК для облачного API не требуется. Для теста удобнее отдельная облачная PostgreSQL-база. Если оставить базу на ПК, компьютер и PostgreSQL должны быть доступны облачному серверу всё время теста через защищённый канал; открывать PostgreSQL напрямую в интернет не следует. Клиенты обращаются только к API, а не к базе.

## Автотесты

`python scripts/test_clients.py` запускает существующие Android unit tests, тесты сайта, проверку типов и сборку сайта. Нужны JDK 25, Android SDK 37, Gradle dependencies, Node.js и npm либо pnpm. Серверные тесты запускаются отдельно через `scripts/test.ps1` с изолированной тестовой базой.

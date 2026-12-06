# Быстрый запуск

Нужен Node.js 20+ и npm. Все команды выполняются из папки `web`.

```bash
npm install
npm run dev
```

Откройте http://localhost:5173.

## Реальный бэкенд

По умолчанию используется встроенный mock. Чтобы подключить FastAPI-бэкенд:

1. Запустите `toir-prof-backend` на порту 8000:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
2. Создайте `web/.env.local` по образцу `web/.env.example`:
   ```env
   VITE_USE_MOCK=false
   VITE_API_URL=http://localhost:8000/api/v1
   ```
3. Перезапустите `npm run dev` (Vite читает `.env.local` при старте).
   Веб-клиент останется на http://localhost:5173, API — на http://localhost:8000.

## Демо-вход

- Email: `admin@toir-prof.ru`
- Пароль: `toir2027`

Другие демо-учётки перечислены на странице входа. Без `.env.local` данные берутся из встроенного mock-бэкенда; после подключения реального API — из PostgreSQL, логины и пароли те же.

## Проверка сборки

```bash
npm run typecheck
npm test
npm run build
```

`npm run build` дополнительно запускает `tsc --noEmit` и складывает production-версию в `dist/`.

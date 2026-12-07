# Запуск веб-клиента

1. Поднимите C# API — он слушает `http://127.0.0.1:5188` (инструкция в
   `../toir-prof-csharp/README.md`; из корня репозитория: `.\start.cmd -WithCSharp`).
2. В этой папке выполните:

```powershell
npm ci
npm run dev
```

Откройте http://localhost:5173. Запросы `/api/v1` Vite проксирует на
`http://127.0.0.1:5188`; отдельный `.env.local` не нужен.

Python-бэкенд тоже поддерживается: запустите его на порту 8000 и задайте
`VITE_PROXY_TARGET=http://127.0.0.1:8000` в `web/.env.local`.
Полная инструкция — в `README.md` и корневом README.

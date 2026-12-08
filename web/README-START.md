# Запуск веб-клиента

1. Из корня репозитория выполните `setup.cmd` (один раз) и `start.cmd`.
   C# API поднимется на `http://127.0.0.1:5188/api/v1`, веб — на
   `http://localhost:5173`.
2. Если веб запускается отдельно:

```powershell
cd web
npm ci
npm run dev
```

Откройте <http://localhost:5173>. Запросы `/api/v1` Vite проксирует на
`http://127.0.0.1:5188`; отдельный `.env.local` не нужен.

Для другого адреса API задайте `VITE_PROXY_TARGET` или полный
`VITE_API_URL` — подробности в [README.md](README.md) и
[корневом README](../README.md).

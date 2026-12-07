# Материалы разработки

## Веб-клиент

| Документ | Содержание |
|---|---|
| [API-CONTRACT.md](API-CONTRACT.md) | единый REST-контракт, эндпоинты и форматы |
| [CONTEXT.md](CONTEXT.md) | стек, соглашения, UI-кит, роли и mock-API |
| [PLAN.md](PLAN.md) | план экранов и чек-лист реализации |
| [TEAM-PLAN.md](TEAM-PLAN.md) | распределение работ и зоны ответственности |
| [tasks/](tasks/) | спецификации по страницам и сквозным темам |
| [TEST-ACCOUNT.md](TEST-ACCOUNT.md) | демонстрационные учётные записи |

## Backend

Документация backend остаётся рядом с исходниками, чтобы ссылки из
`toir-prof-backend/README.md` и скриптов не ломались:

- [INTEGRATION.md](../../toir-prof-backend/docs/INTEGRATION.md) — подключение
  реального API и отличия от mock;
- [DATABASE.md](../../toir-prof-backend/docs/DATABASE.md) — схема и
  бизнес-правила;
- [LOCAL-WINDOWS.md](../../toir-prof-backend/docs/LOCAL-WINDOWS.md) — запуск без
  Docker;
- [openapi.json](../../toir-prof-backend/docs/openapi.json) — OpenAPI-схема;
- [API-CONTRACT.original.md](../../toir-prof-backend/docs/API-CONTRACT.original.md) —
  исходный контракт версии 1.0.

## Правила

- `docs/development/` — документация, а не runtime и не исходный код.
- Задачи в `tasks/` описывают исторический процесс разработки; пути к исходникам
  ведут в `web/src/`.
- Демонстрационные пароли предназначены только для локального учебного стенда.

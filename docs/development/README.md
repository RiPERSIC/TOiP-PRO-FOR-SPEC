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

Актуальная документация C# API лежит рядом с исходниками в `backend/docs/`:

- [INTEGRATION.md](../../backend/docs/INTEGRATION.md) — подключение
  реального API и отличия от mock;
- [DATABASE.md](../../backend/docs/DATABASE.md) — схема и бизнес-правила;
- [openapi.json](../../backend/docs/openapi.json) — OpenAPI-схема;
- [API-CONTRACT.original.md](../../backend/docs/API-CONTRACT.original.md) —
  исходный контракт версии 1.0;
- [REQUIREMENTS.md](../../backend/docs/REQUIREMENTS.md) — соответствие
  требованиям;
- [VERIFICATION.md](../../backend/docs/VERIFICATION.md) — результаты проверок.

Запуск без Docker, тесты и диагностика описаны в
[корневом README](../../README.md) и [backend/README.md](../../backend/README.md).

Python-бэкенд и Rust-клиент перенесены в
[архив](../archive/) и не поддерживаются.

## Правила

- `docs/development/` — документация, а не runtime и не исходный код.
- Задачи в `tasks/` описывают исторический процесс разработки; пути к исходникам
  ведут в `web/src/`.
- Демонстрационные пароли предназначены только для локального учебного стенда.

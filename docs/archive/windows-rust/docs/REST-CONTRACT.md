# Контракт Windows-клиента

Windows использует фактический camelCase контракт соседнего backend: `../toir-prof-backend/docs/INTEGRATION.md` и `../toir-prof-backend/docs/openapi.json`.

Транспорт `src/api.rs`: `{success,data,message}`, Bearer в заголовке, single-flight refresh, полная пагинация списков (200 строк), бинарный экспорт по capability URL того же origin. Секреты передаются системному curl через stdin; окна транспорта скрыты. Автоматического повторения изменяющих запросов нет. Данные и токены не сохраняются локально.

Главный UI `src/server_ui.rs` вызывает реальные маршруты `/auth/*`, `/equipment`, `/materials`, `/workshops`, `/brigades`, `/users`, `/maintenance-schedule`, `/work-orders`, их действия и фотографии, `/export/report`. Полный перечень реализованных функций и ограничения — в README.

Приёмка Android: GET `/work-orders/{id}` возвращает вложенные `workOrder`, `equipment`, `materials`, `timeline`; фотографии доступны только с access-токеном. После явного подтверждения мастера вызывается POST `/{id}/close`. UI не изменяет статус локально до успешного ответа API.

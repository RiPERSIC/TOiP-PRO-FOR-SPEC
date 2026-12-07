# Задача: тесты веб-клиента (Vitest)

Сначала прочитай: docs/development/CONTEXT.md, web/src/types.ts, web/src/api/client.ts, web/src/api/mock/* (все), web/src/utils/*, web/src/components/ui/DataTable.tsx, web/src/store/auth.tsx, vite.config.ts.

Создай ТОЛЬКО файлы тестов (и, при необходимости, небольшие фикстуры-хелперы в src/test/):
1. src/utils/format.test.ts
2. src/utils/status.test.ts
3. src/api/client.test.ts
4. src/api/mock/business.test.ts
5. src/components/ui/DataTable.test.tsx
6. src/store/auth.test.tsx

Правила:
- Используй vitest (globals включены), при необходимости @testing-library/react (если установлен; если нет — тестируй чистую логику без рендера, не добавляй зависимости сам).
- Перед каждым тестом мок-БД должна сбрасываться, если мок-бэкенд экспортирует resetMockDb() или аналогичное; если нет — тестируй через публичный mockDispatch и логин.
- Дата в мок-мире фиксирована (MOCK_NOW = 2027-03-09T12:00), не используй реальное «сегодня».

Что покрыть (минимум):
## format.test.ts
formatDate, formatDateTime, formatNumber (ru-RU, пробел тысяч, запятая), formatMoney (₽), formatHours, formatDuration, formatRelative — граничные случаи (пусто/некорректная дата → «—»).

## status.test.ts
Для каждого статуса оборудования/заявки/графика и приоритета — метка и цветовая переменная; отсутствие «undefined» в маппингах.

## client.test.ts
- login через mockDispatch сохраняет токен (setTokens/getToken)
- успешный GET /equipment после логина возвращает success:true и данные
- GET /work-orders/:id несуществующей заявки → NOT_FOUND (ApiError по смыслу)
- запрос без токена → UNAUTHORIZED
- валидация POST /work-orders без обязательных полей → VALIDATION_ERROR
- /search?q= находит по номеру заявки и инвентарному номеру

## business.test.ts (главный)
- Создание заявки: номер соответствует /^Z-2027-\d{4}$/ и уникален
- Полный жизненный цикл: created → assign → start → complete (с материалами) → close; статусы и таймлайн растут
- complete со списанием больше остатка → VALIDATION_ERROR и остаток не меняется
- Недопустимый переход (created → close) → VALIDATION_ERROR
- cancel после start → VALIDATION_ERROR (или согласно реализованным правилам)
- create-request из записи графика → заявка со scheduleEntryId и planned-типом
- Удаление оборудования с заявками → CONFLICT; удаление заявки в статусе created → успех
- Деактивация вида ТО с активными записями графика → CONFLICT
- Экспорт: POST /export/report → ссылка; GET файла до истечения — файл, после 15 с — ошибка (используй vi.useFakeTimers или проверку expiresAt)
- Аналитика: /dashboard отдаёт KPI > 0, сумма equipmentStatus = equipmentTotal; /analytics/downtime top отсортирован по часам убыванию

## DataTable.test.tsx
Сортировка по клику на заголовок (числа/строки), пагинация (переключение страниц, смена pageSize 25/50/100), поиск фильтрует строки, пустые данные → EmptyState.

## auth.test.tsx
login(email, password) с корректными данными → user установлен; с неверным паролем → ошибка; logout очищает токен и user.

В конце: запусти npx vitest run и добейся зелёного прогона (кроме тестов, объективно требующих недоступных зависимостей — такие убери). Отчёт: число тестов, список проблем в коде, которые тесты выявили (НЕ исправляй чужой код, только сообщи).

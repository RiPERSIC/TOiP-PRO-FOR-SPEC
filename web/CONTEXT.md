# CONTEXT.md — контракт для разработки веб-клиента «ТОиР-Проф»

Ты работаешь в `web/` — фронтенд веб-клиента системы ТОиР-Проф (управление техобслуживанием и ремонтами АО «ПМЗ», машиностроительный завод, 3 цеха). Читай этот файл ПЕРЕД началом работы.

## Стек и соглашения
- Vite + React 18 + TypeScript (strict, noUnusedLocals/noUnusedParameters).
- react-router-dom v6 · recharts v2. Никаких новых npm-зависимостей без явного разрешения.
- Стиль кода: функциональные компоненты + хуки; именованные экспорты для компонентов; default-экспорт для страниц (`pages/**/index.tsx` или `XPage.tsx`).
- CSS: обычные файлы с префиксами классов (`ui-`, `layout-`, `page-<имя>-`) рядом с компонентом. Токены — только через CSS-переменные из `styles/tokens.css` (никаких захардкоженных цветов).
- Весь UI-текст — на русском. Числа/даты — через `utils/format.ts`.
- Комментарии в коде — по-русски, кратко.

## Данные и API
- `src/types.ts` — доменные типы, читай его. Все ответы API: `ApiResponse<T> = { success, data, message, error_code? }`.
- `src/api/client.ts`: `http.get/post/put/del` бросают `ApiError` (поля `status`, `code`) при ошибке.
- `src/hooks/useApiQuery.ts`: `const { data, loading, error, refresh } = useApiQuery<T>('/path', { query?, refreshMs? })`.
- Mock-бэкенд (если существует `src/api/mock/`): «сегодня» = `2027-03-09T12:00:00` (MOCK_NOW из seed.ts). Демо-пароль всех учёток: `toir2027`.

## UI-кит (components/ui) — использовать, не дублировать
Импорт: `import { Button, DataTable, ... } from '../../components/ui';` (barrel `components/ui/index.ts`).

- `<Button variant="primary|secondary|ghost|danger" size="sm|md|lg" loading icon block disabled onClick>` — primary/secondary/ghost/danger.
- `<Input value onChange placeholder type invalid />`, `<Textarea rows />`, `<Select value onChange options={[{value,label}]} placeholder />`, `<Checkbox checked onChange label />`.
- `<Field label error hint required>` — обёртка поля формы.
- `<Modal open onClose title size="sm|md|lg|xl" footer>` — модальное окно, закрывается по Esc и клику в подложку.
- `<ConfirmDialog open title message confirmText danger loading onConfirm onCancel />`.
- `<Card title subtitle actions footer>` — контейнер-панель; заголовок с actions справа.
- `<KpiCard title value subtitle trend="up|down|flat" trendLabel tone="default|success|warning|danger" icon onClick />`.
- `<Badge color="green|red|amber|blue|gray|orange|violet|info" >`, `<StatusBadge status={EquipmentStatus|WorkOrderStatus|ScheduleStatus} />`, `<PriorityBadge priority={Priority} />` — цвет из статуса.
- `<DataTable<T> columns rows loading emptyText searchable searchPlaceholder onRowClick rowClassName footer initialPageSize pageSizeOptions />` — сортировка по колонкам (Column.sortValue), пагинация 25/50/100, поиск (searchable: true — по Column.searchValue ?? render-тексту; или функция (row, q) => boolean).
  - `Column<T> = { key, header, render(row), sortValue?(row), searchValue?(row), width?, align? }`.
- `<Tabs tabs={[{id,label}]} active onChange />`.
- `<Spinner size />`, `<Skeleton w h className />`, `<EmptyState title description action />`, `<ErrorState message onRetry />`.
- `<Avatar name="Иванов И.И." size />` — инициалы.
- Тосты: `const toast = useToast(); toast.success('Заявка создана'); toast.error('Не удалось…'); toast.info(...)`. `<ToastHost />` уже смонтирован в AppLayout.
- Иконки: `import { IconDashboard, IconChart, ... } from './icons'` — inline SVG, stroke=currentColor, size prop. Список: Dashboard, Chart, Clipboard, Cpu, Calendar, Book, FileText, Users, Search, Bell, Plus, Refresh, Logout, User, X, Check, Alert, ChevronLeft/Right/Down, Filter, Download, Clock, Wrench, Package, Building, MoreHorizontal, Play, Square, Trash, Pencil, Eye.

## Layout (components/layout)
- `<AppLayout>` — сайдбар (сворачивание, состояние в localStorage `toir.sidebarCollapsed`) + `<Topbar>` + `<Outlet/>`.
- Топбар: глобальный поиск (иконка, выпадающие результаты `GET /search?q=`), уведомления (`GET /notifications`), профиль (аватар, ФИО, роль, «Выход»).
- Меню и роли (`src/routes.ts`, константы):
  - `/` Дашборд — все роли
  - `/analytics` Аналитика — admin, manager, engineer
  - `/work-orders` Заявки — все
  - `/equipment` Оборудование — все
  - `/schedule` График ТО — все
  - `/references` Справочники — admin, manager, engineer
  - `/reports` Отчёты — admin, manager, engineer
  - `/users` Пользователи — только admin
- Роли: `admin | manager | engineer | master | brigade_member` (см. ROLE_LABELS в types.ts).
- Auth: `src/store/auth.tsx` — `useAuth()` → `{ user, isAuthenticated, login(email, password), logout(), hasRole([...roles]) }`. Провайдер уже подключается в main.tsx.

## Утилиты (utils)
- `format.ts`: `formatDate(iso)` → «09.03.2027», `formatDateTime` → «09.03.2027 14:30», `formatNumber(n, digits)` → «1 234,5» (ru-RU), `formatMoney(n)` → «18 000 ₽», `formatHours(h)` → «142 ч», `formatDuration(days)` → «3,4 дн.», `formatRelative(iso)` → «2 ч назад».
- `status.ts`: цветовые классы статусов/приоритетов: `equipmentStatusColor, workOrderStatusColor, scheduleStatusColor, priorityColor` → имя CSS-цветовой переменной.
- `export.ts`: `exportToCsv(filename, columns, rows)`; `chartToPng(el)` (Recharts → PNG через SVG-сериализацию + canvas); `printBlock(el, title)` (PDF через печать браузера).

## Mock API — основные эндпоинты (api/mock)
- `POST /auth/login {email, password}` → `{accessToken, refreshToken, user}`; `GET /auth/me`; `POST /auth/refresh`; `POST /auth/logout`.
- `GET /equipment` (?workshopId&status&search&page&pageSize) → `Paginated<Equipment>`; `GET /equipment/:id` → `EquipmentDetail`; `POST/PUT/DELETE /equipment`; `GET /equipment/status-summary` → `EquipmentStatusSlice[]`.
- `GET/POST/PUT/DELETE /maintenance-types` (деактивация блокируется при активных записях графика).
- `GET /maintenance-schedule` (?equipmentId&status&from&to&workshopId&page&pageSize); `GET /maintenance-schedule/upcoming?days=7`; `GET /maintenance-schedule/overdue`; `POST /maintenance-schedule/:id/create-request` → WorkOrder; `POST/PUT/DELETE`.
- `GET /work-orders` (?status&priority&type&equipmentId&brigadeId&workshopId&search&page&pageSize&sort); `GET /work-orders/:id` → `{workOrder, timeline: WorkOrderStatusEvent[], materials: (MaterialWriteOff & {materialName, unit})[], equipment, brigade, createdBy}`; `POST /work-orders`; `PUT /work-orders/:id`; `DELETE /work-orders/:id` (только created); `POST /work-orders/:id/assign {brigadeId}` | `/start` | `/complete {report, materials:[{materialId, quantity}]}` | `/close` | `/cancel`.
- `GET /materials` (?search&lowStock) → Material[] (+ вычисляемое `lowStock` на клиенте: quantity <= minQuantity).
- `GET /brigades` → (Brigade & {workshopName, activeOrders})[].
- `GET /users` (?role&search) — admin; `PUT /users/:id` (isActive).
- `GET /dashboard` → DashboardPayload; `GET /dashboard/violations` → Violation[].
- `GET /analytics/dashboard` (совпадает с /dashboard KPIs); `GET /analytics/requests-by-status?period&from&to&workshopIds`; `GET /analytics/requests-slices?group=type|priority`; `GET /analytics/downtime?...` → `{dynamics: DowntimeDynamicsPoint[], top: DowntimeRow[]}`; `GET /analytics/downtime/:equipmentId` → `DowntimeDetailRow[]`; `GET /analytics/materials?...` → `MaterialUsageRow[]`; `GET /analytics/schedule-completion?...` → `{rows: ScheduleCompletionRow[], byWorkshop: WorkshopScheduleCompletion[], calendar: MaintenanceScheduleEntry[]}`; `GET /analytics/brigades?...` → BrigadeEfficiencyRow[].
- `GET /search?q=` → GlobalSearchResults (по номеру заявки, инвентарному №, наименованию, ФИО).
- `GET /notifications` (?unread=1), `POST /notifications/:id/read`, `POST /notifications/read-all`.
- `POST /export/report {type: 'requests'|'downtime'|'materials'|'schedule', from, to, workshopId, format: 'pdf'|'csv'}` → ExportLink (ссылка живёт 15 с); `GET /export/file/:token` → файл.
- Фильтры аналитики: `workshopIds` передаётся повторением параметра `workshopId=` (несколько), либо строкой через запятую.

## Правила работы агента
1. Сначала прочитай: CONTEXT.md (этот файл), src/types.ts, существующие файлы своей зоны.
2. Пиши только в разрешённых тебе директориях. НЕ трогай: types.ts, api/client.ts, api/token.ts, hooks/useApiQuery.ts, styles/*, main.tsx, package.json, конфиги.
3. Каждый экран: загрузка через useApiQuery, скелетоны при загрузке, ErrorState при ошибке, EmptyState для пустых списков, toast при мутациях, подтверждение при опасных действиях.
4. Проверка: `npx tsc --noEmit` (ждать окончания npm install; ошибки в чужих файлах игнорируй, свои — исправь).
5. Не создавай новых зависимостей. Не меняй дизайн-токены.
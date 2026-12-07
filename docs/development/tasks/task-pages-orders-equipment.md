# Задача: экраны «Заявки» и «Оборудование» (веб-клиент ТОиР-Проф)

Сначала прочитай: docs/development/CONTEXT.md, web/src/types.ts, web/src/components/ui/index.ts, web/src/store/auth.tsx, web/src/routes.ts, web/src/api/mock/index.ts.

Создай ТОЛЬКО:
- src/pages/workorders/WorkOrdersPage.tsx, WorkOrderDetailPage.tsx, workorders.css, components/*
- src/pages/equipment/EquipmentPage.tsx, EquipmentDetailPage.tsx, equipment.css, components/*

Только useApiQuery/http, ничего в чужих файлах не менять.

## «Заявки» (маршрут /work-orders)
Шапка: заголовок «Заявки», счётчик результатов, кнопка «Создать заявку» (роли master/engineer/admin — скрыть для остальных).
Фильтры (Card): поиск (номер/описание), статус (Select все 7), приоритет, тип, цех, бригада; кнопка «Сбросить». Фильтр status читается из URL ?status= (для перехода из аналитики), search — ?search=.
Таблица (DataTable, server-side пагинация через query page/pageSize): № (mono, ссылка), Оборудование (наименование + модель), Цех, Тип (badge с иконкой типа), Приоритет (PriorityBadge), Статус (StatusBadge), Бригада, План. срок (formatDate plannedEnd, просроченные — красным с маркером), Создана (formatDate); сортировка по номеру/дате/приоритету; пагинация 25/50/100; клик по строке → /work-orders/:id.
Модал «Создать заявку» (доступен master/engineer/admin): поля — оборудование (Select с поиском; для master ограничить своим цехом), тип (Плановый/Аварийный/Текущий), приоритет, описание (Textarea, required, min 10), причина, бригада (опционально), плановая дата начала/окончания. Валидация полей (Field error), POST /work-orders; успех → toast + переход на карточку.

## Карточка заявки (маршрут /work-orders/:id)
Данные: GET /work-orders/:id → {workOrder, timeline, materials, equipment, brigade, createdBy}.
Шапка: номер (mono, крупно), StatusBadge, PriorityBadge, тип; справа кнопки действий по статусу:
- created → «Назначить бригаду» (master/admin/engineer): Modal Select бригады (показывать загруженность из GET /brigades) → POST /work-orders/:id/assign
- assigned → «Начать работы» → POST /start; «Отменить» (низкая кнопка danger, ConfirmDialog) → /cancel
- in_progress → «Завершить»: Modal с Textarea «Отчёт о работах» (required) + блок «Материалы» (добавление строк: Select материала с остатком, число, проверка quantity<=остаток; список добавленных с удалением; итоговая стоимость) → POST /complete {report, materials}; после успеха toast «Заявка выполнена»
- completed → «Закрыть заявку» (master/admin): ConfirmDialog → POST /close
- awaiting_parts → «Возобновить» (вернуться в работу) → POST /start
- closed/canceled → действий нет, бейдж «Архив»
Сетка карточки: основная колонка — описание, причина, отчёт о работах, материалы (DataTable: материал, кол-во, цена, сумма); сайдбар — информационные строки: оборудование (ссылка /equipment/:id + модель + цех), бригада (специализация), создатель (ФИО), даты: создана, план. начало/окончание, факт. начало/окончание, простой ч.
Таймлайн статусов: вертикальный список событий (точка-цвет статуса, StatusBadge, дата-время, автор, комментарий). Первое событие — создание.
Кнопка «Назад к списку». 404 → ErrorState с ссылкой назад.

## «Оборудование» (маршрут /equipment)
Верх: 4 компактные карточки-статусы (в работе/в ремонте/в простое/выведено) с количеством; клик — фильтр по статусу (GET /equipment/status-summary).
Фильтры: поиск (инв.№/наименование/модель), цех, статус; сброс.
Таблица: Инв. № (mono), Наименование, Модель, Цех, Статус (StatusBadge), Дата ввода (formatDate), Действия: «Карточка», «История ТО» (→ /equipment/:id?tab=schedule). Пагинация 25/50/100, сортировка. Клик по строке → карточка.

## Карточка оборудования (маршрут /equipment/:id)
Данные: GET /equipment/:id → EquipmentDetail (все поля + workshop, workOrders, schedule, statusHistory, totalDowntimeHours).
Шапка: наименование + модель, инв.№ (mono), StatusBadge, кнопка «Создать заявку» (master/engineer/admin; открывает модал создания с предзаполненным оборудованием — reuse из WorkOrders) и «Назад».
KPI-строка: всего заявок, в работе сейчас, суммарный простой ч.
Tabs (Tabs из UI-кита, стартовая вкладка из ?tab=):
1) «Основная информация»: dl-сетка всех полей (инв.№, заводской №, модель, производитель, даты ввода/гарантия, местоположение, цех, статус) + история статусов (таймлайн компактный)
2) «История заявок»: DataTable (№, тип, статус, приоритет, даты, простой) клик → /work-orders/:id
3) «История ТО»: DataTable (вид ТО, плановая дата, статус, бригада)
Пустые вкладки — EmptyState.

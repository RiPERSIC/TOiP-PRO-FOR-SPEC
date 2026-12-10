# Браузерные проверки веб-интерфейса

Python-тесты на Playwright: открывают сайт в настоящем браузере, входят через
форму и **кликают по интерфейсу** — меню, KPI, таблицы, фильтры, вкладки,
календарь и кнопку отчёта. Результат печатается после каждого действия.

Проверки не меняют данные: только вход, просмотр и переключение фильтров.
По умолчанию работают с опубликованным стендом
`https://toip-pro-for-spec-web.onrender.com`.

## Что проверяется

| Файл | Сценарий |
|---|---|
| `test_01_login.py` | неверный пароль даёт сообщение, верный открывает дашборд |
| `test_02_dashboard.py` | 6 KPI и карточки, клик по KPI ведёт в «Заявки» и «Оборудование» |
| `test_03_navigation.py` | все 8 пунктов бокового меню и заголовки страниц |
| `test_04_equipment.py` | поиск `EQ-002`, очистка, клик по строке, карточка и вкладка истории |
| `test_05_workorders.py` | клик по первой заявке, карточка с номером, материалы и статусы |
| `test_06_schedule.py` | таблица графика, «Следующий месяц» и возврат «Сегодня» |
| `test_07_analytics.py` | оставить только Цех №3, нажать «Применить», проверить `workshopIds=WS-3` во всех запросах блоков |
| `test_08_references.py` | вкладки «Виды ТО», «Материалы», «Бригады» и их таблицы |
| `test_09_reports.py` | кнопка «Сформировать», предпросмотр отчёта и строки таблицы |
| `test_10_roles.py` | мастер видит только своё меню и Цех №3, чужой раздел недоступен |

## Установка

Нужен Python 3.10+ и любой браузер: Microsoft Edge, Google Chrome или
встроенный Chromium Playwright.

Windows (cmd):

```cmd
python -m venv test\web\.venv
test\web\.venv\Scripts\python -m pip install -r test\web\requirements.txt
test\web\.venv\Scripts\python -m playwright install chromium
```

Linux / macOS:

```bash
python3 -m venv test/web/.venv
test/web/.venv/bin/python -m pip install -r test/web/requirements.txt
test/web/.venv/bin/python -m playwright install chromium
```

Если Edge или Chrome уже установлены, скачивать Chromium не обязательно:
тесты сами попробуют Edge, затем Chrome, затем встроенный браузер.

## Запуск

Windows:

```cmd
test\web\.venv\Scripts\python test\web\run.py
```

Linux / macOS:

```bash
test/web/.venv/bin/python test/web/run.py
```

С окном браузера (видно, как тесты кликают):

```cmd
set TOIR_HEADED=1
test\web\.venv\Scripts\python test\web\run.py
```

Можно запускать и через pytest напрямую:

```cmd
test\web\.venv\Scripts\python -m pytest test\web -s -v
```

Итог печатается в конце: сколько проверок прошло, сколько упало. При падении
снимок экрана сохраняется в `test/web/artifacts/`.

## Настройки

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `TOIR_WEB_URL` | `https://toip-pro-for-spec-web.onrender.com` | адрес сайта |
| `TOIR_EMAIL` | `admin@toir-prof.ru` | логин администратора |
| `TOIR_PASSWORD` | `toir2027` | пароль |
| `TOIR_HEADED` | пусто | `1` — показать окно браузера |

Пример для другого стенда:

```cmd
set TOIR_WEB_URL=http://localhost:5173
test\web\.venv\Scripts\python test\web\run.py
```

## Особенности стенда

- API ограничивает 100 запросов в минуту на пользователя. Тесты считают
  запросы и сами делают паузу перед превышением, поэтому полный прогон может
  занять 1–2 минуты.
- Поток `/api/v1/events` в тестах отключён: он не участвует в кликах, а на
  стенде упирается в CORS и создаёт лишние повторные запросы.
- Первый запуск Render после простоя может занять около минуты — тесты ждут
  загрузку до 90 секунд.
- Пароль `toir2027` — демонстрационный. Для другого стенда задайте свои
  `TOIR_EMAIL` и `TOIR_PASSWORD`.

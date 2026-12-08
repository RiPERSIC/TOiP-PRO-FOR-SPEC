# Скриншоты ТОиР-Проф

Каталог содержит изображения интерфейсов, которые используются в
[презентации](../presentation/) и документации. Все снимки сделаны на учебном
стенде с демонстрационными данными (декабрь 2026): 3 цеха, 15 единиц
оборудования, 3 бригады, 14 заявок.

## Состав

| Файл | Размер | Клиент | Что показано | Где используется |
|---|---:|---|---|---|
| [desktop-login.png](desktop-login.png) | 980×690 | Avalonia | Окно входа мастера: адрес API, email, пароль, «Запомнить адрес сервера», версия 1.0.0 | Титульный слайд презентации |
| [desktop-dashboard.png](desktop-dashboard.png) | 1208×833 | Avalonia | Дашборд мастера: KPI по оборудованию и заявкам, простой за месяц, динамика за 30 дней, блок нарушений | Слайд «Desktop» |
| [web-dashboard.png](web-dashboard.png) | 1440×1000 | Web | Дашборд руководителя: активные заявки, оборудование, выполнение графика, распределение по статусам, заявки по цехам | Титульный слайд и слайд «Web» |
| [web-analytics.png](web-analytics.png) | 1440×1000 | Web | Аналитика: фильтры по периоду, цеху, типу и оборудованию; сводка по статусам, долям и среднему времени | Слайд «Web» / резерв |
| [web-work-orders.png](web-work-orders.png) | 1440×1000 | Web | Реестр заявок: 14 записей, фильтры по статусу, приоритету, типу, цеху и бригаде, кнопка создания | Слайд «Демонстрация» / резерв |
| [web-equipment.png](web-equipment.png) | 1440×1000 | Web | Оборудование: 15 единиц, сводка «в работе / в ремонте / в простое / выведено», поиск и фильтры | Резерв презентации |
| [web-reports.png](web-reports.png) | 1440×1000 | Web | Отчёты: параметры (тип, период, цех), предпросмотр бланка А4 и кнопка формирования | Резерв презентации |

Скриншоты веб-клиента сняты без браузерной обвязки: только область страницы
1440×1000 при `device_scale_factor=1`. `desktop-dashboard.png` обрезан по
границам окна: у исходного снимка 1222×847 отрезаны 14 px тёмной рамки сверху
и 14 px слева, поэтому рабочего стола вокруг окна нет.
`desktop-login.png` обрезан по границам окна: `(470, 171)–(1450, 861)` на
исходном снимке 1920×1080, итог — 980×690 без фона рабочего стола.

## Пересъёмка веб-клиента

Нужны запущенный стенд и Playwright с установленным Edge:

```powershell
pip install playwright
python docs\screenshots\capture_web.py
```

Скрипт открывает `http://localhost:5173`, входит как
`admin@toir-prof.ru / toir2027`, проходит по маршрутам `/`, `/analytics`,
`/work-orders`, `/equipment`, `/reports` и сохраняет PNG в этот каталог.
Ключевая настройка — `p.chromium.launch(channel="msedge", headless=True)`:
используется системный Microsoft Edge, а не загруженный Chromium. При другом
адресе стенда:

```powershell
python docs\screenshots\capture_web.py --base-url http://192.168.1.10:5173
```

Эквивалент одной командой без скрипта:

```powershell
python -c "from playwright.sync_api import sync_playwright; p=sync_playwright().start(); b=p.chromium.launch(channel='msedge', headless=True); pg=b.new_context(viewport={'width':1440,'height':1000}).new_page(); pg.goto('http://localhost:5173/login'); pg.fill('#login-email','admin@toir-prof.ru'); pg.fill('#login-password','toir2027'); pg.click('button[type=submit]'); pg.wait_for_selector('aside[aria-label=\"Основная навигация\"]'); pg.goto('http://localhost:5173/'); pg.wait_for_timeout(1200); pg.screenshot(path='docs/screenshots/web-dashboard.png'); b.close(); p.stop()"
```

## Пересъёмка десктопа

Десктоп — нативное окно Avalonia, Playwright его не снимает. Порядок:

1. Запустите `.\start.cmd -Desktop`, войдите мастером.
2. Сделайте снимок окна `PrintWindow`/Win+Shift+S в масштабе 100 %.
3. Обрежьте тёмную рамку окна: у `desktop-dashboard.png` — 14 px сверху и
   слева. Для `desktop-login.png` оставьте только клиентскую область окна
   без рабочего стола; текущий файл получен кадрированием
   `(470, 171)–(1450, 861)`.

Не увеличивайте скриншоты: при вставке в презентацию они масштабируются с
сохранением пропорций, а растянутый текст выглядит хуже, чем мелкий.

## Проверка

- Все веб-файлы — `1440×1000`, RGB, без альфа-канала.
- `desktop-login.png` — `980×690`, RGBA; фон рабочего стола отсутствует.
- `desktop-dashboard.png` — `1208×833`, RGBA; тёмная рамка окна обрезана.
- После пересъёмки пересоберите презентацию:
  `python docs\presentation\build_deck.py`, затем
  `python docs\presentation\export_deck.py`.

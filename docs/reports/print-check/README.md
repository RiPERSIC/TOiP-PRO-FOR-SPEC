# Проверка печати и выгрузок

Артефакты, полученные при проверке веб-клиента 06.12.2026.

## Аналитика

- `analytics-print-final.pdf` — 8 страниц, A4.
- `analytics-page1.png` … `analytics-page8.png` — постраничные изображения.
- `analytics-print-final.html` — печатный HTML, из которого собран PDF.

Проверено: нет пустых страниц и вкладки `about:blank`; разделы начинаются с новой страницы; календарь ТО не разрывается; доньи печатаются полностью в две колонки (анимация отключена, чтобы в PDF не попадал промежуточный кадр). Страницы 3, 5 и 7 — короткие хвосты таблиц после разрывов разделов, а не пустые листы.

## Отчёт «Заявки»

- `report-print-final.pdf` — 4 страницы, A4.
- `report-page1.png` … `report-page4.png` — постраничные изображения.
- `report-print-final.html` — печатный HTML, из которого собран PDF.

Проверено: первая страница содержит шапку, KPI и таблицу статусов; карточки диаграмм переносятся целиком, без пустых рамок; реестр продолжает страницу с диаграммами, заголовок не отрывается от таблицы; подпись и экранная подсказка о предпросмотре в печать не попадают. Все 24 загруженные строки реестра присутствуют, заголовок таблицы повторяется на каждой странице.

## Дополнительно

- `mock-requests-export.xlsx`, `real-api-export.xlsx` — проверенные выгрузки XLSX (mock и реальный API).
- `adaptive-narrow.png` — проверка адаптивной вёрстки на узком экране.

## Воспроизведение PDF

Печать из интерфейса идёт через скрытый iframe (`web/src/utils/export.ts`), без `window.open`. Для получения PDF из сохранённого HTML:

```powershell
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' `
  --headless=new --disable-gpu --no-first-run `
  --user-data-dir=C:\Windows\Temp\opencode\edge-print-profile `
  --no-pdf-header-footer `
  --print-to-pdf=report-print-final.pdf `
  'file:///C:/path/to/report-print-final.html'
```

HTML содержит `<base href="http://localhost:5173/reports">`, поэтому для загрузки шрифтов при печати dev-сервер должен быть запущен.

# Документация ТОиР-Проф

Дополнение: [локальный обмен с 1С](ONEC.md), [примерные данные по отдельной команде](EXAMPLE-DATA.md),
[Python-проверки desktop/API/БД](../qa/README.md).
Результаты локального прогона: [VERIFICATION-ONEC-PYTHON.md](VERIFICATION-ONEC-PYTHON.md).

Единая точка входа в проектную документацию. Основные инструкции по запуску,
проверке и развёртыванию находятся в [корневом README](../README.md).

## Быстрые ссылки

| Документ | Назначение |
|---|---|
| [Корневой README](../README.md) | запуск, сборка, тесты, диагностика |
| [Руководство пользователя](USER-GUIDE.md) | все пять ролей, клиенты и сценарии; [DOCX](USER-GUIDE.docx), [PDF](USER-GUIDE.pdf) |
| [Руководство по развёртыванию](DEPLOYMENT.md) | установка, база, backup, LAN, HTTPS, обновление; [DOCX](DEPLOYMENT.docx), [PDF](DEPLOYMENT.pdf) |
| [UML-диаграммы](diagrams/) | Use Case, Activity, Class в PNG/SVG/PDF и PlantUML |
| [Презентация](presentation/) | 15 слайдов: [PPTX](presentation/TOIR-Prof-presentation.pptx), [PDF](presentation/TOIR-Prof-presentation.pdf) |
| [Скриншоты](screenshots/) | интерфейсы Web и Desktop; команда пересъёмки |
| [README backend](../backend/README.md) | C# API, роли, бизнес-правила |
| [README web](../web/README.md) | экранные формы, режимы, печать и экспорт |
| [README desktop](../desktop/README.md) | Avalonia-десктоп мастера |
| [README android](../android/README.md) | Android-клиент бригады |
| [Архив Python-бэкенда](archive/python-backend/) | прежняя FastAPI-реализация и SQL-дампы |

## Готовые артефакты и сборка

| Артефакт | Формат | Как пересобрать |
|---|---|---|
| [DEPLOYMENT.docx](DEPLOYMENT.docx) / [DEPLOYMENT.pdf](DEPLOYMENT.pdf) | DOCX, PDF, 10 страниц | `python docs\build_docs.py` |
| [USER-GUIDE.docx](USER-GUIDE.docx) / [USER-GUIDE.pdf](USER-GUIDE.pdf) | DOCX, PDF, 9 страниц | `python docs\build_docs.py` |
| [diagrams/*.pdf](diagrams/) | PDF, по одной странице на диаграмму | `python docs\diagrams\export_pdf.py` |
| [TOIR-Prof-presentation.pptx](presentation/TOIR-Prof-presentation.pptx) / [.pdf](presentation/TOIR-Prof-presentation.pdf) | PPTX, PDF, 15 слайдов | `python docs\presentation\build_deck.py`, затем `python docs\presentation\export_deck.py` |
| [web-*.png](screenshots/) | PNG 1440×1000 | `python docs\screenshots\capture_web.py` |

Проверка относительных ссылок во всех `.md` вне `docs/archive`:

```powershell
python scripts\check_md_links.py
```

Скрипт не проверяет внешние URL и якоря; битые относительные пути печатает с
файлом и строкой. Для PDF нужны Microsoft Word/PowerPoint (COM), для
диаграмм — Microsoft Edge; подробности — в README соответствующих каталогов.

## Требования

Исходные материалы проекта — Приложения 5 и 6:

- [Приложение 5. Тематический сценарий](requirements/Приложение_5_Тематический_сценарий.docx) —
  исходный документ `.docx`;
- [Приложение 5. Текстовая версия](requirements/Приложение_5_Тематический_сценарий.txt) —
  извлечённый текст для поиска и цитирования;
- [Приложение 6. Описание предметной области](requirements/Приложение_6_Описание_предметной_области.docx) —
  исходный документ `.docx`;
- [Приложение 6. Текстовая версия](requirements/Приложение_6_Описание_предметной_области.txt) —
  извлечённый текст.

Сквозной чек-лист фактической реализации по обоим приложениям —
[IMPLEMENTATION-CHECKLIST.md](requirements/IMPLEMENTATION-CHECKLIST.md).
Соответствие реализации требованиям backend описано в
[REQUIREMENTS.md](../backend/docs/REQUIREMENTS.md).

## Отчёты и результаты проверок

- [Проверка печати и выгрузок](reports/print-check/README.md) — PDF, постраничные
  скриншоты, HTML-исходники и проверенные XLSX.
- [Фактическая проверка backend](../backend/docs/VERIFICATION.md) —
  прогон тестов, ограничения, среда проверки.
- [Результаты тестов backend](../backend/docs/test-results.json) —
  машинно-читаемая сводка прошлого прогона.

Актуальные команды проверки и ожидаемые результаты приведены в
[корневом README](../README.md#тесты). Исторические отчёты могут содержать
старые числа прошедших тестов.

## Разработка

### Веб-клиент

- [API-контракт](development/API-CONTRACT.md) — единый контракт REST API.
- [Контекст разработки](development/CONTEXT.md) — стек, соглашения, UI-кит, роли.
- [План разработки](development/PLAN.md) — экраны и чек-лист.
- [Распределение работ](development/TEAM-PLAN.md) — зоны ответственности команды.
- [Спецификации задач](development/tasks/) — постраничные задания для разработки.
- [Демонстрационные учётные записи](development/TEST-ACCOUNT.md) — учебные логины
  и единый демонстрационный пароль.

### Backend

- [Интеграция с API](../backend/docs/INTEGRATION.md) —
  отличия от mock и правила подключения.
- [База данных и бизнес-правила](../backend/docs/DATABASE.md).
- [OpenAPI-схема](../backend/docs/openapi.json).
- [Исходный API-контракт 1.0](../backend/docs/API-CONTRACT.original.md).
- [Переключение с Python на C#](../backend/docs/SWITCH-FROM-PYTHON.md).

## Архив

В [архив](archive/) перенесены устаревшие или дублирующие материалы. Они
сохранены для истории и не удаляются:

- [web-start.txt](archive/web-start.txt) — старая памятка о передаче backend;
- [files.zip](archive/files.zip) — архив PDF с дашбордом, архитектурой и
  вайрфреймами;
- [TOIR-Prof_Backend.zip](archive/TOIR-Prof_Backend.zip) — старый архивный
  комплект backend, заменённый C# API в `backend/`;
- [python-backend/](archive/python-backend/) — прежний FastAPI-бэкенд, SQL и
  Python-скрипты;
- [windows-rust/](archive/windows-rust/) — прежний клиент мастера на Rust.

## Соглашения

- Документы в `docs/` описывают проект и не являются частью runtime.
- Исходные требования не редактируются; изменения оформляются отдельными
  заметками или отчётами.
- Секреты, `.env`, дампы рабочей БД и каталог `runtime/` в документацию и
  deploy-артефакты не попадают.

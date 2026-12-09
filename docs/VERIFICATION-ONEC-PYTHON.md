# Проверка дополнения: 1С, Python и примерные данные

Проверено 09.12.2026 на Windows, .NET SDK 10.0.401, Python 3.14.7,
PostgreSQL 17.12. Использовались отдельные тестовые БД, настоящий C# API,
локальный HTTP-симулятор 1С и настоящий Avalonia-процесс.

| Набор | Пройдено | Ошибок / пропусков |
|---|---:|---:|
| Python API, PostgreSQL и 1С | 39 | 0 / 0 |
| Python desktop: UI Automation и живой API | 17 | 0 / 0 |
| Существующие C# backend-тесты + проверка Pooling=false | 78 | 0 / 0 |
| Существующие C# desktop-тесты | 114 | 0 / 0 |

Команды прогона из корня:

```powershell
python -m pytest qa --desktop --junitxml=artifacts/qa-python.xml --html=artifacts/qa-python.html --self-contained-html -q
dotnet test backend/ToirProf.slnx -c Release --logger 'trx;LogFileName=backend.trx' --results-directory artifacts/csharp-backend
dotnet test desktop/Toir.Prof.Desktop.sln -c Release --logger 'trx;LogFileName=desktop.trx' --results-directory artifacts/csharp-desktop
python scripts/check_md_links.py
```

Для pytest использовался Python из `qa/.venv`; переданы QA_DATABASE_URL и
TEST_DATABASE_URL, как описано в [qa/README.md](../qa/README.md).
Python-прогон: 56/56 за 201,59 с. Битых относительных ссылок нет.
PowerShell-обёртки прошли синтаксический разбор.

Дополнительно подтверждено:

- повторный запуск набора fleet-v1 не создаёт дубли; конфликт откатывает всю
  вставку и сохраняет существующее оборудование;
- каталог 1С можно импортировать как до, так и после exampledata;
- повтор после удалённого сохранения и неверного подтверждения не дублирует
  списания, остаток и историческая цена сохраняются;
- после запросов в pg_stat_activity нет оставленных соединений API;
- кнопка «История ТО» открывает соответствующую вкладку с выполненными работами.

Локальные HTML/XML/TRX и скриншоты находятся в `artifacts/` и не коммитятся.
GitHub workflow отдельно запускает Python API/БД/1С на Linux и C# desktop unit
на Windows; реальные GUI-клики выполняются локально с разблокированным экраном.

Ограничения: тестировался локальный симулятор, не реальная конфигурация 1С;
нет бухгалтерского проведения. Это перечисленные приёмочные сценарии, не
полное покрытие всех контролов. Web/Android не менялись и в этом прогоне не
проверялись. Полная производительность после отключения pooling не измерялась.
Desktop restore сохраняет прежнее предупреждение NU1903 о транзитивном
Tmds.DBus.Protocol 0.21.2; обновление зависимостей вне этого дополнения.

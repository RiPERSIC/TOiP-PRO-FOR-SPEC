# ТОиР-Проф — десктопный клиент (Avalonia)

Кроссплатформенный клиент системы технического обслуживания и ремонта оборудования.
Написан на C# / .NET 10 с Avalonia 11.3.7 и CommunityToolkit.Mvvm. Работает с C# API
из каталога `../toir-prof-csharp` (контракт `/api/v1`, формат ответов
`{ success, data, message }`).

## Возможности

- Вход по email и паролю, выбор адреса API, сохранение адреса и последнего email.
- Дашборд: KPI, состояние оборудования, динамика заявок, простои, нарушения.
- Заявки: фильтры, постраничный список, карточка, назначение бригады, старт,
  ожидание материалов, завершение с материалами, приёмка, отмена.
- Оборудование: список, карточка, история статусов, заявки, график, документы.
- График ТО, материалы, бригады, пользователи, цеха, отчёты и экспорт,
  уведомления, журнал аудита, настройки.
- Все экраны на русском языке; представления содержат только привязки и
  визуальные состояния, бизнес-логика находится во ViewModel.

## Требования

- .NET SDK 10.0.100 или новее (`global.json` разрешает `latestFeature`).
- Windows 10/11, Linux с X11/Wayland или macOS.
- Запущенный API ТОиР-Проф. По умолчанию клиент использует
  `http://127.0.0.1:8000/api/v1`; адрес можно изменить на экране входа или
  переменной `TOIR_API_URL` (например, `http://127.0.0.1:5188/api/v1`).

## Сборка

```powershell
cd desktop-csharp
dotnet build .\Toir.Prof.Desktop.sln -c Release
```

## Запуск

```powershell
$env:TOIR_API_URL = 'http://127.0.0.1:5188/api/v1'
dotnet run --project .\src\Toir.Prof.Desktop\Toir.Prof.Desktop.csproj -c Release
```

Из корня проекта десктоп можно поднять вместе с C# API:

```powershell
.\start.cmd -WithCSharp -Desktop
```

Демонстрационная учётная запись: `admin@toir-prof.ru` / `toir2027`.

Настройки клиента хранятся в `%APPDATA%\ToirProf\settings.json` (Windows) или
`~/.config/ToirProf/settings.json` (Linux/macOS). Пароль не сохраняется.

## Тесты

```powershell
dotnet test .\Toir.Prof.Desktop.sln -c Release
```

Тестовый проект `tests/Toir.Prof.Desktop.Tests` использует xUnit и
Avalonia.Headless.XUnit: проверяются ApiClient (включая refresh и повтор запроса
с тем же `Idempotency-Key`), SessionService, LoginViewModel, WorkOrdersViewModel,
WorkOrderDetailViewModel, ReportsViewModel и headless-рендеринг всех экранов и
маршрутов навигации. Живой сервер для тестов не нужен.

## Публикация

Одним файлом под Windows:

```powershell
dotnet publish .\src\Toir.Prof.Desktop\Toir.Prof.Desktop.csproj `
  -c Release -r win-x64 --self-contained false `
  -p:PublishSingleFile=true -o .\publish\win-x64
```

Для Linux/macOS замените RID (`linux-x64`, `osx-arm64` и т. д.).
Требуется установленный .NET Runtime 10.

## Структура

```
desktop-csharp/
  src/Toir.Prof.Desktop/
    Models/        модели контракта API и элементы форм
    Services/      ApiClient, SessionService, настройки, диалоги, навигация
    ViewModels/    логика экранов и команд
    Views/         Avalonia XAML и code-behind
    Styles/        цвета, типографика и стили контролов
    Assets/        встроенный шрифт Noto Sans
  tests/Toir.Prof.Desktop.Tests/
    FakeApiClient.cs, TestData.cs, TestApp.cs
    ApiClientTests.cs, SessionServiceTests.cs, LoginViewModelTests.cs
    WorkOrdersViewModelTests.cs, WorkOrderDetailViewModelTests.cs
    ReportsViewModelTests.cs, HeadlessSmokeTests.cs
```

## Запуск API для проверки

```powershell
cd ..\toir-prof-csharp
$env:DATABASE_URL = "Host=127.0.0.1;Port=55432;Database=toir_test_csharp;Username=toir;Password=toir-local"
$env:JWT_SECRET = "local-development-secret-at-least-32-characters"
dotnet run --project .\src\Toir.Api -- --migrate
dotnet run --project .\src\Toir.Api -- --seed
dotnet run --project .\src\Toir.Api
```

При `dotnet run` API поднимется на `http://127.0.0.1:5188` (профиль из
`launchSettings.json`); для другого порта задайте
`ASPNETCORE_URLS=http://127.0.0.1:18000` и передайте этот адрес десктопу через
`TOIR_API_URL`.

## Примечания

- При сборке возможно предупреждение NU1903 о транзитивной зависимости
  `Tmds.DBus.Protocol` (используется Avalonia на Linux). На работу приложения
  оно не влияет.
- DataGrid использует локальный `x:CompileBindings="False"` для привязок строк
  и команд родительской ViewModel; остальные привязки скомпилированы.
- Headless-тесты подменяют встроенный шрифт на системный, поскольку headless
  отрисовка не синтезирует полужирное начертание из одного Regular-файла.

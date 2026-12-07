# ТОиР-Проф — Android

Клиент ремонтной бригады. По умолчанию работает с C# backend `toir-prof-csharp` (ASP.NET Core), но совместим и с Python FastAPI backend: адрес API вводится на экране входа. Цвета, поверхности и геометрия согласованы со стилями web/src/styles/tokens.css: тёплый фон, графитный текст, чертёжный синий, компактные скругления.

## Запуск

1. Запустите API и PostgreSQL по корневому README. Для C# backend: `start.cmd -WithCSharp` (API на `http://127.0.0.1:5188`, отдельная база `toir_csharp`); для Python: `start.cmd` (API на порту 8000). Готовность C# API проверяется через `GET http://127.0.0.1:5188/health` (`data.runtime` = `ASP.NET Core / C#`).
2. Откройте android в Android Studio; нужны JDK 25, SDK 37. applicationId com.example.toipapp, minSdk 24 сохранены.
3. Соберите APK через Android Studio или PowerShell: `./build-prototype.ps1`. Проверки устройства: `./build-prototype.ps1 -DeviceTests`. APK: `app/build/outputs/apk/debug/app-debug.apk`.
4. На экране входа укажите полный адрес API с `/api/v1` — он сохраняется и используется до следующего входа:
   - C# API, эмулятор: `http://10.0.2.2:5188/api/v1` (значение по умолчанию);
   - C# API, телефон: `http://<LAN-IP-компьютера>:5188/api/v1`. `start.cmd -WithCSharp` слушает только loopback (эмулятору он доступен через `10.0.2.2`); для телефона опубликуйте C# API на LAN через `ASPNETCORE_URLS=http://0.0.0.0:5188` и укажите LAN-IP компьютера;
   - Python API: `http://10.0.2.2:8000/api/v1` или `http://<LAN-IP-компьютера>:8000/api/v1` (запуск `start.cmd -ApiHost 0.0.0.0`).

   Оба устройства должны быть в одной сети; для опубликованного сервера используйте его HTTPS-адрес. Адрес должен указывать на корень с `/api/v1`, без завершающего `/`.
5. Войдите с учётной записью сервера. Встроенных логинов, паролей и локальной регистрации нет. Демо-учётные записи C# стенда: `admin@toir-prof.ru` / `toir2027`, мастер `ivanov@toir-prof.ru` / `toir2027`, бригадир `kuznetsov@toir-prof.ru` / `toir2027`.

## Роли и работа

brigade_member просматривает заявки своей бригады. Начало, завершение и прикрепление фото доступны её руководителю (brigades.leaderId); это проверяют и клиент, и сервер. Администратор/мастер назначает руководителя через PUT /api/v1/brigades/{id}/leader.

Заявка проходит Назначена → В работе → Выполнена. Закрытие после проверки выполняет мастер. Начало и завершение отправляют фактические времена и стабильный Idempotency-Key. C# API при офлайн-старте фиксирует собственное время начала, поэтому если фактическое завершение оказалось раньше него, клиент повторяет отправку без `actualEnd` (сервер подставляет текущее время). Фото JPEG/PNG до 5 МБ загружаются в API и сохраняются в PostgreSQL; повторы используют один operationId. Материалы оборудования читаются с сервера. Уведомления получаются из GET /notifications, ссылка открывает заявку с проверкой доступа.

## Хранение и соединение

Источник заявок — REST API, начальные фиктивные заявки не создаются. Последние полученные данные и очередь операций сохраняются атомарно в каталоге приложения отдельно для каждого пользователя и сервера. Фото хранятся в закрытом каталоге приложения; камера получает доступ через FileProvider. Кнопка синхронизации отправляет реальные ожидающие операции. Конфликт отображается отдельно, последующие операции заявки не отправляются до сверки.

Сессия находится в памяти и использует access/refresh tokens сервера. После завершения процесса нужен повторный вход с доступным API; ранее сохранённая очередь не удаляется. Выход очищает токены. Push-провайдер и фоновая доставка событий не настроены; доступен серверный список уведомлений внутри приложения.

## Проверки

Локальные unit-тесты и сборка (из каталога android, JDK 25 и Android SDK 37):

```powershell
.\gradlew.bat testDebugUnitTest
.\gradlew.bat assembleDebug
```

APK: `app/build/outputs/apk/debug/app-debug.apk`. Если SDK не найден, создайте необязательный `android/local.properties` с `sdk.dir=C:/Users/<user>/AppData/Local/Android/Sdk`.

Android-проверки: `app/src/androidTest`, запуск `.\gradlew.bat connectedDebugAndroidTest` при подключённом устройстве/эмуляторе (`adb devices`). Живая интеграционная проверка принимает instrumentation-аргументы apiUrl/apiEmail/apiPassword; без них она пропускается, что отражается в отчёте. Отчёты — `app/build/reports`. Локальные SDK-пути, ключи, кеши, APK и учётные данные не входят в Git.

Клиент проверен на контракт C# API: `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /brigades`, `GET /work-orders` (пагинация `page`/`pageSize`, лимит 200), `GET /work-orders/{id}`, `POST /work-orders/{id}/start|complete`, `GET|POST /work-orders/{id}/photos` (multipart `file`, `kind`, `operationId`), `GET /work-orders/{id}/photos/{photoId}/file`, `GET /equipment/{id}/documents`, `GET /notifications`, `POST /notifications/{id}/read`. Ошибки читаются из конверта `{success,data,message,error_code}`; 401 обновляет access/refresh-токены и повторяет запрос.

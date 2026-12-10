# Real 1C integration: Бухгалтерия предприятия ПРОФ 3.0

The native file `bin/TOIRIntegration.epf` runs BSL inside **1С:Предприятие**. Source is under `src`. The old Python HTTP simulator is retained only for explicitly selected regression tests (`ONEC_LEGACY_DEMO=1`); normal server mode is `outbound-1c`.

A second delivery format, **bin/TOIRHosted.cfe**, installs the same processing object as a native configuration extension. Its source is under `extension-src`. It passes native 1C syntax checks for Thin Client, Server and External Connection; it contains the application code and no copy of the vendor's accounting configuration. An authorized 1C administrator installs it through the normal extensions workflow, assigns access to the processing object and permits outbound HTTPS to the API where a server security profile requires it. Do not disable 1C protection globally. Open **ТОиР — размещённый API** from the processing list/functions for a technical specialist after restarting the client. The shared BSL code and UI are the same in EPF and CFE.

The accounting infobase can be on the workstation. 1C initiates HTTPS calls to **https://toip-pro-for-spec.onrender.com/api/v1**. The application API and PostgreSQL remain hosted; nothing requires publishing the workstation on the Internet.

## Configuration-specific behavior

| Scenario | Implemented behavior in Бухгалтерия ПРОФ |
|---|---|
| Workshops | Export actual `ПодразделенияОрганизаций` records. |
| Materials | Export actual `Номенклатура` records, native reference GUID, code, name and unit. Existing API prices are preserved when no new price is supplied. |
| Employees | Export actual `Сотрудники`; optional department/brigade mappings. These records do not automatically become login accounts. |
| Equipment | Read actual `ОсновныеСредства` references; inventory number, service dates and department require explicit card mappings because they are not simple attributes of the OS directory. |
| Brigades | Explicit integration mappings, since Бухгалтерия has no standard repair-brigade directory equivalent to this app. |
| Material write-off | A real `Документ.ТребованиеНакладная` (visible title **Расход материалов** in the inspected configuration), with the standard `Материалы` table. Draft and accounting posting are separate statuses. |
| Stock | Optional snapshot of the standard `Хозрасчетный` register for the selected organization, warehouse and inventory account. It is rejected while any local consumption is not posted in 1C. |
| Procurement | Typed request saved in the real infobase's shared settings journal for review. It is not labelled a nonexistent BP ERP purchase document. |
| Labor/KPI | Explicit hours per employee for an accepted repair, retained in the real 1C journal. No invented division of repair downtime among staff, no fictitious payroll calculation. |
| Downtime and calendar | Order-state events and calendar snapshots stored in the infobase; planned TO entries from the processing settings can be sent back to the app. |

**Бухгалтерия is not ERP or ЗУП.** Automated posting of ERP purchase orders, production-capacity recalculation and payroll calculation requires those configurations and a configuration-specific adapter. The supplied BP processor registers the corresponding requests for review; `registered` does not mean `posted`. This limitation is shown in both 1C and the web interface.

## First use

1. Deploy the new API and website from the ZIP first. The previous Render release does not yet have bridge v2 endpoints.
2. Open the licensed accounting infobase in **1С:Предприятие**, not the empty original `Infobase` configuration. During development a separate accounting base was created at `Documents\TOIR-Prof-1C\BuhProf`; no original database was overwritten.
3. In 1C choose **Файл → Открыть** and select `onec\bin\TOIRIntegration.epf`. Approve the file-source prompt yourself. Do not disable 1C security settings. A new build may require a new approval.
4. Enter the HTTPS API address and an API engineer/admin account. The processor's password field is masked; passwords/tokens are not saved by its settings command.
5. Click **Проверить подключение**. Success must identify the actual accounting configuration and protocol 2.0.
6. Fill the mapping JSON with actual reference GUIDs; click **СохранитьНастройки**. This saves address/email/mapping in the infobase, excluding the password.
7. Click **Обменять**. Check **Журнал1С**, **ГрафикТО** and the website's **Интеграция с 1С** page. The desktop Settings page shows the exchange queue/history too.

Do not install this processing file into Бухгалтерия Базовая or a different configuration and assume matching metadata. The inspected target was **3.0.203.24**, platform **8.3.27.2170**. Catalog/accounting settings differ by real organization.

## Mapping settings

The default JSON starts empty: the processor does not invent assets, workers, dates or company accounting data. Example shape (replace every placeholder with actual values):

```json
{
  "organizationId": "GUID of Организации reference",
  "warehouseId": "GUID of Склады reference",
  "inventoryAccount": "10.05",
  "expenseAccount": "26",
  "postWriteoffs": false,
  "exportStock": false,
  "brigades": [{
    "externalId": "repair-team-1",
    "code": "1C-BR-1",
    "name": "Ремонтная бригада",
    "workshopExternalId": "GUID of actual ПодразделенияОрганизаций",
    "specialization": "Механики",
    "active": true
  }],
  "employees": [{
    "externalId": "GUID of actual Сотрудники reference",
    "workshopExternalId": "GUID of actual department",
    "brigadeExternalId": "repair-team-1"
  }],
  "equipment": [{
    "externalId": "GUID of actual ОсновныеСредства reference",
    "inventoryNumber": "ACTUAL-INVENTORY-NUMBER",
    "model": "Actual model",
    "workshopExternalId": "GUID of actual department",
    "commissioningDate": "2020-03-15",
    "startDate": "2020-03-15"
  }],
  "planning": [{
    "equipmentId": "API equipment ID after import",
    "maintenanceTypeId": "API maintenance type ID",
    "plannedDate": "2027-01-20",
    "note": "План ТО из 1С"
  }]
}
```

The name and factory number of mapped equipment are read from the actual OS object. Reference GUIDs can be obtained from 1C's object link/reference tools or by a configuration specialist. Do not substitute catalog codes for GUIDs.

First import stock only after selecting the correct organization/warehouse/account and reconciling existing application usage. For later exchange, the processor handles documents first and then optionally publishes stock. The API locks stock while applying a snapshot and rejects stale snapshots or unposted consumption, avoiding a silent double subtraction/reset.

`postWriteoffs=false` intentionally creates reviewable standard drafts. Enable it only after configuring the real accounting policy, accounts/subaccounts, organization, warehouse and balances. Posting errors are visible in 1C and leave the event retryable; an unposted draft never receives `posted`. Final stock/accounting posting with your organization's balances must be accepted in that infobase; an empty development base cannot prove real accounting postings.

## Wire protocol v2

All calls use a normal, short-lived JWT obtained from `/auth/login`. Roles: admin/engineer for bridge import, queue, acknowledgements and calendar. Procurement/labor also allow an appropriately scoped master. No PostgreSQL credentials are stored in any client.

| Operation | Path below `/api/v1` |
|---|---|
| Identify real configuration | `POST /integrations/1c/bridge/heartbeat` `{configuration}` |
| Import NSI/stock, max 500 rows | `POST /integrations/1c/bridge/import` `{kind,items,capturedAt?}` |
| Pull durable events, max 100 | `GET /integrations/1c/bridge/queue` |
| Acknowledge actual result | `POST /integrations/1c/bridge/ack` `{id,status,remoteId,message?}` |
| Browse history | `GET /integrations/1c/bridge/journal?page=1&pageSize=100` |
| Request procurement | `POST /integrations/1c/procurement` `{orderId,materialId,quantity,reason}` |
| Submit explicit labor | `POST /integrations/1c/labor` `{orderId,employeeId,hours,note?}` |
| Read staff imported from 1C | `GET /integrations/1c/employees` |
| Read/write planning | `GET /integrations/1c/planning`, `POST` `{equipmentId,maintenanceTypeId,plannedDate,note?}` |
| UI status/request | `GET /integrations/1c/status`, `POST /integrations/1c/sync` |

Import kinds: `workshops`, `brigades`, `employees`, `equipment`, `materials`, `stock`. Fields are defined in the mapping example and `OneCBridge.cs`; materials use `{externalId,code,name,unit,price?,active?}`, stock uses `{externalId,quantity}` plus a recent UTC `capturedAt`. Import runs in one database transaction per batch. Duplicate codes do not silently take over unrelated existing records.

Outbox types: `writeoff`, `procurement`, `labor`, `downtime`. A write-off is queued when the repair is accepted/closed. Draft receipts are retained for rechecking/posting; only posted/registered terminal acknowledgements leave the pending queue. Accepted receipts cannot be rebound to another document. The actual standard document stores `TOIR:<event-id>` in its comment so a lost HTTP response can be retried without creating another document. Keep one integration infobase per application deployment; multi-company/multi-source partitioning is not implemented.

## Security permission confirmed during verification

The approved EPF completed a real native HTTP exchange with the isolated C# API: three downtime events were registered in the accounting infobase, zero exchange errors. No simulator was involved in this check. The development base had no material catalog records, so this is not proof of accounting posting or stock valuation.

The CFE passed compilation and metadata/object self-tests, but its HTTP calls are blocked by **safe mode** until the administrator configures the extension's permissions. In a server infobase, use a security profile scoped to the required API host/port. In a file infobase, review the extension's own safe-mode setting with the administrator; use the approved EPF route if you cannot authorize that extension. Do not disable protection globally or programmatically bypass restrictions. See [1C security profiles](https://1c-dn.com/1c_enterprise/security_profiles/).

## Build and verification

```powershell
powershell -NoProfile -File onec/build.ps1 -Infobase "C:\path\to\development-base"
onec-check.cmd -Infobase "C:\path\to\accounting-base" -ExternalFile
```

`build.ps1` uses the installed 1C Designer to compile XML/BSL into `.epf`, and checks the native result file. Close Designer for that development base before compiling. `onec-check.cmd` uses the installed x86 COM connector to inspect actual metadata and the real write-off object; if 1C requires file-source approval, open/approve it in the interactive client. It never turns off security checks. `-ExternalFile` selects the user-approved EPF. Without it, the installed CFE is inspected. `-Exchange` additionally checks login/heartbeat with credentials entered privately, through stdin rather than command-line arguments. Use the normal 1C form for a full exchange with your saved mappings.

For the configuration extension: run `python onec/prepare-extension.py`, then `powershell -NoProfile -File onec/build-extension.ps1 -Infobase "C:\path\to\development-base"`. This installs/checks the extension **in that development base** and exports the reviewed `.cfe`; use a disposable Бухгалтерия ПРОФ development base matching the target interface compatibility mode. The developer license limits simultaneous 1C clients, so close unneeded sessions before building or installing.

Official references: [external processing files](https://1c-dn.com/library/tutorials/1c_enterprise_development_tools_user_guide/), [1C native export/import CLI](https://wonderland.v8.1c.ru/blog/razvitie-vygruzki-zagruzki-konfiguratsii-v-iz-xml/), [TLS in 1C](https://1c-dn.com/anticrisis/tips-and-guidelines/how-do-i-secure-a-remote-connection/using-a-secure-channel-to-interact-with-the-webserver/).

## Journal display

Журнал1С displays the actual incoming event snapshots saved in the infobase. Their original `status: pending` is the state at receipt, before acknowledgement. The application website/API exchange journal holds the current receipt status (`registered`, `draft`, `posted`, etc.). The local display index is rebuilt on exchange from acknowledged IDs and actual saved 1C records, including earlier receipts. An empty index displays `[]` rather than `null`.

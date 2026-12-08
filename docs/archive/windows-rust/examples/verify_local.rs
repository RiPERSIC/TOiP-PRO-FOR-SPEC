//! An explicit, isolated end-to-end check. Never uses the user's workspace.
use chrono::{Duration, Local, NaiveDate};
use std::fs;
use toir_prof::domain::{
    Brigade, Equipment, HistoryEntry, Material, Priority, Schedule, State, WorkOrder,
    WorkOrderStatus, WorkOrderType, new_id, now_string,
};
use toir_prof::reports::{ReportKind, build_report, export_pdf, export_xlsx};
use toir_prof::store::LocalRepository;

fn at(day: NaiveDate, hour: u32) -> String {
    day.and_hms_opt(hour, 0, 0)
        .expect("fixed hour is valid")
        .format("%Y-%m-%d %H:%M")
        .to_string()
}

fn ensure(condition: bool, message: &str) -> Result<(), String> {
    if condition {
        Ok(())
    } else {
        Err(message.to_string())
    }
}

fn run() -> Result<(), String> {
    if std::env::args_os().len() != 1 {
        return Err("Проверочный пример запускается без аргументов и сам создаёт отдельный каталог в target/verification".into());
    }
    // Do not consult TOIR_DATA_DIR or default_data_dir: this check must remain isolated.
    let current = std::env::current_dir().map_err(|e| e.to_string())?;
    let run_name = format!("run-{}-{}", Local::now().format("%Y%m%d-%H%M%S"), new_id());
    let run_root = current.join("target").join("verification").join(run_name);
    let data_root = run_root.join("data");
    let reports_root = run_root.join("reports");
    fs::create_dir_all(&reports_root)
        .map_err(|e| format!("Не удалось создать проверочный каталог: {e}"))?;
    let repository = LocalRepository::open(data_root.clone())?;
    let mut state = repository.load()?;
    ensure(
        state.equipment.is_empty()
            && state.work_orders.is_empty()
            && state.schedules.is_empty()
            && state.materials.is_empty()
            && state.brigades.is_empty(),
        "Новое изолированное хранилище должно быть пустым",
    )?;
    ensure(
        LocalRepository::open(data_root.clone()).is_err(),
        "Второй экземпляр не должен открывать занятое хранилище",
    )?;

    state.profile.name = "Проверочный мастер".into();
    state.profile.shop = "Проверочный цех".into();
    let equipment_id = new_id();
    let brigade_id = new_id();
    let material_id = new_id();
    state.save_equipment(Equipment {
        id: equipment_id.clone(),
        inventory_number: "CHECK-001".into(),
        name: "Проверочный станок".into(),
        model: "Модель для проверки".into(),
        location: "Изолированное рабочее пространство".into(),
        shop: state.profile.shop.clone(),
        ..Default::default()
    })?;
    state.save_brigade(Brigade {
        id: brigade_id.clone(),
        name: "Проверочная ремонтная бригада".into(),
        specialization: "Механический ремонт".into(),
        shop: state.profile.shop.clone(),
        available: true,
    })?;
    state.save_material(Material {
        id: material_id.clone(),
        name: "Подшипник 6-205".into(),
        unit: "шт".into(),
        shop: state.profile.shop.clone(),
        quantity: 10.0,
        price_kopecks: 85_000,
    })?;
    repository.save(&state)?;

    let now = now_string();
    let today = Local::now().date_naive();
    let tomorrow = today + Duration::days(1);
    let schedule_day = today + Duration::days(2);
    let yesterday = today - Duration::days(1);
    let emergency_id = new_id();
    state.save_work_order(
        WorkOrder {
            id: emergency_id.clone(),
            equipment_id: equipment_id.clone(),
            kind: WorkOrderType::Emergency,
            priority: Priority::Critical,
            description: "Устранить вибрацию шпинделя".into(),
            cause: "Износ подшипника".into(),
            planned_start: at(tomorrow, 8),
            planned_end: at(tomorrow, 10),
            ..Default::default()
        },
        &now,
    )?;
    state.assign_brigade(&emergency_id, &brigade_id, &now)?;
    state.consume_material(&emergency_id, &material_id, 2.0, &now)?;
    ensure(
        state
            .work_orders
            .iter()
            .find(|o| o.id == emergency_id)
            .is_some_and(|o| {
                o.status == WorkOrderStatus::Assigned
                    && o.brigade_id == brigade_id
                    && o.consumption.len() == 1
            }),
        "Аварийная заявка должна быть назначена с сохранённым расходом",
    )?;
    ensure(
        state
            .materials
            .iter()
            .find(|m| m.id == material_id)
            .is_some_and(|m| m.quantity == 8.0),
        "Списание должно уменьшить остаток с 10 до 8",
    )?;
    ensure(
        state
            .consume_material(&emergency_id, &material_id, 100.0, &now)
            .is_err(),
        "Недостаточный остаток должен блокировать списание",
    )?;

    let schedule_id = new_id();
    state.save_schedule(
        Schedule {
            id: schedule_id.clone(),
            equipment_id: equipment_id.clone(),
            shop: state.profile.shop.clone(),
            maintenance_type: "ТО-1".into(),
            planned_start: at(schedule_day, 9),
            planned_end: at(schedule_day, 11),
            interval_days: 30,
            ..Default::default()
        },
        &now,
    )?;
    let planned_id = state.create_from_schedule(&schedule_id, &now)?;
    ensure(
        state.create_from_schedule(&schedule_id, &now).is_err(),
        "Повторное создание плановой заявки должно блокироваться",
    )?;
    ensure(
        state.work_orders.iter().any(|o| {
            o.id == planned_id && o.schedule_id == schedule_id && o.kind == WorkOrderType::Planned
        }),
        "Плановая заявка должна сохранить связь с графиком",
    )?;

    // Only this explicit verification fixture simulates a record received from a brigade.
    // Production UI never grants a master the brigade's start/finish actions.
    let completed_id = new_id();
    state.work_orders.push(WorkOrder {
        id: completed_id.clone(),
        number: "CHECK-COMPLETED-001".into(),
        equipment_id: equipment_id.clone(),
        shop: state.profile.shop.clone(),
        kind: WorkOrderType::Current,
        priority: Priority::Medium,
        status: WorkOrderStatus::Completed,
        description: "Проверочная выполненная бригадой заявка".into(),
        cause: "Износ уплотнения".into(),
        planned_start: at(yesterday, 8),
        planned_end: at(yesterday, 11),
        actual_start: at(yesterday, 8),
        actual_end: at(yesterday, 10),
        created_at: at(yesterday, 7),
        brigade_id: brigade_id.clone(),
        report: "Бригада заменила уплотнение; проверочный отчёт для приёмки мастером".into(),
        history: vec![HistoryEntry {
            at: at(yesterday, 10),
            message: "Проверочная запись: работы выполнены бригадой".into(),
        }],
        ..Default::default()
    });
    state.close_work_order(&completed_id, &now)?;
    ensure(
        state
            .work_orders
            .iter()
            .find(|o| o.id == completed_id)
            .is_some_and(|o| o.status == WorkOrderStatus::Closed && !o.closed_at.is_empty()),
        "Мастер должен закрыть проверочную выполненную заявку",
    )?;
    ensure(
        state.delete_equipment(&equipment_id).is_err(),
        "Связанное оборудование нельзя удалить",
    )?;

    state.drafts.work_order.description =
        "Незавершённый ввод, который должен сохраниться после перезапуска".into();
    state.drafts.work_order.cause = "Черновик причины".into();
    state.drafts.work_order.equipment_id = equipment_id.clone();
    state.drafts.work_order.planned_start = at(tomorrow, 12);
    state.drafts.work_order.planned_end = at(tomorrow, 13);
    state.drafts.consumption_order = emergency_id.clone();
    state.drafts.consumption_material = material_id.clone();
    state.drafts.consumption_quantity = 1.5;
    state.settings.report_start = (today - Duration::days(7)).format("%Y-%m-%d").to_string();
    state.settings.report_end = (today + Duration::days(7)).format("%Y-%m-%d").to_string();
    repository.save(&state)?;
    ensure(
        data_root.join("state.backup.json").is_file(),
        "Повторная запись должна сохранить предыдущий снимок",
    )?;
    drop(repository);

    let reopened = LocalRepository::open(data_root.clone())?;
    let restored: State = reopened.load()?;
    ensure(
        restored.equipment.len() == 1
            && restored.work_orders.len() == 3
            && restored.schedules.len() == 1
            && restored.materials.len() == 1
            && restored.brigades.len() == 1,
        "После повторного открытия должны восстановиться все записи",
    )?;
    ensure(
        restored.drafts.work_order.description == state.drafts.work_order.description
            && restored.drafts.consumption_quantity == 1.5,
        "После повторного открытия должен восстановиться незавершённый ввод",
    )?;
    ensure(
        restored.materials[0].quantity == 8.0,
        "Остаток должен сохраниться после повторного открытия",
    )?;
    ensure(
        restored
            .work_orders
            .iter()
            .find(|o| o.id == completed_id)
            .is_some_and(|o| o.status == WorkOrderStatus::Closed),
        "Приёмка мастером должна сохраниться после повторного открытия",
    )?;

    let start = &restored.settings.report_start;
    let end = &restored.settings.report_end;
    let mut summary = vec![
        "Проверка локального клиента ТОиР-Проф".to_string(),
        format!("Время запуска: {now}"),
        format!("Изолированный каталог: {}", run_root.display()),
        format!("Оборудование: {}; заявки: {}; график: {}; материалы: {}; бригады: {}", restored.equipment.len(), restored.work_orders.len(), restored.schedules.len(), restored.materials.len(), restored.brigades.len()),
        "Сценарии API хранилища: пустой старт, блокировка второго экземпляра, аварийная заявка, назначение, списание, отказ при недостатке, плановая заявка, защита от дубля, приёмка выполненной заявки, запрет удаления связанного оборудования, повторное открытие и черновики — пройдены".into(),
    ];
    for (kind, filename) in [
        (ReportKind::CompletedOrders, "01-completed-orders"),
        (ReportKind::Downtime, "02-downtime"),
        (ReportKind::MaterialConsumption, "03-material-consumption"),
        (ReportKind::MaintenanceSchedule, "04-maintenance-schedule"),
    ] {
        let report = build_report(&restored, kind, start, end)?;
        ensure(
            !report.rows.is_empty(),
            "Все четыре отчёта должны содержать проверочные данные",
        )?;
        let pdf = reports_root.join(format!("{filename}.pdf"));
        let xlsx = reports_root.join(format!("{filename}.xlsx"));
        export_pdf(&report, &pdf)?;
        export_xlsx(&report, &xlsx)?;
        ensure(
            fs::metadata(&pdf).map_err(|e| e.to_string())?.len() > 0
                && fs::metadata(&xlsx).map_err(|e| e.to_string())?.len() > 0,
            "Экспорт должен создать непустые файлы",
        )?;
        summary.push(format!(
            "{}: {} строк; PDF: {}; XLSX: {}",
            kind.label(),
            report.rows.len(),
            pdf.display(),
            xlsx.display()
        ));
    }
    summary.push("Проверка выполнялась через те же domain/store/report функции, что использует приложение. Это не заменяет проверку графического интерфейса и открытие отчётов в соответствующих программах.".into());
    fs::write(
        run_root.join("verification-summary.txt"),
        summary.join("\n"),
    )
    .map_err(|e| e.to_string())?;
    for line in summary {
        println!("{line}");
    }
    Ok(())
}

fn main() {
    if let Err(error) = run() {
        eprintln!("Проверка не завершена: {error}");
        std::process::exit(1);
    }
}

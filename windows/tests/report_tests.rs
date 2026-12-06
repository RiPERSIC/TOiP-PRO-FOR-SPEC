use toir_prof::domain::{
    Consumption, Equipment, Schedule, ScheduleStatus, State, WorkOrder, WorkOrderStatus,
};
use toir_prof::reports::{ReportKind, build_report, export_pdf, export_xlsx};

fn state() -> State {
    let mut state = State::default();
    state.profile.shop = "Цех 1".into();
    state.equipment.push(Equipment {
        id: "machine".into(),
        inventory_number: "001".into(),
        name: "Станок".into(),
        shop: "Цех 1".into(),
        ..Default::default()
    });
    state
}

fn order(id: &str, shop: &str, status: WorkOrderStatus) -> WorkOrder {
    WorkOrder {
        id: id.into(),
        number: id.into(),
        equipment_id: "machine".into(),
        shop: shop.into(),
        status,
        created_at: "2026-08-01 09:00".into(),
        closed_at: "2026-08-31 23:59".into(),
        ..Default::default()
    }
}

#[test]
fn completed_report_includes_last_day_and_excludes_unaccepted_or_other_shop_orders() {
    // Arrange
    let mut state = state();
    state
        .work_orders
        .push(order("accepted", "Цех 1", WorkOrderStatus::Closed));
    state
        .work_orders
        .push(order("waiting", "Цех 1", WorkOrderStatus::Completed));
    state
        .work_orders
        .push(order("other", "Цех 2", WorkOrderStatus::Closed));
    let mut next_month = order("next", "Цех 1", WorkOrderStatus::Closed);
    next_month.closed_at = "2026-09-01 00:00".into();
    state.work_orders.push(next_month);
    // Act
    let report = build_report(
        &state,
        ReportKind::CompletedOrders,
        "2026-08-01",
        "2026-08-31",
    )
    .unwrap();
    // Assert
    assert_eq!(report.rows.len(), 1);
    assert_eq!(report.rows[0][0], "accepted");
}

#[test]
fn downtime_report_clips_actual_intervals_to_selected_period() {
    // Arrange
    let mut state = state();
    let mut entry = order("repair", "Цех 1", WorkOrderStatus::Closed);
    entry.actual_start = "2026-08-01 10:00".into();
    entry.actual_end = "2026-08-03 16:00".into();
    entry.cause = "Подшипник".into();
    state.work_orders.push(entry);
    // Act
    let full = build_report(&state, ReportKind::Downtime, "2026-08-01", "2026-08-31").unwrap();
    let clipped = build_report(&state, ReportKind::Downtime, "2026-08-02", "2026-08-02").unwrap();
    // Assert
    assert_eq!(full.rows[0][4], "54.00");
    assert_eq!(clipped.rows[0][4], "24.00");
    assert_eq!(clipped.rows[0][2], "2026-08-02 00:00");
    assert_eq!(clipped.rows[0][3], "2026-08-03 00:00");
}

#[test]
fn material_report_uses_consumption_snapshot_and_reaches_control_total_7300() {
    // Arrange
    let mut state = state();
    let mut entry = order("materials", "Цех 1", WorkOrderStatus::Closed);
    entry.consumption = [
        ("Подшипник", 4.0, 85_000),
        ("Ремень", 2.0, 120_000),
        ("Масло", 10.0, 15_000),
    ]
    .into_iter()
    .map(|(name, quantity, price)| Consumption {
        material_id: name.into(),
        material_name: name.into(),
        unit: "шт".into(),
        quantity,
        price_kopecks: price,
        at: "2026-08-31 23:59".into(),
    })
    .collect();
    state.work_orders.push(entry);
    // Act
    let report = build_report(
        &state,
        ReportKind::MaterialConsumption,
        "2026-08-01",
        "2026-08-31",
    )
    .unwrap();
    // Assert
    assert_eq!(report.rows.len(), 3);
    assert!(report.summary.contains("7300.00 руб."));
}

#[test]
fn schedule_report_excludes_cancelled_records_from_completion_denominator() {
    // Arrange
    let mut state = state();
    for (id, status) in [
        ("done", ScheduleStatus::Completed),
        ("planned", ScheduleStatus::Planned),
        ("cancel", ScheduleStatus::Cancelled),
    ] {
        state.schedules.push(Schedule {
            id: id.into(),
            equipment_id: "machine".into(),
            shop: "Цех 1".into(),
            maintenance_type: "ТО-1".into(),
            planned_start: "2026-08-04 08:00".into(),
            planned_end: "2026-08-04 10:00".into(),
            status,
            ..Default::default()
        });
    }
    // Act
    let report = build_report(
        &state,
        ReportKind::MaintenanceSchedule,
        "2026-08-01",
        "2026-08-31",
    )
    .unwrap();
    // Assert
    assert_eq!(report.rows.len(), 3);
    assert!(report.summary.contains("50.0%"));
}

#[test]
fn report_rejects_reversed_or_invalid_period_and_supports_empty_storage() {
    // Arrange
    let state = state();
    // Act / Assert
    assert!(
        build_report(
            &state,
            ReportKind::CompletedOrders,
            "2026-08-31",
            "2026-08-01"
        )
        .is_err()
    );
    assert!(build_report(&state, ReportKind::CompletedOrders, "не дата", "2026-08-31").is_err());
    for kind in ReportKind::ALL {
        let report = build_report(&state, kind, "2026-08-01", "2026-08-31").unwrap();
        assert!(report.rows.is_empty());
        assert!(report.summary.contains("локальное хранилище"));
    }
}

#[test]
fn exports_create_pdf_and_xlsx_with_cyrillic_local_data() {
    // Separate integration test: the domain unit tests do not depend on files or fonts.
    // Arrange
    let mut state = state();
    let mut entry = order("Заявка-1", "Цех 1", WorkOrderStatus::Closed);
    entry.report = "=Проверено мастером: выполнен ремонт станка".into();
    state.work_orders.push(entry);
    let report = build_report(
        &state,
        ReportKind::CompletedOrders,
        "2026-08-01",
        "2026-08-31",
    )
    .unwrap();
    let directory = tempfile::tempdir().unwrap();
    let xlsx = directory.path().join("отчёт.xlsx");
    let pdf = directory.path().join("отчёт.pdf");
    // Act
    export_xlsx(&report, &xlsx).unwrap();
    export_pdf(&report, &pdf).unwrap();
    // Assert
    let xlsx_bytes = std::fs::read(xlsx).unwrap();
    let pdf_bytes = std::fs::read(pdf).unwrap();
    assert!(xlsx_bytes.starts_with(b"PK\x03\x04"));
    assert!(pdf_bytes.starts_with(b"%PDF-"));
    assert!(pdf_bytes.len() > 10_000, "PDF must include a Cyrillic font");
}

//! Local reporting. Server totals and cross-shop data are deliberately unavailable.
use crate::domain::{ScheduleStatus, State, WorkOrderStatus, calculate_downtime_hours};
use chrono::{Duration, NaiveDate, NaiveDateTime};
use printpdf::{Mm, PdfDocument};
use rust_xlsxwriter::{Color, Format, FormatBorder, Workbook};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum ReportKind {
    #[default]
    CompletedOrders,
    Downtime,
    MaterialConsumption,
    MaintenanceSchedule,
}

impl ReportKind {
    pub const ALL: [Self; 4] = [
        Self::CompletedOrders,
        Self::Downtime,
        Self::MaterialConsumption,
        Self::MaintenanceSchedule,
    ];
    pub fn label(self) -> &'static str {
        match self {
            Self::CompletedOrders => "Выполненные заявки",
            Self::Downtime => "Простои оборудования",
            Self::MaterialConsumption => "Расход материалов",
            Self::MaintenanceSchedule => "Выполнение графика ТО",
        }
    }
    pub fn all() -> &'static [Self] {
        &Self::ALL
    }
}

#[derive(Debug, Clone)]
pub struct Report {
    pub title: String,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub summary: String,
}

fn parse_date(value: &str) -> Result<NaiveDate, String> {
    NaiveDate::parse_from_str(value.trim(), "%Y-%m-%d")
        .map_err(|_| "Укажите дату в формате ГГГГ-ММ-ДД".to_string())
}

fn parse_datetime(value: &str) -> Result<NaiveDateTime, String> {
    for format in [
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M",
        "%Y-%m-%dT%H:%M:%S",
    ] {
        if let Ok(parsed) = NaiveDateTime::parse_from_str(value.trim(), format) {
            return Ok(parsed);
        }
    }
    if let Ok(parsed) = chrono::DateTime::parse_from_rfc3339(value.trim()) {
        return Ok(parsed.naive_local());
    }
    if let Ok(parsed) = parse_date(value) {
        return Ok(parsed.and_hms_opt(0, 0, 0).unwrap());
    }
    Err("В записи некорректная дата. Откройте карточку и исправьте её".to_string())
}

fn in_period(value: &str, first: NaiveDateTime, after: NaiveDateTime) -> Result<bool, String> {
    let at = parse_datetime(value)?;
    Ok(at >= first && at < after)
}

fn money(kopecks: i64) -> String {
    format!("{}.{:02}", kopecks / 100, kopecks.unsigned_abs() % 100)
}

/// Inclusive calendar dates. All results are restricted to the local profile's shop.
pub fn build_report(
    state: &State,
    kind: ReportKind,
    start: &str,
    end: &str,
) -> Result<Report, String> {
    let start_date = parse_date(start)?;
    let end_date = parse_date(end)?;
    if end_date < start_date {
        return Err("Конец периода должен быть не раньше начала".into());
    }
    let first = start_date.and_hms_opt(0, 0, 0).unwrap();
    let after = end_date
        .checked_add_signed(Duration::days(1))
        .ok_or_else(|| "Конец периода выходит за допустимый диапазон".to_string())?
        .and_hms_opt(0, 0, 0)
        .unwrap();
    let title = format!("{}: {} — {}", kind.label(), start, end);
    let local_note = format!(
        "Цех: {}. Источник: локальное хранилище. Данные не подтверждены сервером.",
        if state.profile.shop.trim().is_empty() {
            "не указан"
        } else {
            &state.profile.shop
        }
    );
    let equipment_name = |id: &str| {
        state
            .equipment
            .iter()
            .find(|item| item.id == id && item.shop == state.profile.shop)
            .map(|item| format!("{} ({})", item.name, item.inventory_number))
            .unwrap_or_else(|| "Оборудование не найдено".to_string())
    };
    let headers: Vec<&str>;
    let mut rows = Vec::new();
    let summary;
    match kind {
        ReportKind::CompletedOrders => {
            headers = vec![
                "Заявка",
                "Оборудование",
                "Тип",
                "Создана",
                "Закрыта",
                "Результат работ",
            ];
            for order in state
                .work_orders
                .iter()
                .filter(|o| o.shop == state.profile.shop && o.status == WorkOrderStatus::Closed)
            {
                if order.closed_at.is_empty() {
                    return Err(format!(
                        "У закрытой заявки {} не указана дата закрытия",
                        order.number
                    ));
                }
                if in_period(&order.closed_at, first, after)? {
                    rows.push(vec![
                        order.number.clone(),
                        equipment_name(&order.equipment_id),
                        order.kind.label().into(),
                        order.created_at.clone(),
                        order.closed_at.clone(),
                        order.report.clone(),
                    ]);
                }
            }
            rows.sort_by(|a, b| a[4].cmp(&b[4]).then(a[0].cmp(&b[0])));
            summary = format!(
                "{local_note} Закрыто мастером за период: {}. Заявки «Выполнена» ещё ожидают приёмки и в этот отчёт не входят.",
                rows.len()
            );
        }
        ReportKind::Downtime => {
            headers = vec![
                "Заявка",
                "Оборудование",
                "Начало простоя в периоде",
                "Конец простоя в периоде",
                "Часы",
                "Причина",
            ];
            let mut totals: BTreeMap<String, f64> = BTreeMap::new();
            let mut total = 0.0;
            let mut missing = 0;
            for order in state.work_orders.iter().filter(|o| {
                o.shop == state.profile.shop
                    && matches!(
                        o.status,
                        WorkOrderStatus::Completed | WorkOrderStatus::Closed
                    )
            }) {
                if order.actual_start.trim().is_empty() || order.actual_end.trim().is_empty() {
                    missing += 1;
                    continue;
                }
                let begin = parse_datetime(&order.actual_start)?;
                let finish = parse_datetime(&order.actual_end)?;
                if finish < begin {
                    return Err(format!(
                        "У заявки {} окончание работ раньше начала",
                        order.number
                    ));
                }
                let clipped_start = begin.max(first);
                let clipped_end = finish.min(after);
                if clipped_end <= clipped_start {
                    continue;
                }
                let hours = calculate_downtime_hours(
                    &clipped_start.format("%Y-%m-%d %H:%M").to_string(),
                    &clipped_end.format("%Y-%m-%d %H:%M").to_string(),
                )?;
                let name = equipment_name(&order.equipment_id);
                *totals.entry(name.clone()).or_default() += hours;
                total += hours;
                rows.push(vec![
                    order.number.clone(),
                    name,
                    clipped_start.format("%Y-%m-%d %H:%M").to_string(),
                    clipped_end.format("%Y-%m-%d %H:%M").to_string(),
                    format!("{hours:.2}"),
                    if order.cause.trim().is_empty() {
                        "Не указана".into()
                    } else {
                        order.cause.clone()
                    },
                ]);
            }
            rows.sort_by(|a, b| a[2].cmp(&b[2]).then(a[0].cmp(&b[0])));
            let mut ranked: Vec<_> = totals.into_iter().collect();
            ranked.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
            let top = ranked
                .iter()
                .take(5)
                .map(|(name, hours)| format!("{name}: {hours:.2} ч"))
                .collect::<Vec<_>>()
                .join("; ");
            summary = format!(
                "{local_note} Сумма завершённых интервалов работ: {total:.2} ч; непрерывный расчёт, без исключения выходных. Это оценка простоя по фактическим датам работ, а не подтверждённый сервером простой оборудования; пересекающиеся интервалы суммируются. Во всём хранилище без фактического интервала: {missing}; их принадлежность периоду неизвестна. Топ-5: {}.",
                if top.is_empty() {
                    "нет данных"
                } else {
                    &top
                }
            );
        }
        ReportKind::MaterialConsumption => {
            headers = vec![
                "Заявка",
                "Материал",
                "Дата расхода",
                "Количество",
                "Ед.",
                "Цена, руб.",
                "Сумма, руб.",
            ];
            let mut total = 0_i64;
            for order in state
                .work_orders
                .iter()
                .filter(|o| o.shop == state.profile.shop)
            {
                for item in &order.consumption {
                    if !in_period(&item.at, first, after)? {
                        continue;
                    }
                    if !item.quantity.is_finite() || item.quantity < 0.0 || item.price_kopecks < 0 {
                        return Err("В расходе материала недопустимые количество или цена. Исправьте запись".into());
                    }
                    let raw = item.quantity * item.price_kopecks as f64;
                    if !raw.is_finite() || raw >= i64::MAX as f64 {
                        return Err("Стоимость материалов превышает допустимый диапазон".into());
                    }
                    let cost = raw.round() as i64;
                    total = total.checked_add(cost).ok_or_else(|| {
                        "Общая стоимость превышает допустимый диапазон".to_string()
                    })?;
                    rows.push(vec![
                        order.number.clone(),
                        item.material_name.clone(),
                        item.at.clone(),
                        format!("{:.3}", item.quantity),
                        item.unit.clone(),
                        money(item.price_kopecks),
                        money(cost),
                    ]);
                }
            }
            rows.sort_by(|a, b| a[2].cmp(&b[2]).then(a[0].cmp(&b[0])));
            summary = format!(
                "{local_note} Записей расхода: {}. Итого: {} руб. Использована цена на момент списания, округление каждой строки до копейки.",
                rows.len(),
                money(total)
            );
        }
        ReportKind::MaintenanceSchedule => {
            headers = vec![
                "Оборудование",
                "Вид ТО",
                "Плановое начало",
                "Плановое окончание",
                "Статус",
                "Заявка",
            ];
            let mut completed = 0_usize;
            let mut cancelled = 0_usize;
            for item in state
                .schedules
                .iter()
                .filter(|s| s.shop == state.profile.shop)
            {
                if !in_period(&item.planned_start, first, after)? {
                    continue;
                }
                if item.status == ScheduleStatus::Completed {
                    completed += 1;
                }
                if item.status == ScheduleStatus::Cancelled {
                    cancelled += 1;
                }
                let order = state
                    .work_orders
                    .iter()
                    .find(|o| o.id == item.work_order_id && o.shop == state.profile.shop)
                    .map(|o| o.number.clone())
                    .unwrap_or_else(|| "Не создана".into());
                rows.push(vec![
                    equipment_name(&item.equipment_id),
                    item.maintenance_type.clone(),
                    item.planned_start.clone(),
                    item.planned_end.clone(),
                    item.status.label().into(),
                    order,
                ]);
            }
            rows.sort_by(|a, b| a[2].cmp(&b[2]).then(a[0].cmp(&b[0])));
            let denominator = rows.len().saturating_sub(cancelled);
            let rate = if denominator == 0 {
                "нет записей для расчёта".into()
            } else {
                format!("{:.1}%", completed as f64 * 100.0 / denominator as f64)
            };
            summary = format!(
                "{local_note} Запланировано: {}; выполнено: {completed}; отменено: {cancelled}; выполнение: {rate}. Отменённые записи исключены из знаменателя.",
                rows.len()
            );
        }
    }
    Ok(Report {
        title,
        headers: headers.into_iter().map(str::to_string).collect(),
        rows,
        summary,
    })
}

fn check_report(report: &Report) -> Result<(), String> {
    if report.headers.is_empty() || report.headers.len() > 16 {
        return Err("Некорректное количество столбцов отчёта".into());
    }
    if report
        .rows
        .iter()
        .any(|row| row.len() != report.headers.len())
    {
        return Err("Строки отчёта не соответствуют заголовкам".into());
    }
    Ok(())
}

pub fn export_xlsx(report: &Report, path: &Path) -> Result<(), String> {
    check_report(report)?;
    if report.rows.len() > 1_048_570 {
        return Err("Для Excel слишком много строк; уменьшите период".into());
    }
    let mut workbook = Workbook::new();
    let worksheet = workbook.add_worksheet();
    worksheet.set_name("Отчёт").map_err(|e| e.to_string())?;
    let title_format = Format::new().set_bold().set_font_size(14).set_text_wrap();
    let info_format = Format::new().set_text_wrap().set_font_size(10);
    let header_format = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0xE8EDF2))
        .set_text_wrap()
        .set_border(FormatBorder::Thin);
    let body_format = Format::new().set_text_wrap().set_border(FormatBorder::Thin);
    let last_col = (report.headers.len() - 1) as u16;
    worksheet
        .merge_range(0, 0, 0, last_col, &report.title, &title_format)
        .map_err(|e| e.to_string())?;
    worksheet.set_row_height(0, 36).map_err(|e| e.to_string())?;
    worksheet
        .merge_range(1, 0, 1, last_col, &report.summary, &info_format)
        .map_err(|e| e.to_string())?;
    worksheet.set_row_height(1, 75).map_err(|e| e.to_string())?;
    for (column, header) in report.headers.iter().enumerate() {
        worksheet
            .set_column_width(
                column as u16,
                if header.contains("Оборудование")
                    || header.contains("Причина")
                    || header.contains("Результат")
                {
                    32.0
                } else {
                    23.0
                },
            )
            .map_err(|e| e.to_string())?;
        worksheet
            .write_string_with_format(3, column as u16, header, &header_format)
            .map_err(|e| e.to_string())?;
    }
    for (row_number, row) in report.rows.iter().enumerate() {
        for (column, value) in row.iter().enumerate() {
            let numeric = matches!(
                report.headers[column].as_str(),
                "Часы" | "Количество" | "Цена, руб." | "Сумма, руб."
            );
            if numeric {
                if let Ok(number) = value.parse::<f64>() {
                    if number.is_finite() {
                        worksheet
                            .write_number_with_format(
                                row_number as u32 + 4,
                                column as u16,
                                number,
                                &body_format,
                            )
                            .map_err(|e| e.to_string())?;
                        continue;
                    }
                }
            }
            // Explicit string cells prevent descriptions starting with '=' from becoming formulas.
            worksheet
                .write_string_with_format(row_number as u32 + 4, column as u16, value, &body_format)
                .map_err(|e| e.to_string())?;
        }
        let lines = row
            .iter()
            .map(|cell| cell.chars().count().div_ceil(24))
            .max()
            .unwrap_or(1)
            .clamp(1, 15);
        worksheet
            .set_row_height(row_number as u32 + 4, lines as f64 * 15.0)
            .map_err(|e| e.to_string())?;
    }
    if report.rows.is_empty() {
        worksheet
            .write_string(4, 0, "За выбранный период записей нет")
            .map_err(|e| e.to_string())?;
    }
    worksheet
        .autofilter(3, 0, (report.rows.len() as u32 + 3).max(3), last_col)
        .map_err(|e| e.to_string())?;
    worksheet
        .set_freeze_panes(4, 0)
        .map_err(|e| e.to_string())?;
    worksheet.set_landscape();
    worksheet.set_paper_size(9);
    worksheet.set_print_scale(70);
    let bytes = workbook
        .save_to_buffer()
        .map_err(|e| format!("Не удалось сформировать Excel: {e}"))?;
    fs::write(path, bytes)
        .map_err(|e| format!("Не удалось сохранить Excel. Проверьте путь и доступ к файлу: {e}"))
}

fn font_path() -> Result<PathBuf, String> {
    let windows = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("C:/Windows"));
    let candidates = [
        windows.join("Fonts/arial.ttf"),
        windows.join("Fonts/calibri.ttf"),
        PathBuf::from("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ];
    candidates.into_iter().find(|path| path.is_file()).ok_or_else(|| "Не найден системный шрифт Arial/Calibri для кириллицы в PDF. Установите шрифт или сохраните Excel".to_string())
}

fn wrap(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    for paragraph in text.split('\n') {
        let mut line = String::new();
        for word in paragraph.split_whitespace() {
            if !line.is_empty() && line.chars().count() + 1 + word.chars().count() > width {
                lines.push(std::mem::take(&mut line));
            }
            for character in word.chars() {
                if line.chars().count() >= width {
                    lines.push(std::mem::take(&mut line));
                }
                line.push(character);
            }
            line.push(' ');
        }
        if !line.trim().is_empty() {
            lines.push(line.trim_end().into());
        }
        if paragraph.is_empty() {
            lines.push(String::new());
        }
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

pub fn export_pdf(report: &Report, path: &Path) -> Result<(), String> {
    check_report(report)?;
    let (document, page, layer) = PdfDocument::new(&report.title, Mm(297.0), Mm(210.0), "Отчёт");
    let font = document
        .add_external_font(
            File::open(font_path()?).map_err(|e| format!("Не удалось открыть шрифт: {e}"))?,
        )
        .map_err(|e| format!("Не удалось встроить шрифт: {e}"))?;
    let mut current = document.get_page(page).get_layer(layer);
    let width = 273.0_f32 / report.headers.len() as f32;
    // Arial's widest Cyrillic capitals occupy almost one em. Conservatively
    // reserve 2.9 mm per character at 8 pt so even long unbroken words fit.
    let chars = ((width / 2.9).floor() as usize).max(1);
    let line_height = 4.2_f32;
    let mut y = 197.0_f32;
    let mut page_number = 1_usize;
    for line in wrap(&report.title, 64) {
        current.use_text(line, 12.0, Mm(12.0), Mm(y), &font);
        y -= 6.0;
    }
    for line in wrap(&report.summary, 94) {
        if y < 20.0 {
            current.use_text(
                format!("Страница {page_number}"),
                8.0,
                Mm(265.0),
                Mm(8.0),
                &font,
            );
            let (page, layer) = document.add_page(Mm(297.0), Mm(210.0), "Сводка, продолжение");
            current = document.get_page(page).get_layer(layer);
            page_number += 1;
            y = 197.0;
        }
        current.use_text(line, 8.0, Mm(12.0), Mm(y), &font);
        y -= line_height;
    }
    y -= 3.0;
    let header_lines: Vec<_> = report
        .headers
        .iter()
        .map(|text| wrap(text, chars))
        .collect();
    let header_height =
        header_lines.iter().map(Vec::len).max().unwrap_or(1) as f32 * line_height + 3.0;
    if y < header_height + 20.0 {
        current.use_text(
            format!("Страница {page_number}"),
            8.0,
            Mm(265.0),
            Mm(8.0),
            &font,
        );
        let (page, layer) = document.add_page(Mm(297.0), Mm(210.0), "Таблица");
        current = document.get_page(page).get_layer(layer);
        page_number += 1;
        y = 197.0;
    }
    for (column, lines) in header_lines.iter().enumerate() {
        for (line, text) in lines.iter().enumerate() {
            current.use_text(
                text,
                8.0,
                Mm(12.0 + column as f32 * width),
                Mm(y - line as f32 * line_height),
                &font,
            );
        }
    }
    y -= header_height;
    if report.rows.is_empty() {
        current.use_text(
            "За выбранный период записей нет",
            10.0,
            Mm(12.0),
            Mm(y),
            &font,
        );
    }
    for row in &report.rows {
        let cells: Vec<_> = row.iter().map(|cell| wrap(cell, chars)).collect();
        let max_lines = cells.iter().map(Vec::len).max().unwrap_or(1);
        for line_index in 0..max_lines {
            if y < 16.0 {
                current.use_text(
                    format!("Страница {page_number}"),
                    8.0,
                    Mm(265.0),
                    Mm(8.0),
                    &font,
                );
                let (page, layer) = document.add_page(Mm(297.0), Mm(210.0), "Продолжение");
                current = document.get_page(page).get_layer(layer);
                page_number += 1;
                y = 197.0;
                current.use_text(
                    "ТОиР-Проф — продолжение локального отчёта",
                    10.0,
                    Mm(12.0),
                    Mm(y),
                    &font,
                );
                y -= 7.0;
                for (column, lines) in header_lines.iter().enumerate() {
                    for (line, text) in lines.iter().enumerate() {
                        current.use_text(
                            text,
                            8.0,
                            Mm(12.0 + column as f32 * width),
                            Mm(y - line as f32 * line_height),
                            &font,
                        );
                    }
                }
                y -= header_height;
            }
            for (column, cell) in cells.iter().enumerate() {
                if let Some(text) = cell.get(line_index) {
                    current.use_text(text, 8.0, Mm(12.0 + column as f32 * width), Mm(y), &font);
                }
            }
            y -= line_height;
        }
        y -= 2.0;
    }
    current.use_text(
        format!("Страница {page_number}"),
        8.0,
        Mm(265.0),
        Mm(8.0),
        &font,
    );
    let mut bytes = Vec::new();
    {
        let mut writer = BufWriter::new(&mut bytes);
        document
            .save(&mut writer)
            .map_err(|e| format!("Не удалось сформировать PDF: {e}"))?;
        writer
            .flush()
            .map_err(|e| format!("Не удалось сформировать PDF: {e}"))?;
    }
    fs::write(path, bytes)
        .map_err(|e| format!("Не удалось сохранить PDF. Проверьте путь и доступ к файлу: {e}"))
}

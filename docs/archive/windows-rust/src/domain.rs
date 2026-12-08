use chrono::{Local, NaiveDate, NaiveDateTime};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub fn new_id() -> String {
    Uuid::new_v4().to_string()
}
pub fn now_string() -> String {
    Local::now().format("%Y-%m-%d %H:%M").to_string()
}

macro_rules! status_enum {
    ($name:ident { $first:ident => $first_label:literal $(, $variant:ident => $label:literal)* $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
        pub enum $name { #[default] $first, $($variant),* }
        impl $name {
            pub const ALL: &'static [Self] = &[Self::$first, $(Self::$variant),*];
            pub fn all() -> &'static [Self] { Self::ALL }
            pub fn label(self) -> &'static str { match self { Self::$first => $first_label, $(Self::$variant => $label),* } }
        }
    };
}
status_enum!(EquipmentStatus { Operating => "В работе", Repair => "В ремонте", Idle => "В простое", Retired => "Выведено" });
status_enum!(WorkOrderType { Current => "Текущая", Emergency => "Аварийная", Planned => "Плановая" });
status_enum!(Priority { Medium => "Средний", Low => "Низкий", High => "Высокий", Critical => "Критический" });
status_enum!(WorkOrderStatus { Created => "Создана", Assigned => "Назначена", InProgress => "В работе", WaitingMaterials => "Ожидает материалов", Completed => "Выполнена", Closed => "Закрыта", Cancelled => "Отменена" });
status_enum!(ScheduleStatus { Planned => "Запланировано", Assigned => "Назначено", InProgress => "Выполняется", Completed => "Выполнено", Cancelled => "Отменено" });

impl WorkOrderStatus {
    pub fn is_active(self) -> bool {
        matches!(
            self,
            Self::Assigned | Self::InProgress | Self::WaitingMaterials
        )
    }
    pub fn reserves_brigade(self) -> bool {
        self.is_active()
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct HistoryEntry {
    pub at: String,
    pub message: String,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub name: String,
    pub shop: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub idle_seconds: u64,
    pub remember_me: bool,
    pub report_type: String,
    pub report_start: String,
    pub report_end: String,
    pub email: String,
    pub local_password_hash: String,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            idle_seconds: 900,
            remember_me: false,
            report_type: "Заявки".into(),
            report_start: String::new(),
            report_end: String::new(),
            email: String::new(),
            local_password_hash: String::new(),
        }
    }
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Equipment {
    pub id: String,
    pub inventory_number: String,
    pub name: String,
    pub model: String,
    pub serial_number: String,
    pub commissioned_date: String,
    pub started_date: String,
    pub manufacturer: String,
    pub warranty_date: String,
    pub location: String,
    pub shop: String,
    pub status: EquipmentStatus,
    pub history: Vec<HistoryEntry>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Consumption {
    pub material_id: String,
    pub material_name: String,
    pub unit: String,
    pub quantity: f64,
    pub price_kopecks: i64,
    pub at: String,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct WorkOrder {
    pub id: String,
    pub number: String,
    pub equipment_id: String,
    pub shop: String,
    pub description: String,
    pub cause: String,
    pub planned_start: String,
    pub planned_end: String,
    pub actual_start: String,
    pub actual_end: String,
    pub created_at: String,
    pub closed_at: String,
    pub brigade_id: String,
    pub schedule_id: String,
    pub report: String,
    pub kind: WorkOrderType,
    pub priority: Priority,
    pub status: WorkOrderStatus,
    pub history: Vec<HistoryEntry>,
    pub consumption: Vec<Consumption>,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Schedule {
    pub id: String,
    pub equipment_id: String,
    pub shop: String,
    pub maintenance_type: String,
    pub planned_start: String,
    pub planned_end: String,
    pub brigade_id: String,
    pub work_order_id: String,
    pub status: ScheduleStatus,
    pub interval_days: u32,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Material {
    pub id: String,
    pub name: String,
    pub unit: String,
    pub shop: String,
    pub quantity: f64,
    pub price_kopecks: i64,
}
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Brigade {
    pub id: String,
    pub name: String,
    pub specialization: String,
    pub shop: String,
    pub available: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Drafts {
    pub equipment: Equipment,
    pub work_order: WorkOrder,
    pub schedule: Schedule,
    pub material: Material,
    pub brigade: Brigade,
    pub consumption_order: String,
    pub consumption_material: String,
    pub consumption_quantity: f64,
}
impl Default for Drafts {
    fn default() -> Self {
        Self {
            equipment: Equipment::default(),
            work_order: WorkOrder::default(),
            schedule: Schedule::default(),
            material: Material::default(),
            brigade: Brigade::default(),
            consumption_order: String::new(),
            consumption_material: String::new(),
            consumption_quantity: 1.0,
        }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct State {
    pub schema_version: u32,
    pub equipment: Vec<Equipment>,
    pub work_orders: Vec<WorkOrder>,
    pub schedules: Vec<Schedule>,
    pub materials: Vec<Material>,
    pub brigades: Vec<Brigade>,
    pub profile: Profile,
    pub settings: Settings,
    pub drafts: Drafts,
}
impl Default for State {
    fn default() -> Self {
        Self {
            schema_version: 1,
            equipment: vec![],
            work_orders: vec![],
            schedules: vec![],
            materials: vec![],
            brigades: vec![],
            profile: Profile::default(),
            settings: Settings::default(),
            drafts: Drafts::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FieldError {
    pub field: &'static str,
    pub message: String,
}
#[derive(Debug, Clone, Copy)]
pub struct MaterialCost {
    pub quantity: f64,
    pub price_kopecks: i64,
}

pub fn parse_datetime(value: &str) -> Result<NaiveDateTime, String> {
    NaiveDateTime::parse_from_str(value.trim(), "%Y-%m-%d %H:%M")
        .or_else(|_| NaiveDateTime::parse_from_str(value.trim(), "%Y-%m-%dT%H:%M"))
        .or_else(|_| {
            NaiveDate::parse_from_str(value.trim(), "%Y-%m-%d")
                .map(|d| d.and_hms_opt(0, 0, 0).unwrap())
        })
        .map_err(|_| "Укажите корректную дату: ГГГГ-ММ-ДД ЧЧ:ММ".into())
}

pub fn calculate_downtime_hours(start: &str, end: &str) -> Result<f64, String> {
    let start = parse_datetime(start)?;
    let end = parse_datetime(end)?;
    if end < start {
        return Err("Окончание простоя не может предшествовать началу".into());
    }
    Ok((end - start).num_seconds() as f64 / 3600.0)
}

pub fn calculate_total_material_cost(materials: &[MaterialCost]) -> Result<i64, String> {
    let mut total = 0_i64;
    for item in materials {
        if !item.quantity.is_finite() || item.quantity < 0.0 || item.price_kopecks < 0 {
            return Err(
                "Количество и цена материалов должны быть неотрицательными конечными числами"
                    .into(),
            );
        }
        let amount = (item.quantity * item.price_kopecks as f64).round();
        if !amount.is_finite() || amount >= i64::MAX as f64 {
            return Err("Стоимость материалов слишком велика".into());
        }
        total = total
            .checked_add(amount as i64)
            .ok_or("Стоимость материалов слишком велика")?;
    }
    Ok(total)
}

/// Existing overdue work orders keep their original, valid planned dates when edited.
/// Use the stored order, rather than the edited draft, as the validation baseline.
pub fn validation_baseline(order: &WorkOrder) -> &str {
    match (
        parse_datetime(&order.created_at),
        parse_datetime(&order.planned_start),
    ) {
        (Ok(created), Ok(planned)) if planned < created => &order.planned_start,
        _ => &order.created_at,
    }
}

pub fn validate_work_order(order: &WorkOrder, now: &str) -> Vec<FieldError> {
    let mut errors = vec![];
    let mut add = |field, message: &str| {
        errors.push(FieldError {
            field,
            message: message.into(),
        })
    };
    if order.equipment_id.trim().is_empty() {
        add("equipment_id", "Выберите оборудование");
    }
    if order.description.trim().is_empty() {
        add("description", "Введите описание работ");
    }
    if order.description.chars().count() > 500 {
        add("description", "Описание не должно превышать 500 символов");
    }
    if order.kind == WorkOrderType::Emergency && order.cause.trim().is_empty() {
        add("cause", "Укажите причину аварии");
    }
    let start = parse_datetime(&order.planned_start);
    let end = parse_datetime(&order.planned_end);
    if start.is_err() {
        add("planned_start", "Укажите корректную плановую дату начала");
    }
    if end.is_err() {
        add("planned_end", "Укажите корректную плановую дату окончания");
    }
    if let (Ok(start), Ok(current)) = (&start, parse_datetime(now)) {
        if start.date() < current.date() {
            add(
                "planned_start",
                "Плановая дата начала не должна быть в прошлом",
            );
        }
    }
    if let (Ok(start), Ok(end)) = (start, end) {
        if end <= start {
            add(
                "planned_end",
                "Плановая дата окончания должна быть позже начала",
            );
        }
    }
    errors
}

fn stamp(at: &str, message: impl Into<String>) -> HistoryEntry {
    HistoryEntry {
        at: at.into(),
        message: message.into(),
    }
}
fn ensure_id(id: &mut String) {
    if id.is_empty() {
        *id = new_id();
    }
}
fn field_errors(errors: Vec<FieldError>) -> Result<(), String> {
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors
            .into_iter()
            .map(|e| e.message)
            .collect::<Vec<_>>()
            .join("\n"))
    }
}

impl State {
    fn scope(&self, shop: &str) -> Result<(), String> {
        if self.profile.shop.trim().is_empty() {
            return Err("Укажите свой цех в настройках рабочего пространства".into());
        }
        if shop != self.profile.shop {
            return Err("Мастер может изменять только записи своего цеха".into());
        }
        Ok(())
    }
    fn equipment_in_scope(&self, id: &str) -> Result<&Equipment, String> {
        let equipment = self
            .equipment
            .iter()
            .find(|e| e.id == id)
            .ok_or("Оборудование не найдено. Обновите список")?;
        self.scope(&equipment.shop)?;
        Ok(equipment)
    }
    fn order_index(&self, id: &str) -> Result<usize, String> {
        let index = self
            .work_orders
            .iter()
            .position(|o| o.id == id)
            .ok_or("Заявка не найдена. Обновите список")?;
        self.scope(&self.work_orders[index].shop)?;
        Ok(index)
    }
    fn brigade_free(&self, brigade_id: &str, order: &WorkOrder) -> Result<(), String> {
        let brigade = self
            .brigades
            .iter()
            .find(|b| b.id == brigade_id)
            .ok_or("Выберите существующую бригаду")?;
        self.scope(&brigade.shop)?;
        if !brigade.available {
            return Err("Бригада недоступна. Выберите другую бригаду".into());
        }
        let start = parse_datetime(&order.planned_start)?;
        let end = parse_datetime(&order.planned_end)?;
        for other in &self.work_orders {
            if other.id == order.id
                || other.brigade_id != brigade_id
                || !other.status.reserves_brigade()
            {
                continue;
            }
            let other_start = parse_datetime(&other.planned_start)?;
            let other_end = parse_datetime(&other.planned_end)?;
            if start < other_end && end > other_start {
                return Err(format!(
                    "Бригада занята по заявке {} в выбранное время. Измените сроки или бригаду",
                    other.number
                ));
            }
        }
        Ok(())
    }

    pub fn save_equipment(&mut self, mut item: Equipment) -> Result<(), String> {
        if item.shop.is_empty() {
            item.shop = self.profile.shop.clone();
        }
        self.scope(&item.shop)?;
        if item.inventory_number.trim().is_empty() || item.name.trim().is_empty() {
            return Err("Заполните инвентарный номер и наименование".into());
        }
        if self.equipment.iter().any(|e| {
            e.id != item.id
                && e.inventory_number
                    .trim()
                    .eq_ignore_ascii_case(item.inventory_number.trim())
        }) {
            return Err("Инвентарный номер уже существует".into());
        }
        for (name, value) in [
            ("Дата ввода", &item.commissioned_date),
            ("Дата начала работы", &item.started_date),
            ("Гарантия", &item.warranty_date),
        ] {
            if !value.is_empty() {
                parse_datetime(value).map_err(|_| format!("{name}: укажите корректную дату"))?;
            }
        }
        if !item.commissioned_date.is_empty()
            && !item.started_date.is_empty()
            && parse_datetime(&item.started_date)? <= parse_datetime(&item.commissioned_date)?
        {
            return Err("Дата начала работы должна быть позже даты ввода".into());
        }
        if let Some(index) = self
            .equipment
            .iter()
            .position(|e| e.id == item.id && !item.id.is_empty())
        {
            self.scope(&self.equipment[index].shop)?;
            if item.inventory_number != self.equipment[index].inventory_number {
                return Err("Инвентарный номер существующего оборудования изменять нельзя".into());
            }
            item.history = self.equipment[index].history.clone();
            item.history.push(stamp(
                &now_string(),
                format!("Изменено локально. Статус: {}", item.status.label()),
            ));
            self.equipment[index] = item;
        } else {
            ensure_id(&mut item.id);
            item.history
                .push(stamp(&now_string(), "Оборудование добавлено локально"));
            self.equipment.push(item);
        }
        Ok(())
    }

    pub fn delete_equipment(&mut self, id: &str) -> Result<(), String> {
        self.equipment_in_scope(id)?;
        if self.work_orders.iter().any(|o| o.equipment_id == id)
            || self.schedules.iter().any(|s| s.equipment_id == id)
        {
            return Err(
                "Оборудование нельзя удалить: имеются связанные заявки или записи ТО".into(),
            );
        }
        self.equipment.retain(|e| e.id != id);
        Ok(())
    }

    pub fn save_work_order(&mut self, mut order: WorkOrder, now: &str) -> Result<(), String> {
        parse_datetime(now)?;
        let equipment = self.equipment_in_scope(&order.equipment_id)?;
        if equipment.status == EquipmentStatus::Retired {
            return Err("Оборудование выведено из эксплуатации".into());
        }
        order.shop = equipment.shop.clone();
        if let Some(index) = self
            .work_orders
            .iter()
            .position(|o| o.id == order.id && !order.id.is_empty())
        {
            let existing = &self.work_orders[index];
            self.scope(&existing.shop)?;
            if matches!(
                existing.status,
                WorkOrderStatus::Closed | WorkOrderStatus::Cancelled
            ) {
                return Err("Закрытую или отменённую заявку нельзя изменять".into());
            }
            if order.status != existing.status || order.brigade_id != existing.brigade_id {
                return Err("Статус и назначение изменяются отдельными действиями мастера".into());
            }
            field_errors(validate_work_order(&order, validation_baseline(existing)))?;
            if !order.brigade_id.is_empty() && order.status.reserves_brigade() {
                self.brigade_free(&order.brigade_id, &order)?;
            }
            order.number = existing.number.clone();
            order.created_at = existing.created_at.clone();
            order.actual_start = existing.actual_start.clone();
            order.actual_end = existing.actual_end.clone();
            order.closed_at = existing.closed_at.clone();
            order.schedule_id = existing.schedule_id.clone();
            order.consumption = existing.consumption.clone();
            order.history = existing.history.clone();
            order.history.push(stamp(now, "Заявка изменена локально"));
            self.work_orders[index] = order;
        } else {
            field_errors(validate_work_order(&order, now))?;
            ensure_id(&mut order.id);
            let year = parse_datetime(now)?.format("%Y").to_string();
            let prefix = format!("Z-{year}-");
            let next = self
                .work_orders
                .iter()
                .filter_map(|o| o.number.strip_prefix(&prefix)?.parse::<u64>().ok())
                .max()
                .unwrap_or(0)
                .checked_add(1)
                .ok_or("Исчерпан диапазон номеров заявок")?;
            order.number = format!("{prefix}{next:04}");
            order.created_at = now.into();
            order.status = WorkOrderStatus::Created;
            order.closed_at.clear();
            order.actual_start.clear();
            order.actual_end.clear();
            order.brigade_id.clear();
            order.schedule_id.clear();
            order.consumption.clear();
            order.history = vec![stamp(now, "Заявка создана локально; серверу не отправлена")];
            self.work_orders.push(order);
        }
        Ok(())
    }

    pub fn assign_brigade(
        &mut self,
        order_id: &str,
        brigade_id: &str,
        now: &str,
    ) -> Result<(), String> {
        parse_datetime(now)?;
        let index = self.order_index(order_id)?;
        if !matches!(
            self.work_orders[index].status,
            WorkOrderStatus::Created | WorkOrderStatus::Assigned
        ) {
            return Err("Назначение доступно только для созданной или назначенной заявки".into());
        }
        self.brigade_free(brigade_id, &self.work_orders[index])?;
        let order = &mut self.work_orders[index];
        order.brigade_id = brigade_id.into();
        order.status = WorkOrderStatus::Assigned;
        order.history.push(stamp(
            now,
            "Бригада назначена локально; уведомление серверу не отправлено",
        ));
        if let Some(schedule) = self
            .schedules
            .iter_mut()
            .find(|s| s.id == order.schedule_id)
        {
            schedule.brigade_id = brigade_id.into();
            schedule.status = ScheduleStatus::Assigned;
        }
        Ok(())
    }

    pub fn close_work_order(&mut self, order_id: &str, now: &str) -> Result<(), String> {
        let current = parse_datetime(now)?;
        let index = self.order_index(order_id)?;
        let order = &self.work_orders[index];
        if order.status != WorkOrderStatus::Completed {
            return Err("Мастер может закрыть только выполненную бригадой заявку".into());
        }
        if order.report.trim().is_empty() {
            return Err("Отсутствует отчёт бригады. Проверьте результат работ".into());
        }
        let start = parse_datetime(&order.actual_start)?;
        let end = parse_datetime(&order.actual_end)?;
        if end <= start || current < end {
            return Err("Проверьте фактические даты работ: окончание должно быть позже начала и не позже принятия".into());
        }
        let schedule_index = self
            .schedules
            .iter()
            .position(|s| s.id == order.schedule_id);
        let mut next_schedule = None;
        if let Some(si) = schedule_index {
            let schedule = &self.schedules[si];
            if schedule.interval_days > 0 {
                let delta = chrono::Duration::days(i64::from(schedule.interval_days));
                let next_start = end
                    .checked_add_signed(delta)
                    .ok_or("Дата следующего ТО вне допустимого диапазона")?;
                let duration = parse_datetime(&schedule.planned_end)?
                    - parse_datetime(&schedule.planned_start)?;
                let next_end = next_start
                    .checked_add_signed(duration)
                    .ok_or("Дата следующего ТО вне допустимого диапазона")?;
                let mut next = schedule.clone();
                next.id = new_id();
                next.work_order_id.clear();
                next.status = ScheduleStatus::Planned;
                next.planned_start = next_start.format("%Y-%m-%d %H:%M").to_string();
                next.planned_end = next_end.format("%Y-%m-%d %H:%M").to_string();
                next_schedule = Some(next);
            }
        }
        let equipment_id = order.equipment_id.clone();
        self.work_orders[index].status = WorkOrderStatus::Closed;
        self.work_orders[index].closed_at = now.into();
        self.work_orders[index].history.push(stamp(
            now,
            "Мастер проверил и принял работу. Закрыта локально",
        ));
        if let Some(si) = schedule_index {
            self.schedules[si].status = ScheduleStatus::Completed;
        }
        if let Some(next) = next_schedule {
            self.schedules.push(next);
        }
        if !self.work_orders.iter().any(|o| {
            o.equipment_id == equipment_id
                && matches!(
                    o.status,
                    WorkOrderStatus::InProgress | WorkOrderStatus::WaitingMaterials
                )
        }) {
            if let Some(equipment) = self.equipment.iter_mut().find(|e| e.id == equipment_id) {
                if equipment.status == EquipmentStatus::Repair {
                    equipment.status = EquipmentStatus::Operating;
                    equipment
                        .history
                        .push(stamp(now, "Ремонт принят мастером. В работе"));
                }
            }
        }
        Ok(())
    }

    pub fn cancel_work_order(&mut self, order_id: &str, now: &str) -> Result<(), String> {
        parse_datetime(now)?;
        let index = self.order_index(order_id)?;
        if matches!(
            self.work_orders[index].status,
            WorkOrderStatus::Completed | WorkOrderStatus::Closed | WorkOrderStatus::Cancelled
        ) {
            return Err("Выполненную, закрытую или отменённую заявку отменить нельзя".into());
        }
        self.work_orders[index].status = WorkOrderStatus::Cancelled;
        self.work_orders[index].history.push(stamp(
            now,
            "Заявка отменена мастером локально. Списанные материалы автоматически не возвращаются",
        ));
        let schedule_id = self.work_orders[index].schedule_id.clone();
        if let Some(schedule) = self.schedules.iter_mut().find(|s| s.id == schedule_id) {
            schedule.status = ScheduleStatus::Cancelled;
        }
        Ok(())
    }

    pub fn save_schedule(&mut self, mut item: Schedule, now: &str) -> Result<(), String> {
        let equipment = self.equipment_in_scope(&item.equipment_id)?;
        if equipment.status == EquipmentStatus::Retired {
            return Err("Нельзя планировать ТО выведенного оборудования".into());
        }
        item.shop = equipment.shop.clone();
        if item.maintenance_type.trim().is_empty() {
            return Err("Укажите вид ТО".into());
        }
        let start = parse_datetime(&item.planned_start)?;
        let end = parse_datetime(&item.planned_end)?;
        if start.date() < parse_datetime(now)?.date() {
            return Err("Плановая дата ТО не должна быть в прошлом".into());
        }
        if end <= start {
            return Err("Окончание ТО должно быть позже начала".into());
        }
        if !item.brigade_id.is_empty() {
            let brigade = self
                .brigades
                .iter()
                .find(|b| b.id == item.brigade_id)
                .ok_or("Бригада не найдена")?;
            self.scope(&brigade.shop)?;
        }
        if let Some(index) = self
            .schedules
            .iter()
            .position(|s| s.id == item.id && !item.id.is_empty())
        {
            self.scope(&self.schedules[index].shop)?;
            if !self.schedules[index].work_order_id.is_empty() {
                return Err("ТО связано с заявкой. Измените параметры в карточке заявки".into());
            }
            if self.schedules[index].status != ScheduleStatus::Planned {
                return Err("Изменять можно только запланированное ТО".into());
            }
            item.status = ScheduleStatus::Planned;
            item.work_order_id.clear();
            self.schedules[index] = item;
        } else {
            ensure_id(&mut item.id);
            item.status = ScheduleStatus::Planned;
            item.work_order_id.clear();
            self.schedules.push(item);
        }
        Ok(())
    }

    pub fn delete_schedule(&mut self, id: &str) -> Result<(), String> {
        let schedule = self
            .schedules
            .iter()
            .find(|s| s.id == id)
            .ok_or("Запись ТО не найдена")?;
        self.scope(&schedule.shop)?;
        if !schedule.work_order_id.is_empty()
            || self.work_orders.iter().any(|o| o.schedule_id == id)
        {
            return Err("Запись ТО связана с заявкой и не может быть удалена".into());
        }
        self.schedules.retain(|s| s.id != id);
        Ok(())
    }

    pub fn create_from_schedule(&mut self, schedule_id: &str, now: &str) -> Result<String, String> {
        let current = parse_datetime(now)?;
        let index = self
            .schedules
            .iter()
            .position(|s| s.id == schedule_id)
            .ok_or("Запись ТО не найдена")?;
        let schedule = self.schedules[index].clone();
        self.scope(&schedule.shop)?;
        if !schedule.work_order_id.is_empty()
            || self
                .work_orders
                .iter()
                .any(|o| o.schedule_id == schedule_id)
        {
            return Err(
                "Заявка для этой записи ТО уже создана. Откройте её в разделе «Заявки»".into(),
            );
        }
        if schedule.status != ScheduleStatus::Planned {
            return Err("Создать заявку можно только из запланированной записи ТО".into());
        }
        if self.equipment_in_scope(&schedule.equipment_id)?.status == EquipmentStatus::Retired {
            return Err("Оборудование выведено из эксплуатации".into());
        }
        let mut order = WorkOrder {
            id: new_id(),
            equipment_id: schedule.equipment_id.clone(),
            description: format!("Плановое ТО по графику: {}", schedule.maintenance_type),
            kind: WorkOrderType::Planned,
            planned_start: schedule.planned_start.clone(),
            planned_end: schedule.planned_end.clone(),
            ..Default::default()
        };
        // Просроченная запись сохраняет исходные даты; создание заявки сегодня допустимо.
        let validation_date = if parse_datetime(&schedule.planned_start)? < parse_datetime(now)? {
            &schedule.planned_start
        } else {
            now
        };
        field_errors(validate_work_order(&order, validation_date))?;
        let id = order.id.clone();
        let prefix = format!("Z-{}-", current.format("%Y"));
        let next = self
            .work_orders
            .iter()
            .filter_map(|o| o.number.strip_prefix(&prefix)?.parse::<u64>().ok())
            .max()
            .unwrap_or(0)
            .checked_add(1)
            .ok_or("Исчерпан диапазон номеров заявок")?;
        order.number = format!("{prefix}{next:04}");
        order.shop = schedule.shop.clone();
        order.created_at = now.into();
        order.schedule_id = schedule_id.into();
        order.history = vec![stamp(now, "Плановая заявка создана из графика локально")];
        self.work_orders.push(order);
        self.schedules[index].work_order_id = id.clone();
        Ok(id)
    }

    pub fn save_material(&mut self, mut material: Material) -> Result<(), String> {
        if material.shop.is_empty() {
            material.shop = self.profile.shop.clone();
        }
        self.scope(&material.shop)?;
        if material.name.trim().is_empty() || material.unit.trim().is_empty() {
            return Err("Укажите название и единицу материала".into());
        }
        calculate_total_material_cost(&[MaterialCost {
            quantity: material.quantity,
            price_kopecks: material.price_kopecks,
        }])?;
        if let Some(index) = self
            .materials
            .iter()
            .position(|m| m.id == material.id && !material.id.is_empty())
        {
            self.scope(&self.materials[index].shop)?;
            self.materials[index] = material;
        } else {
            ensure_id(&mut material.id);
            self.materials.push(material);
        }
        Ok(())
    }
    pub fn save_brigade(&mut self, mut brigade: Brigade) -> Result<(), String> {
        if brigade.shop.is_empty() {
            brigade.shop = self.profile.shop.clone();
        }
        self.scope(&brigade.shop)?;
        if brigade.name.trim().is_empty() {
            return Err("Укажите название бригады".into());
        }
        if let Some(index) = self
            .brigades
            .iter()
            .position(|b| b.id == brigade.id && !brigade.id.is_empty())
        {
            self.scope(&self.brigades[index].shop)?;
            self.brigades[index] = brigade;
        } else {
            ensure_id(&mut brigade.id);
            self.brigades.push(brigade);
        }
        Ok(())
    }
    pub fn consume_material(
        &mut self,
        order_id: &str,
        material_id: &str,
        quantity: f64,
        now: &str,
    ) -> Result<(), String> {
        parse_datetime(now)?;
        if !quantity.is_finite() || quantity <= 0.0 {
            return Err("Количество списания должно быть больше нуля".into());
        }
        let oi = self.order_index(order_id)?;
        if matches!(
            self.work_orders[oi].status,
            WorkOrderStatus::Closed | WorkOrderStatus::Cancelled
        ) {
            return Err("Нельзя списывать материалы на закрытую или отменённую заявку".into());
        }
        let mi = self
            .materials
            .iter()
            .position(|m| m.id == material_id)
            .ok_or("Материал не найден")?;
        self.scope(&self.materials[mi].shop)?;
        let material = &self.materials[mi];
        if material.quantity < quantity {
            return Err(format!(
                "Недостаточно материала: доступно {} {}. Уменьшите количество или пополните остаток",
                material.quantity, material.unit
            ));
        }
        calculate_total_material_cost(&[MaterialCost {
            quantity,
            price_kopecks: material.price_kopecks,
        }])?;
        let usage = Consumption {
            material_id: material.id.clone(),
            material_name: material.name.clone(),
            unit: material.unit.clone(),
            quantity,
            price_kopecks: material.price_kopecks,
            at: now.into(),
        };
        self.materials[mi].quantity -= quantity;
        if self.drafts.material.id == material_id {
            self.drafts.material.quantity = self.materials[mi].quantity;
        }
        self.work_orders[oi].history.push(stamp(
            now,
            format!(
                "Списано локально: {} {} {}",
                usage.material_name, quantity, usage.unit
            ),
        ));
        self.work_orders[oi].consumption.push(usage);
        Ok(())
    }
}

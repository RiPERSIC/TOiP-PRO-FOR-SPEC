use eframe::egui::{self, Color32, RichText};
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    sync::mpsc,
    time::{Duration, Instant},
};
use toir_prof::api::Api;

const BG: Color32 = Color32::from_rgb(240, 237, 228);
const SURFACE: Color32 = Color32::from_rgb(255, 253, 247);
const INK: Color32 = Color32::from_rgb(25, 24, 19);
const BLUE: Color32 = Color32::from_rgb(27, 74, 114);
const BORDER: Color32 = Color32::from_rgb(217, 211, 196);
const PAGES: &[(&str, &str)] = &[
    ("Главная", ""),
    ("Заявки", "/work-orders"),
    ("Оборудование", "/equipment"),
    ("График ТО", "/maintenance-schedule"),
    ("Материалы", "/materials"),
    ("Бригады", "/brigades"),
    ("Отчёты", ""),
    ("Настройка", ""),
];
fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or("")
}
fn label(s: &str) -> &str {
    match s {
        "created" => "Создана",
        "assigned" => "Назначена",
        "in_progress" => "В работе",
        "awaiting_parts" => "Ожидает материалов",
        "completed" => "Выполнена · приёмка",
        "closed" => "Закрыта",
        "canceled" => "Отменена",
        "active" => "В работе",
        "repair" => "В ремонте",
        "idle" => "В простое",
        "decommissioned" => "Списано",
        "planned" => "Запланировано",
        "done" => "Выполнено",
        "master" => "Мастер цеха",
        "admin" => "Администратор",
        "engineer" => "Инженер",
        "manager" => "Руководитель",
        "brigade_member" => "Член бригады",
        _ => s,
    }
}
#[derive(Default)]
struct Snapshot {
    equipment: Vec<Value>,
    orders: Vec<Value>,
    materials: Vec<Value>,
    brigades: Vec<Value>,
    schedule: Vec<Value>,
    workshops: Vec<Value>,
    maintenance_types: Vec<Value>,
}
impl Snapshot {
    fn fetch(api: &mut Api) -> Result<Self, String> {
        Ok(Self {
            equipment: api.list("/equipment")?,
            orders: api.list("/work-orders")?,
            materials: api.list("/materials")?,
            brigades: api.list("/brigades")?,
            schedule: api.list("/maintenance-schedule")?,
            workshops: api.list("/workshops")?,
            maintenance_types: api.list("/maintenance-types")?,
        })
    }
}
enum Reply {
    Login(Value, Snapshot),
    Refresh(Snapshot),
    Detail(Value, Vec<Value>),
    Photo(Vec<u8>),
    Changed(Snapshot, String),
    Export,
    Logout,
}
type Task = Box<dyn FnOnce(&mut Option<Api>) -> Result<Reply, String> + Send>;
struct Editor {
    method: &'static str,
    path: String,
    title: String,
    fields: Vec<(&'static str, &'static str, String)>,
    numeric: Vec<&'static str>,
}
impl Editor {
    fn body(&self) -> Result<Value, String> {
        let mut body = serde_json::Map::new();
        for (key, title, value) in &self.fields {
            if value.trim().is_empty() {
                continue;
            }
            let value = if self.numeric.contains(key) {
                json!(
                    value
                        .replace(',', ".")
                        .parse::<f64>()
                        .map_err(|_| format!("{title}: укажите число"))?
                )
            } else {
                json!(value.trim())
            };
            body.insert(key.to_string(), value);
        }
        Ok(Value::Object(body))
    }
}
pub struct ServerApp {
    jobs: mpsc::Sender<Task>,
    events: mpsc::Receiver<Result<Reply, String>>,
    busy: bool,
    base: String,
    email: String,
    password: String,
    user: Option<Value>,
    data: Snapshot,
    page: usize,
    query: String,
    detail: Option<Value>,
    photos: Vec<Value>,
    texture: Option<egui::TextureHandle>,
    error: Option<String>,
    notice: String,
    last_refresh: Instant,
    editor: Option<Editor>,
    brigade: String,
    report: String,
    reason: String,
    material: String,
    quantity: f64,
    confirm_close: bool,
    export_kind: String,
    export_format: String,
    export_from: String,
    export_to: String,
    export_path: String,
}
impl ServerApp {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let mut style = (*cc.egui_ctx.style()).clone();
        style.visuals = egui::Visuals::light();
        style.visuals.panel_fill = BG;
        style.visuals.window_fill = SURFACE;
        style.visuals.override_text_color = Some(INK);
        style.visuals.extreme_bg_color = SURFACE;
        style.visuals.widgets.noninteractive.bg_fill = SURFACE;
        style.visuals.widgets.noninteractive.bg_stroke = egui::Stroke::new(1.0_f32, BORDER);
        style.visuals.widgets.inactive.bg_fill = SURFACE;
        style.visuals.widgets.inactive.bg_stroke = egui::Stroke::new(1.0_f32, BORDER);
        style.visuals.widgets.hovered.bg_fill = Color32::from_rgb(229, 236, 242);
        style.visuals.widgets.active.bg_fill = Color32::from_rgb(229, 236, 242);
        style.visuals.selection.bg_fill = BLUE;
        style.visuals.selection.stroke = egui::Stroke::new(1.0_f32, SURFACE);
        style.visuals.window_corner_radius = egui::CornerRadius::same(8);
        style.visuals.widgets.inactive.corner_radius = egui::CornerRadius::same(3);
        style.spacing.item_spacing = egui::vec2(10., 10.);
        style.spacing.button_padding = egui::vec2(14., 8.);
        let mut fonts = egui::FontDefinitions::default();
        if let Ok(bytes) = std::fs::read("C:/Windows/Fonts/georgia.ttf") {
            fonts
                .font_data
                .insert("display".into(), egui::FontData::from_owned(bytes).into());
            fonts.families.insert(
                egui::FontFamily::Name("display".into()),
                vec!["display".into()],
            );
            style.text_styles.insert(
                egui::TextStyle::Heading,
                egui::FontId::new(29., egui::FontFamily::Name("display".into())),
            );
        }
        cc.egui_ctx.set_fonts(fonts);
        cc.egui_ctx.set_style(style);
        let (jobs, rx) = mpsc::channel::<Task>();
        let (tx, events) = mpsc::channel();
        let ctx = cc.egui_ctx.clone();
        std::thread::spawn(move || {
            let mut api = None;
            while let Ok(task) = rx.recv() {
                let _ = tx.send(task(&mut api));
                ctx.request_repaint();
            }
        });
        let today = chrono::Local::now().date_naive();
        Self {
            jobs,
            events,
            busy: false,
            base: std::env::var("TOIR_API_URL").unwrap_or("http://localhost:8000/api/v1".into()),
            email: String::new(),
            password: String::new(),
            user: None,
            data: Snapshot::default(),
            page: 0,
            query: String::new(),
            detail: None,
            photos: vec![],
            texture: None,
            error: None,
            notice: String::new(),
            last_refresh: Instant::now(),
            editor: None,
            brigade: String::new(),
            report: String::new(),
            reason: String::new(),
            material: String::new(),
            quantity: 1.,
            confirm_close: false,
            export_kind: "requests".into(),
            export_format: "xlsx".into(),
            export_from: format!("{}-01-01", today.format("%Y")),
            export_to: today.to_string(),
            export_path: std::env::var("TOIR_REPORT_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|_| std::env::current_dir().unwrap_or_default())
                .join("Отчёт.xlsx")
                .to_string_lossy()
                .into(),
        }
    }
    fn send(&mut self, task: Task) {
        if self.busy {
            return;
        }
        self.error = None;
        self.busy = true;
        if self.jobs.send(task).is_err() {
            self.error = Some("Рабочий поток недоступен. Перезапустите приложение".into());
            self.busy = false;
        }
    }
    fn refresh(&mut self) {
        self.send(Box::new(|slot| {
            Ok(Reply::Refresh(Snapshot::fetch(
                slot.as_mut().ok_or("Войдите повторно")?,
            )?))
        }));
    }
    fn mutation(&mut self, path: String, body: Option<Value>) {
        self.send(Box::new(move |slot| {
            let api = slot.as_mut().ok_or("Войдите повторно")?;
            api.request("POST", &path, body)?;
            Ok(Reply::Changed(
                Snapshot::fetch(api).map_err(|e|format!("Изменение принято сервером, обновление не завершено: {e}. Нажмите Обновить перед повторением."))?,
                "Изменение подтверждено сервером".into(),
            ))
        }));
    }
    fn select(&mut self, id: String) {
        self.detail = None;
        self.photos.clear();
        self.texture = None;
        self.confirm_close = false;
        self.report.clear();
        self.reason.clear();
        self.send(Box::new(move |slot| {
            let api = slot.as_mut().ok_or("Войдите повторно")?;
            let data = api.request("GET", &format!("/work-orders/{id}"), None)?;
            let mut order = data["workOrder"].clone();
            for key in ["equipment", "materials", "timeline", "brigade"] {
                order[key] = data[key].clone();
            }
            let photos = api.list(&format!("/work-orders/{id}/photos"))?;
            Ok(Reply::Detail(order, photos))
        }));
    }
    fn role(&self, roles: &[&str]) -> bool {
        self.user
            .as_ref()
            .is_some_and(|u| roles.contains(&text(u, "role")))
    }
    fn login_ui(&mut self, ui: &mut egui::Ui) {
        ui.vertical_centered(|ui| {
            ui.add_space(65.);
            ui.heading("ТОиР-Проф");
            ui.label("Техническое обслуживание и ремонт");
            ui.add_space(30.);
            egui::Frame::new()
                .fill(SURFACE)
                .stroke(egui::Stroke::new(1.0_f32, BORDER))
                .corner_radius(8)
                .inner_margin(28)
                .show(ui, |ui| {
                    ui.set_max_width(410.);
                    ui.heading("Рабочее место мастера");
                    ui.label("Войдите в единую систему предприятия");
                    ui.add_space(12.);
                    ui.label("Адрес сервера");
                    ui.add(egui::TextEdit::singleline(&mut self.base).desired_width(370.));
                    ui.label("Email");
                    ui.add(egui::TextEdit::singleline(&mut self.email).desired_width(370.));
                    ui.label("Пароль");
                    let password = ui.add(
                        egui::TextEdit::singleline(&mut self.password)
                            .password(true)
                            .desired_width(370.),
                    );
                    let enter =
                        password.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                    if ui
                        .add_enabled(
                            !self.busy,
                            egui::Button::new(RichText::new("Войти").color(SURFACE)).fill(BLUE),
                        )
                        .clicked()
                        || (!self.busy && enter)
                    {
                        let base = self.base.clone();
                        let email = self.email.trim().to_owned();
                        let mut password = std::mem::take(&mut self.password);
                        self.send(Box::new(move |slot| {
                            let mut api = Api::new(&base)?;
                            let result = api.login(&email, &password);
                            use zeroize::Zeroize;
                            password.zeroize();
                            let user = result?;
                            let data = Snapshot::fetch(&mut api)?;
                            *slot = Some(api);
                            Ok(Reply::Login(user, data))
                        }));
                    }
                    ui.small("Учетная запись и доступ к цеху определяются сервером.");
                });
        });
    }
    fn home(&mut self, ui: &mut egui::Ui) {
        ui.heading("Сводка цеха");
        ui.label("Единые данные сайта, Windows и мобильной бригады");
        ui.add_space(16.);
        ui.columns(3, |columns| {
            let cards = [
                ("Оборудование", self.data.equipment.len()),
                (
                    "Активные заявки",
                    self.data
                        .orders
                        .iter()
                        .filter(|o| {
                            matches!(
                                text(o, "status"),
                                "assigned" | "in_progress" | "awaiting_parts"
                            )
                        })
                        .count(),
                ),
                (
                    "Ожидают приёмки",
                    self.data
                        .orders
                        .iter()
                        .filter(|o| text(o, "status") == "completed")
                        .count(),
                ),
            ];
            for (col, (title, value)) in columns.iter_mut().zip(cards) {
                egui::Frame::new()
                    .fill(SURFACE)
                    .stroke(egui::Stroke::new(1.0_f32, BORDER))
                    .corner_radius(5)
                    .inner_margin(20)
                    .show(col, |ui| {
                        ui.label(title);
                        ui.heading(value.to_string());
                    });
            }
        });
        ui.add_space(24.);
        ui.heading("Приёмка выполненных работ");
        ui.label("Проверьте отчёт бригады, материалы и фотографии. Приёмка закроет заявку и вернёт оборудование в работу.");
        let ready: Vec<_> = self
            .data
            .orders
            .iter()
            .filter(|o| text(o, "status") == "completed")
            .cloned()
            .collect();
        if ready.is_empty() {
            ui.add_space(16.);
            ui.label("Заявок, ожидающих приёмки, нет.");
        }
        for order in ready {
            if ui
                .add_enabled(
                    !self.busy,
                    egui::Button::new(format!(
                        "{}   ·   {}   ·   Открыть приёмку",
                        text(&order, "number"),
                        text(&order, "description")
                    )),
                )
                .clicked()
            {
                self.page = 1;
                self.select(text(&order, "id").into());
            }
        }
    }
    fn list(&mut self, ui: &mut egui::Ui) {
        ui.heading(PAGES[self.page].0);
        ui.horizontal(|ui| {
            ui.label("Поиск");
            ui.add(egui::TextEdit::singleline(&mut self.query).desired_width(300.));
            if self.role(&["admin", "engineer", "master"])
                && self.page == 1
                && ui.button("Новая заявка").clicked()
            {
                self.new_editor(1);
            }
            if self.role(&["admin", "engineer"])
                && matches!(self.page, 2 | 4)
                && ui.button("Добавить").clicked()
            {
                self.new_editor(self.page);
            }
        });
        if self.page == 3 && self.role(&["admin", "engineer", "master"]) {
            ui.horizontal(|ui| {
                if ui.button("Запланировать ТО").clicked() {
                    self.editor = Some(Editor {
                        method: "POST",
                        path: "/maintenance-schedule".into(),
                        title: "Запланировать ТО".into(),
                        fields: vec![
                            ("equipmentId", "Оборудование", String::new()),
                            ("maintenanceTypeId", "Вид ТО", String::new()),
                            (
                                "plannedDate",
                                "Плановая дата YYYY-MM-DD",
                                chrono::Local::now().date_naive().to_string(),
                            ),
                            ("brigadeId", "Бригада (необязательно)", String::new()),
                        ],
                        numeric: vec![],
                    });
                }
                if self.role(&["admin", "engineer"]) && ui.button("Создать вид ТО").clicked()
                {
                    self.editor = Some(Editor {
                        method: "POST",
                        path: "/maintenance-types".into(),
                        title: "Вид ТО".into(),
                        fields: vec![
                            ("name", "Название", String::new()),
                            (
                                "periodicityDays",
                                "Периодичность, дней (0 — по факту)",
                                "30".into(),
                            ),
                            ("durationHours", "Продолжительность, часов", "1".into()),
                            ("description", "Описание", String::new()),
                        ],
                        numeric: vec!["periodicityDays", "durationHours"],
                    });
                }
            });
        }
        let rows = match self.page {
            1 => &self.data.orders,
            2 => &self.data.equipment,
            3 => &self.data.schedule,
            4 => &self.data.materials,
            _ => &self.data.brigades,
        }
        .clone();
        ui.label(format!("Записей: {}", rows.len()));
        ui.separator();
        let query = self.query.to_lowercase();
        egui::ScrollArea::both().id_salt("registry").show(ui, |ui| {
            egui::Grid::new("records")
                .striped(true)
                .spacing([22., 12.])
                .show(ui, |ui| {
                    let headers = match self.page {
                        1 => vec!["Номер / описание", "Оборудование", "Статус", ""],
                        2 => vec!["Инв. номер / название", "Модель", "Статус", ""],
                        3 => vec!["Дата", "Оборудование", "Вид ТО / статус", ""],
                        4 => vec!["Код / наименование", "Остаток", "Цена, ₽", ""],
                        _ => vec![
                            "Код / бригада",
                            "Специализация",
                            "Загрузка",
                            "Мастер бригады",
                        ],
                    };
                    for h in headers {
                        ui.strong(h);
                    }
                    ui.end_row();
                    for row in rows
                        .iter()
                        .filter(|v| v.to_string().to_lowercase().contains(&query))
                    {
                        match self.page {
                            1 => {
                                ui.label(format!(
                                    "{}\n{}",
                                    text(row, "number"),
                                    text(row, "description")
                                ));
                                ui.label(text(row, "equipmentName"));
                                ui.colored_label(
                                    if text(row, "status") == "completed" {
                                        Color32::from_rgb(44, 102, 66)
                                    } else {
                                        BLUE
                                    },
                                    label(text(row, "status")),
                                );
                                if ui
                                    .add_enabled(!self.busy, egui::Button::new("Открыть"))
                                    .clicked()
                                {
                                    self.select(text(row, "id").into());
                                }
                            }
                            2 => {
                                ui.label(format!(
                                    "{}\n{}",
                                    text(row, "inventoryNumber"),
                                    text(row, "name")
                                ));
                                ui.label(text(row, "model"));
                                ui.label(label(text(row, "status")));
                                ui.horizontal(|ui| {
                                    ui.label(text(row, "location"));
                                    if self.role(&["admin", "engineer"])
                                        && ui.button("Изменить").clicked()
                                    {
                                        self.editor = Some(Editor {
                                            method: "PUT",
                                            path: format!("/equipment/{}", text(row, "id")),
                                            title: "Оборудование".into(),
                                            fields: vec![
                                                ("name", "Название", text(row, "name").into()),
                                                ("model", "Модель", text(row, "model").into()),
                                                (
                                                    "location",
                                                    "Расположение",
                                                    text(row, "location").into(),
                                                ),
                                                ("status", "Статус", text(row, "status").into()),
                                            ],
                                            numeric: vec![],
                                        });
                                    }
                                });
                            }
                            3 => {
                                ui.label(text(row, "plannedDate"));
                                ui.label(text(row, "equipmentName"));
                                ui.label(format!(
                                    "{} · {}",
                                    text(row, "maintenanceTypeName"),
                                    label(text(row, "status"))
                                ));
                                if self.role(&["admin", "engineer", "master"])
                                    && matches!(
                                        text(row, "status"),
                                        "planned" | "assigned" | "overdue"
                                    )
                                    && ui
                                        .add_enabled(
                                            !self.busy,
                                            egui::Button::new("Создать заявку"),
                                        )
                                        .clicked()
                                {
                                    self.mutation(
                                        format!(
                                            "/maintenance-schedule/{}/create-request",
                                            text(row, "id")
                                        ),
                                        None,
                                    );
                                }
                            }
                            4 => {
                                ui.label(format!("{}\n{}", text(row, "code"), text(row, "name")));
                                ui.label(format!("{} {}", row["quantity"], text(row, "unit")));
                                ui.label(row["price"].to_string());
                                ui.horizontal(|ui| {
                                    ui.label(text(row, "storagePlace"));
                                    if self.role(&["admin", "engineer"])
                                        && ui.button("Изменить").clicked()
                                    {
                                        self.editor = Some(Editor {
                                            method: "PUT",
                                            path: format!("/materials/{}", text(row, "id")),
                                            title: "Материал".into(),
                                            fields: vec![
                                                ("name", "Название", text(row, "name").into()),
                                                (
                                                    "quantity",
                                                    "Остаток",
                                                    row["quantity"].to_string(),
                                                ),
                                                ("price", "Цена, ₽", row["price"].to_string()),
                                                (
                                                    "storagePlace",
                                                    "Место хранения",
                                                    text(row, "storagePlace").into(),
                                                ),
                                            ],
                                            numeric: vec!["quantity", "price"],
                                        });
                                    }
                                });
                            }
                            _ => {
                                ui.label(format!("{} · {}", text(row, "code"), text(row, "name")));
                                ui.label(text(row, "specialization"));
                                ui.label(format!(
                                    "{}% · {} заявок",
                                    row["loadPct"], row["activeOrders"]
                                ));
                                let leader = text(row, "leaderId");
                                ui.label(
                                    row["members"]
                                        .as_array()
                                        .and_then(|m| m.iter().find(|m| text(m, "id") == leader))
                                        .map(|m| text(m, "fullName"))
                                        .unwrap_or("Не назначен"),
                                );
                            }
                        }
                        ui.end_row();
                    }
                });
        });
    }
    fn new_editor(&mut self, page: usize) {
        let (path, title, fields, numeric) = match page {
            1 => (
                "/work-orders",
                "Новая заявка",
                vec![
                    ("equipmentId", "Оборудование", String::new()),
                    ("type", "Тип заявки", "current".into()),
                    ("priority", "Приоритет", "medium".into()),
                    ("description", "Описание", String::new()),
                    ("reason", "Причина (для аварийной заявки)", String::new()),
                ],
                vec![],
            ),
            2 => (
                "/equipment",
                "Новое оборудование",
                vec![
                    ("name", "Название", String::new()),
                    ("model", "Модель", String::new()),
                    ("workshopId", "Цех", String::new()),
                    (
                        "commissioningDate",
                        "Дата ввода YYYY-MM-DD",
                        chrono::Local::now().date_naive().to_string(),
                    ),
                    ("inventoryNumber", "Инвентарный номер", String::new()),
                ],
                vec![],
            ),
            _ => (
                "/materials",
                "Новый материал",
                vec![
                    ("name", "Наименование", String::new()),
                    ("unit", "Единица", "шт".into()),
                    ("quantity", "Остаток", "0".into()),
                    ("minQuantity", "Минимальный остаток", "0".into()),
                    ("price", "Цена, ₽", "0".into()),
                ],
                vec!["quantity", "minQuantity", "price"],
            ),
        };
        self.editor = Some(Editor {
            method: "POST",
            path: path.into(),
            title: title.into(),
            fields,
            numeric,
        });
    }
    fn order_panel(&mut self, ctx: &egui::Context) {
        let Some(order) = self.detail.clone() else {
            return;
        };
        let mut open = true;
        egui::Window::new(format!("Заявка {}",text(&order,"number"))).id(egui::Id::new("order")).open(&mut open).default_width(720.).vscroll(true).show(ctx,|ui| {
            ui.heading(label(text(&order,"status"))); ui.label(text(&order,"description")); ui.label(format!("Оборудование: {} · {}",text(&order["equipment"],"name"),text(&order["equipment"],"inventoryNumber")));
            ui.label(format!("План: {} — {}",text(&order,"plannedStart"),text(&order,"plannedEnd"))); ui.label(format!("Факт: {} — {}",text(&order,"actualStart"),text(&order,"actualEnd"))); ui.separator();
            ui.strong("Отчёт о выполнении"); ui.label(if text(&order,"completionReport").is_empty(){"Отчёт ещё не поступил"}else{text(&order,"completionReport")});
            ui.strong("Списанные материалы"); if let Some(rows)=order["materials"].as_array() {for r in rows {ui.label(format!("{} · {} {} · {} ₽",text(r,"materialName"),r["quantity"],text(r,"unit"),r["priceAtWriteOff"]));}}
            ui.strong("Фотографии бригады"); if self.photos.is_empty(){ui.label("Фотографии не прикреплены");}
            for photo in self.photos.clone() { if ui.add_enabled(!self.busy,egui::Button::new(format!("{} · {}",if text(&photo,"kind")=="before" {"До ремонта"}else{"После ремонта"},text(&photo,"fileName")))).clicked(){let id=text(&order,"id").to_owned();let photo_id=text(&photo,"id").to_owned();self.send(Box::new(move|slot|Ok(Reply::Photo(slot.as_ref().ok_or("Войдите повторно")?.photo(&id,&photo_id)?))));} }
            if let Some(texture)=&self.texture {ui.add(egui::Image::new(texture).max_width(660.).max_height(420.).maintain_aspect_ratio(true));}
            ui.collapsing("История статусов",|ui| {if let Some(rows)=order["timeline"].as_array(){for row in rows{ui.label(format!("{} · {}",text(row,"changedAt"),label(text(row,"status"))));}}});
            ui.separator(); let status=text(&order,"status"); let path=format!("/work-orders/{}",text(&order,"id"));
            ui.add_enabled_ui(!self.busy,|ui| {
                if status=="completed"&&self.role(&["admin","master"]) {ui.checkbox(&mut self.confirm_close,"Проверены результат работ, отчёт и материалы");if ui.add_enabled(self.confirm_close,egui::Button::new(RichText::new("Принять работы и закрыть заявку").color(SURFACE)).fill(BLUE)).clicked(){self.mutation(format!("{path}/close"),None);} }
                if matches!(status,"created"|"assigned")&&self.role(&["admin","master","engineer"]) {egui::ComboBox::from_label("Бригада").selected_text(self.data.brigades.iter().find(|b|text(b,"id")==self.brigade).map(|b|text(b,"name")).unwrap_or("Выберите бригаду")).show_ui(ui,|ui|{for b in &self.data.brigades {ui.selectable_value(&mut self.brigade,text(b,"id").into(),text(b,"name"));}});if ui.add_enabled(!self.brigade.is_empty(),egui::Button::new("Назначить")).clicked(){self.mutation(format!("{path}/assign"),Some(json!({"brigadeId":self.brigade})));}}
                if self.role(&["admin","master"]) {if status=="assigned"&&ui.button("Начать работы").clicked(){self.mutation(format!("{path}/start"),None);} if status=="awaiting_parts"&&ui.button("Возобновить работы").clicked(){self.mutation(format!("{path}/resume"),None);} if status=="in_progress" { ui.label("Причина ожидания материалов");ui.text_edit_singleline(&mut self.reason);if ui.add_enabled(!self.reason.trim().is_empty(),egui::Button::new("Ожидать материалы")).clicked(){self.mutation(format!("{path}/await-parts"),Some(json!({"reason":self.reason})));} ui.label("Отчёт о выполнении");ui.text_edit_multiline(&mut self.report);if ui.add_enabled(!self.report.trim().is_empty(),egui::Button::new("Завершить работы")).clicked(){self.mutation(format!("{path}/complete"),Some(json!({"report":self.report,"materials":[]})));}
                    ui.collapsing("Списать материал",|ui| {egui::ComboBox::from_label("Материал").selected_text(self.data.materials.iter().find(|m|text(m,"id")==self.material).map(|m|text(m,"name")).unwrap_or("Выберите материал")).show_ui(ui,|ui| {for m in &self.data.materials {ui.selectable_value(&mut self.material,text(m,"id").into(),text(m,"name"));}});ui.add(egui::DragValue::new(&mut self.quantity).range(0.001..=1_000_000.).speed(0.1));if ui.add_enabled(!self.material.is_empty(),egui::Button::new("Списать со склада")).clicked(){self.mutation(format!("{path}/materials"),Some(json!({"materialId":self.material,"quantity":self.quantity})));}});
                }}
            });
        });
        if !open {
            self.detail = None;
            self.texture = None;
        }
    }
    fn change(&mut self, method: &'static str, path: String, body: Option<Value>) {
        self.send(Box::new(move |slot| {
            let api = slot.as_mut().ok_or("Войдите повторно")?;
            api.request(method, &path, body)?;
            Ok(Reply::Changed(
                Snapshot::fetch(api).map_err(|e|format!("Изменение принято сервером, обновление не завершено: {e}. Нажмите Обновить перед повторением."))?,
                "Изменение подтверждено сервером".into(),
            ))
        }));
    }
    fn setup(&mut self, ui: &mut egui::Ui) {
        ui.heading("Настройка предприятия");
        ui.label("Создайте цех, бригаду и сотрудников. Затем назначьте бригадира и добавьте оборудование и материалы.");
        ui.add_space(12.);
        ui.horizontal(|ui| {
            if self.role(&["admin"]) && ui.button("Создать цех").clicked() {
                self.editor = Some(Editor {
                    method: "POST",
                    path: "/workshops".into(),
                    title: "Новый цех".into(),
                    fields: vec![
                        ("code", "Код цеха", String::new()),
                        ("name", "Название", String::new()),
                    ],
                    numeric: vec![],
                });
            }
            if self.role(&["admin", "master"]) && ui.button("Создать бригаду").clicked()
            {
                self.editor = Some(Editor {
                    method: "POST",
                    path: "/brigades".into(),
                    title: "Новая бригада".into(),
                    fields: vec![
                        ("code", "Код", String::new()),
                        ("name", "Название", String::new()),
                        ("specialization", "Специализация", String::new()),
                        ("workshopId", "Цех", String::new()),
                    ],
                    numeric: vec![],
                });
            }
            if self.role(&["admin"]) && ui.button("Создать сотрудника").clicked() {
                self.editor = Some(Editor {
                    method: "POST",
                    path: "/users".into(),
                    title: "Новый сотрудник".into(),
                    fields: vec![
                        ("fullName", "ФИО", String::new()),
                        ("email", "Email", String::new()),
                        ("password", "Пароль (минимум 8 символов)", String::new()),
                        ("role", "Роль", "brigade_member".into()),
                        ("workshopId", "Цех", String::new()),
                        (
                            "brigadeId",
                            "Бригада (для участника бригады)",
                            String::new(),
                        ),
                    ],
                    numeric: vec![],
                });
            }
        });
        ui.add_space(20.);
        ui.strong("Цеха");
        for workshop in &self.data.workshops {
            ui.label(format!(
                "{} · {}",
                text(workshop, "shortName"),
                text(workshop, "name")
            ));
        }
        ui.add_space(20.);
        ui.heading("Состав и бригадиры");
        for brigade in self.data.brigades.clone() {
            ui.group(|ui| {
                ui.strong(format!(
                    "{} · {}",
                    text(&brigade, "code"),
                    text(&brigade, "name")
                ));
                ui.label(format!("Цех: {}", text(&brigade, "workshopName")));
                let leader = text(&brigade, "leaderId");
                if let Some(members) = brigade["members"].as_array() {
                    if members.is_empty() {
                        ui.label("Нет сотрудников. Создайте участника с этой бригадой.");
                    }
                    for member in members {
                        ui.horizontal(|ui| {
                            ui.label(format!(
                                "{}{}",
                                text(member, "fullName"),
                                if text(member, "id") == leader {
                                    " · Бригадир"
                                } else {
                                    ""
                                }
                            ));
                            if self.role(&["admin", "master"])
                                && text(member, "id") != leader
                                && ui
                                    .add_enabled(
                                        !self.busy,
                                        egui::Button::new("Назначить бригадиром"),
                                    )
                                    .clicked()
                            {
                                self.change(
                                    "PUT",
                                    format!("/brigades/{}/leader", text(&brigade, "id")),
                                    Some(json!({"leaderId":text(member,"id")})),
                                );
                            }
                        });
                    }
                }
            });
        }
    }
    fn reports(&mut self, ui: &mut egui::Ui) {
        ui.heading("Отчёты");
        ui.label("Сервер формирует полный отчёт в пределах ваших прав доступа.");
        egui::ComboBox::from_label("Отчёт")
            .selected_text(&self.export_kind)
            .show_ui(ui, |ui| {
                for (key, title) in [
                    ("requests", "Заявки"),
                    ("downtime", "Простои"),
                    ("materials", "Материалы"),
                    ("schedule", "График ТО"),
                    ("brigades", "Бригады"),
                    ("workshop", "Отчёт цеха"),
                ] {
                    ui.selectable_value(&mut self.export_kind, key.into(), title);
                }
            });
        egui::ComboBox::from_label("Формат")
            .selected_text(&self.export_format)
            .show_ui(ui, |ui| {
                for format in ["xlsx", "pdf", "csv"] {
                    if ui
                        .selectable_value(&mut self.export_format, format.into(), format)
                        .changed()
                    {
                        self.export_path = PathBuf::from(&self.export_path)
                            .with_extension(format)
                            .to_string_lossy()
                            .into();
                    }
                }
            });
        ui.label("Период с / по (YYYY-MM-DD)");
        ui.horizontal(|ui| {
            ui.text_edit_singleline(&mut self.export_from);
            ui.text_edit_singleline(&mut self.export_to);
        });
        ui.label("Сохранить файл по пути");
        ui.add(egui::TextEdit::singleline(&mut self.export_path).desired_width(600.));
        if ui
            .add_enabled(!self.busy, egui::Button::new("Сформировать и сохранить"))
            .clicked()
        {
            let kind = self.export_kind.clone();
            let format = self.export_format.clone();
            let from = self.export_from.clone();
            let to = self.export_to.clone();
            let path = PathBuf::from(&self.export_path);
            self.send(Box::new(move |slot| {
                slot.as_mut()
                    .ok_or("Войдите повторно")?
                    .export(&kind, &format, &from, &to, &path)?;
                Ok(Reply::Export)
            }));
        }
    }
}
impl eframe::App for ServerApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        while let Ok(reply) = self.events.try_recv() {
            self.busy = false;
            match reply {
                Ok(Reply::Login(user, data)) => {
                    self.user = Some(user);
                    self.data = data;
                    self.notice = "Подключено к серверу".into();
                    self.last_refresh = Instant::now();
                }
                Ok(Reply::Refresh(data)) => {
                    self.data = data;
                    self.last_refresh = Instant::now();
                    self.notice = "Данные обновлены с сервера".into();
                }
                Ok(Reply::Changed(data, note)) => {
                    self.data = data;
                    self.notice = note;
                    self.detail = None;
                    self.editor = None;
                    self.last_refresh = Instant::now();
                }
                Ok(Reply::Detail(order, photos)) => {
                    self.brigade = text(&order, "brigadeId").into();
                    self.detail = Some(order);
                    self.photos = photos;
                }
                Ok(Reply::Photo(bytes)) => match image::load_from_memory(&bytes) {
                    Ok(image) => {
                        let image = image.to_rgba8();
                        self.texture = Some(ctx.load_texture(
                            "order-photo",
                            egui::ColorImage::from_rgba_unmultiplied(
                                [image.width() as usize, image.height() as usize],
                                image.as_raw(),
                            ),
                            Default::default(),
                        ));
                    }
                    Err(_) => self.error = Some("Не удалось прочитать изображение".into()),
                },
                Ok(Reply::Logout) => self.notice.clear(),
                Ok(Reply::Export) => self.notice = format!("Отчёт сохранён: {}", self.export_path),
                Err(error) => {
                    self.error = Some(error);
                    self.last_refresh = Instant::now();
                }
            }
        }
        if self.user.is_some()
            && !self.busy
            && self.detail.is_none()
            && self.editor.is_none()
            && self.last_refresh.elapsed() > Duration::from_secs(60)
        {
            self.refresh();
        }
        egui::TopBottomPanel::top("header")
            .frame(egui::Frame::new().fill(SURFACE).inner_margin(16))
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new("ТОиР-Проф").size(23.).strong().color(BLUE));
                    ui.separator();
                    ui.label("Рабочее место мастера");
                    if let Some(user) = self.user.clone() {
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui
                                .add_enabled(!self.busy, egui::Button::new("Выйти"))
                                .clicked()
                            {
                                self.busy = true;
                                let _ = self.jobs.send(Box::new(|slot| {
                                    if let Some(api) = slot.as_mut() {
                                        let _ = api.request("POST", "/auth/logout", None);
                                    }
                                    *slot = None;
                                    Ok(Reply::Logout)
                                }));
                                self.user = None;
                                self.data = Snapshot::default();
                                self.detail = None;
                                self.texture = None;
                                self.notice.clear();
                            }
                            ui.label(format!(
                                "{} · {}",
                                text(&user, "fullName"),
                                label(text(&user, "role"))
                            ));
                        });
                    }
                });
            });
        egui::TopBottomPanel::bottom("status").show(ctx, |ui| {
            ui.horizontal(|ui| {
                if self.busy {
                    ui.spinner();
                    ui.label("Запрос к серверу…");
                } else {
                    ui.label(&self.notice);
                }
                if self.user.is_some() {
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button("Обновить").clicked() {
                            self.refresh();
                        }
                        ui.small(&self.base);
                    });
                }
            });
            if let Some(error) = &self.error {
                ui.colored_label(Color32::from_rgb(156, 49, 40), error);
            }
        });
        if self.user.is_some() {
            egui::SidePanel::left("navigation")
                .exact_width(218.)
                .frame(egui::Frame::new().fill(SURFACE).inner_margin(18))
                .show(ctx, |ui| {
                    ui.add_space(18.);
                    ui.label(
                        RichText::new("УПРАВЛЕНИЕ ЦЕХОМ")
                            .small()
                            .color(Color32::from_rgb(87, 81, 70)),
                    );
                    ui.add_space(14.);
                    for (i, (title, _)) in PAGES.iter().enumerate() {
                        if ui
                            .add_sized(
                                [182., 40.],
                                egui::Button::selectable(self.page == i, *title),
                            )
                            .clicked()
                        {
                            self.page = i;
                            self.query.clear();
                        }
                    }
                    ui.add_space(30.);
                    ui.small("Автообновление: 60 секунд");
                });
        }
        egui::CentralPanel::default()
            .frame(egui::Frame::new().fill(BG).inner_margin(28))
            .show(ctx, |ui| {
                if self.user.is_none() {
                    self.login_ui(ui);
                } else {
                    egui::ScrollArea::vertical().show(ui, |ui| match self.page {
                        0 => self.home(ui),
                        6 => self.reports(ui),
                        7 => self.setup(ui),
                        _ => self.list(ui),
                    });
                }
            });
        self.order_panel(ctx);
        if let Some(mut editor) = self.editor.take() {
            let mut open = true;
            egui::Window::new(&editor.title)
                .id(egui::Id::new("editor"))
                .open(&mut open)
                .default_width(520.)
                .show(ctx, |ui| {
                    for (key, title, value) in &mut editor.fields {
                        ui.label(*title);
                        if matches!(*key, "role" | "type" | "priority" | "status") {
                            let options: Vec<(&str, &str)> = match *key {
                                "role" => vec![
                                    ("master", "Мастер цеха"),
                                    ("brigade_member", "Участник бригады"),
                                    ("engineer", "Инженер"),
                                    ("manager", "Руководитель"),
                                    ("admin", "Администратор"),
                                ],
                                "type" => vec![
                                    ("current", "Текущая"),
                                    ("emergency", "Аварийная"),
                                    ("planned", "Плановая"),
                                ],
                                "priority" => vec![
                                    ("low", "Низкий"),
                                    ("medium", "Средний"),
                                    ("high", "Высокий"),
                                    ("critical", "Критический"),
                                ],
                                _ => vec![
                                    ("active", "В работе"),
                                    ("repair", "В ремонте"),
                                    ("idle", "В простое"),
                                    ("decommissioned", "Списано"),
                                ],
                            };
                            egui::ComboBox::from_id_salt(*key)
                                .selected_text(
                                    options
                                        .iter()
                                        .find(|(code, _)| *code == value)
                                        .map(|(_, title)| *title)
                                        .unwrap_or("Выберите значение"),
                                )
                                .show_ui(ui, |ui| {
                                    for (code, title) in options {
                                        ui.selectable_value(value, code.into(), title);
                                    }
                                });
                        } else if *key == "workshopId" {
                            egui::ComboBox::from_id_salt("workshop-choice")
                                .selected_text(
                                    self.data
                                        .workshops
                                        .iter()
                                        .find(|e| text(e, "id") == value)
                                        .map(|e| text(e, "name"))
                                        .unwrap_or("Выберите цех"),
                                )
                                .show_ui(ui, |ui| {
                                    for e in &self.data.workshops {
                                        ui.selectable_value(
                                            value,
                                            text(e, "id").into(),
                                            text(e, "name"),
                                        );
                                    }
                                });
                        } else if *key == "brigadeId" {
                            egui::ComboBox::from_id_salt("brigade-choice")
                                .selected_text(
                                    self.data
                                        .brigades
                                        .iter()
                                        .find(|e| text(e, "id") == value)
                                        .map(|e| text(e, "name"))
                                        .unwrap_or("Выберите бригаду"),
                                )
                                .show_ui(ui, |ui| {
                                    for e in &self.data.brigades {
                                        ui.selectable_value(
                                            value,
                                            text(e, "id").into(),
                                            text(e, "name"),
                                        );
                                    }
                                });
                        } else if *key == "maintenanceTypeId" {
                            egui::ComboBox::from_id_salt("maintenance-type-choice")
                                .selected_text(
                                    self.data
                                        .maintenance_types
                                        .iter()
                                        .find(|e| text(e, "id") == value)
                                        .map(|e| text(e, "name"))
                                        .unwrap_or("Выберите вид ТО"),
                                )
                                .show_ui(ui, |ui| {
                                    for e in &self.data.maintenance_types {
                                        ui.selectable_value(
                                            value,
                                            text(e, "id").into(),
                                            text(e, "name"),
                                        );
                                    }
                                });
                        } else if *key == "equipmentId" {
                            egui::ComboBox::from_id_salt("equipment-choice")
                                .selected_text(
                                    self.data
                                        .equipment
                                        .iter()
                                        .find(|e| text(e, "id") == value)
                                        .map(|e| text(e, "name"))
                                        .unwrap_or("Выберите оборудование"),
                                )
                                .show_ui(ui, |ui| {
                                    for e in &self.data.equipment {
                                        ui.selectable_value(
                                            value,
                                            text(e, "id").into(),
                                            format!(
                                                "{} · {}",
                                                text(e, "inventoryNumber"),
                                                text(e, "name")
                                            ),
                                        );
                                    }
                                });
                        } else {
                            ui.add(
                                egui::TextEdit::singleline(value)
                                    .password(*key == "password")
                                    .desired_width(460.),
                            );
                        }
                    }
                    if ui
                        .add_enabled(!self.busy, egui::Button::new("Сохранить на сервере"))
                        .clicked()
                    {
                        match editor.body() {
                            Ok(body) => self.change(editor.method, editor.path.clone(), Some(body)),
                            Err(e) => self.error = Some(e),
                        }
                    }
                });
            if open {
                self.editor = Some(editor);
            }
        }
        ctx.request_repaint_after(Duration::from_millis(500));
    }
}

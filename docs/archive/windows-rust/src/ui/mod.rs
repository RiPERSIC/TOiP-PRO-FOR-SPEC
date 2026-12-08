mod forms;
mod table;
#[cfg(test)]
mod tests;

use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use chrono::{Datelike, Local, NaiveDate};
use eframe::egui::{self, Color32, RichText};
use std::{
    path::PathBuf,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use table::{TableView, table};
use toir_prof::{
    domain::*,
    reports::{self, Report, ReportKind},
    store::{LocalRepository, default_data_dir},
};
use zeroize::Zeroize;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Page {
    Home,
    Equipment,
    Orders,
    Schedule,
    Materials,
    Brigades,
    Reports,
    Settings,
}
impl Page {
    const ALL: [Self; 8] = [
        Self::Home,
        Self::Equipment,
        Self::Orders,
        Self::Schedule,
        Self::Materials,
        Self::Brigades,
        Self::Reports,
        Self::Settings,
    ];
    fn label(self) -> &'static str {
        match self {
            Self::Home => "Главная",
            Self::Equipment => "Оборудование",
            Self::Orders => "Заявки",
            Self::Schedule => "График ТО",
            Self::Materials => "Материалы",
            Self::Brigades => "Бригады",
            Self::Reports => "Отчёты",
            Self::Settings => "Настройки",
        }
    }
}
enum Job {
    Save(u64, State),
    Auth {
        password: String,
        hash: String,
    },
    Export {
        report: Report,
        path: PathBuf,
        pdf: bool,
    },
    Preview {
        state: State,
        kind: ReportKind,
        start: String,
        end: String,
    },
    Quit,
}
enum Event {
    Saved(u64, Result<(), String>),
    Auth(Result<String, String>),
    Export(Result<PathBuf, String>),
    Preview(Result<Report, String>),
}

pub struct ToirApp {
    state: State,
    root: PathBuf,
    fatal: Option<String>,
    jobs: mpsc::Sender<Job>,
    events: mpsc::Receiver<Event>,
    worker: Option<thread::JoinHandle<()>>,
    revision: u64,
    saved_revision: u64,
    pending_toast: Option<(u64, String)>,
    close_after_save: bool,
    dirty_since: Option<Instant>,
    save_error: bool,
    page: Page,
    views: [TableView; 7],
    selected: String,
    error: Option<String>,
    toast: Option<(Instant, String)>,
    confirm: Option<(String, String)>,
    authenticated: bool,
    locked: bool,
    password: String,
    show_password: bool,
    auth_busy: bool,
    login_email: String,
    setup_name: String,
    setup_shop: String,
    remember: bool,
    last_input: Instant,
    last_refresh: Instant,
    assignment: String,
    consume_order: String,
    consume_material: String,
    consume_quantity: f64,
    report_kind: ReportKind,
    report_start: String,
    report_end: String,
    preview: Option<Report>,
    export_path: String,
    export_busy: bool,
    calendar_month: NaiveDate,
    validation: Vec<FieldError>,
}

impl ToirApp {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        cc.egui_ctx.set_visuals(egui::Visuals::light());
        let mut style = (*cc.egui_ctx.style()).clone();
        style.spacing.item_spacing = egui::vec2(8.0, 7.0);
        style.spacing.button_padding = egui::vec2(10.0, 6.0);
        cc.egui_ctx.set_style(style);
        Self::load(default_data_dir())
    }
    fn load(root: PathBuf) -> Self {
        let repo = LocalRepository::open(root.clone());
        let (state, fatal, repo) = match repo {
            Ok(repo) => match repo.load() {
                Ok(state) => (state, None, Some(repo)),
                Err(e) => (State::default(), Some(e), None),
            },
            Err(e) => (State::default(), Some(e), None),
        };
        let (jobs, rx) = mpsc::channel();
        let (tx, events) = mpsc::channel();
        let worker = repo.map(|repo| {
            thread::spawn(move || {
                while let Ok(job) = rx.recv() {
                    match job {
                        Job::Save(id, state) => {
                            let result = repo.save(&state);
                            if result.is_err() {
                                log_error(&repo.root().to_path_buf(), "storage_write_failed");
                            }
                            let _ = tx.send(Event::Saved(id, result));
                        }
                        Job::Auth { mut password, hash } => {
                            let result = if hash.is_empty() {
                                let salt = SaltString::generate(&mut rand::rngs::OsRng);
                                Argon2::default()
                                    .hash_password(password.as_bytes(), &salt)
                                    .map(|h| h.to_string())
                                    .map_err(|_| {
                                        "Не удалось защитить пароль. Повторите попытку".to_string()
                                    })
                            } else {
                                PasswordHash::new(&hash)
                                    .ok()
                                    .and_then(|h| {
                                        Argon2::default()
                                            .verify_password(password.as_bytes(), &h)
                                            .ok()
                                    })
                                    .map(|_| hash)
                                    .ok_or_else(|| {
                                        "Неверный пароль локального пространства".to_string()
                                    })
                            };
                            password.zeroize();
                            let _ = tx.send(Event::Auth(result));
                        }
                        Job::Export { report, path, pdf } => {
                            if let Some(parent) = path.parent() {
                                if let Err(e) = std::fs::create_dir_all(parent) {
                                    let _ = tx.send(Event::Export(Err(format!(
                                        "Не удалось создать папку отчёта: {e}"
                                    ))));
                                    continue;
                                }
                            }
                            let result = if pdf {
                                reports::export_pdf(&report, &path)
                            } else {
                                reports::export_xlsx(&report, &path)
                            };
                            if result.is_err() {
                                log_error(&repo.root().to_path_buf(), "report_export_failed");
                            }
                            let _ = tx.send(Event::Export(result.map(|_| path)));
                        }
                        Job::Preview {
                            state,
                            kind,
                            start,
                            end,
                        } => {
                            let _ = tx.send(Event::Preview(reports::build_report(
                                &state, kind, &start, &end,
                            )));
                        }
                        Job::Quit => break,
                    }
                }
            })
        });
        let today = Local::now().date_naive();
        let start = if state.settings.report_start.is_empty() {
            today.with_day(1).unwrap().to_string()
        } else {
            state.settings.report_start.clone()
        };
        let end = if state.settings.report_end.is_empty() {
            today.to_string()
        } else {
            state.settings.report_end.clone()
        };
        let kind = ReportKind::ALL
            .into_iter()
            .find(|k| k.label() == state.settings.report_type)
            .unwrap_or(ReportKind::CompletedOrders);
        let email = state.settings.email.clone();
        let remember = state.settings.remember_me;
        let name = state.profile.name.clone();
        let shop = state.profile.shop.clone();
        let export_path = root
            .join("reports")
            .join("отчёт.xlsx")
            .to_string_lossy()
            .into_owned();
        let consume_order = state.drafts.consumption_order.clone();
        let consume_material = state.drafts.consumption_material.clone();
        let consume_quantity = state.drafts.consumption_quantity;
        Self {
            state,
            root,
            fatal,
            jobs,
            events,
            worker,
            revision: 0,
            saved_revision: 0,
            pending_toast: None,
            close_after_save: false,
            dirty_since: None,
            save_error: false,
            page: Page::Home,
            views: std::array::from_fn(|_| TableView::default()),
            selected: String::new(),
            error: None,
            toast: None,
            confirm: None,
            authenticated: false,
            locked: false,
            password: String::new(),
            show_password: false,
            auth_busy: false,
            login_email: email,
            setup_name: name,
            setup_shop: shop,
            remember,
            last_input: Instant::now(),
            last_refresh: Instant::now(),
            assignment: String::new(),
            consume_order,
            consume_material,
            consume_quantity,
            report_kind: kind,
            report_start: start,
            report_end: end,
            preview: None,
            export_path,
            export_busy: false,
            calendar_month: today.with_day(1).unwrap(),
            validation: vec![],
        }
    }
    fn changed(&mut self) {
        self.revision += 1;
        self.dirty_since = Some(Instant::now());
    }
    fn save(&mut self) {
        self.dirty_since = None;
        if self
            .jobs
            .send(Job::Save(self.revision, self.state.clone()))
            .is_err()
        {
            self.fail(
                "Хранилище недоступно. Сохраните открытые данные и перезапустите приложение".into(),
            );
            self.save_error = true;
        }
    }
    fn success(&mut self, text: &str) {
        self.changed();
        self.save();
        self.pending_toast = Some((self.revision, text.into()));
        self.validation.clear();
    }
    fn fail(&mut self, error: String) {
        log_error(&self.root, "operation_rejected");
        self.error = Some(error);
    }
    fn transact(
        &mut self,
        action: impl FnOnce(&mut State) -> Result<(), String>,
        text: &str,
    ) -> bool {
        if !self.authenticated || self.locked {
            self.confirm = None;
            self.fail("Для изменения данных разблокируйте рабочее пространство".into());
            return false;
        }
        let mut next = self.state.clone();
        match action(&mut next) {
            Ok(()) => {
                self.state = next;
                self.success(text);
                true
            }
            Err(e) => {
                self.fail(e);
                false
            }
        }
    }
    fn events(&mut self) {
        while let Ok(event) = self.events.try_recv() {
            match event {
                Event::Saved(id, Ok(())) => {
                    self.saved_revision = self.saved_revision.max(id);
                    self.save_error = false;
                    if self
                        .pending_toast
                        .as_ref()
                        .is_some_and(|(revision, _)| *revision <= id)
                    {
                        if let Some((_, text)) = self.pending_toast.take() {
                            self.toast = Some((Instant::now(), text));
                        }
                    }
                }
                Event::Saved(_, Err(e)) => {
                    self.save_error = true;
                    self.close_after_save = false;
                    self.fail(format!("Изменения остаются в памяти. {e}\nПроверьте свободное место и нажмите «Повторить сохранение»."));
                }
                Event::Auth(result) => {
                    self.auth_busy = false;
                    match result {
                        Ok(hash) => {
                            if self.state.settings.local_password_hash.is_empty() {
                                self.state.profile.name = self.setup_name.trim().into();
                                self.state.profile.shop = self.setup_shop.trim().into();
                                self.state.settings.local_password_hash = hash;
                            }
                            self.state.settings.remember_me = self.remember;
                            self.state.settings.email = if self.remember {
                                self.login_email.trim().into()
                            } else {
                                String::new()
                            };
                            self.authenticated = true;
                            self.locked = false;
                            self.last_input = Instant::now();
                            self.success("Рабочее пространство открыто");
                        }
                        Err(e) => self.fail(e),
                    }
                }
                Event::Export(result) => {
                    self.export_busy = false;
                    match result {
                        Ok(path) => {
                            self.toast = Some((
                                Instant::now(),
                                format!("Отчёт сохранён: {}", path.display()),
                            ))
                        }
                        Err(e) => self.fail(e),
                    }
                }
                Event::Preview(result) => {
                    self.export_busy = false;
                    match result {
                        Ok(report) => self.preview = Some(report),
                        Err(e) => self.fail(e),
                    }
                }
            }
        }
    }
    fn login(&mut self, ui: &mut egui::Ui) {
        let new = self.state.settings.local_password_hash.is_empty();
        ui.vertical_centered(|ui| {
            ui.add_space(35.0);ui.heading("ТОиР-Проф");ui.label(if self.locked {"Рабочее пространство заблокировано"} else {"Локальное рабочее пространство мастера цеха"});
            ui.add_space(12.0);
            ui.set_max_width(440.0);
            ui.label("Серверный вход по email и паролю станет доступен после подключения REST API.");
            ui.add_space(10.0);
            ui.add_enabled_ui(!self.auth_busy, |ui| {
                if new { ui.label("ФИО мастера");ui.add(egui::TextEdit::singleline(&mut self.setup_name).desired_width(350.0));ui.label("Закреплённый цех");ui.add(egui::TextEdit::singleline(&mut self.setup_shop).desired_width(350.0)); }
                if !self.locked {ui.label("Email");ui.add(egui::TextEdit::singleline(&mut self.login_email).hint_text("Введите email").desired_width(350.0));}
                ui.label(if new {"Создайте локальный пароль (не менее 8 символов)"} else {"Пароль локального пространства"});
                let password=ui.add(egui::TextEdit::singleline(&mut self.password).password(!self.show_password).desired_width(350.0).hint_text("Введите пароль"));
                ui.checkbox(&mut self.show_password,"Показать пароль");
                if !self.locked {ui.checkbox(&mut self.remember,"Запомнить меня (сохранить email)");}
                let enter=password.lost_focus() && ui.input(|i|i.key_pressed(egui::Key::Enter));
                if ui.button(if new {"Создать рабочее пространство"} else if self.locked {"Разблокировать"} else {"Войти в локальное пространство"}).clicked() || enter {
                    let valid_email=self.login_email.split_once('@').is_some_and(|(a,b)| !a.is_empty()&&b.contains('.')&&!b.ends_with('.'));
                    if new && (self.setup_name.trim().is_empty()||self.setup_shop.trim().is_empty()) {self.fail("Укажите ФИО и закреплённый цех".into());}
                    else if !self.locked && !valid_email {self.fail("Укажите email с символом @ и точкой в домене".into());}
                    else if new && self.password.chars().count()<8 {self.fail("Локальный пароль должен содержать не менее 8 символов".into());}
                    else {self.auth_busy=true;let password=std::mem::take(&mut self.password);let hash=self.state.settings.local_password_hash.clone();if self.jobs.send(Job::Auth{password,hash}).is_err(){self.auth_busy=false;self.fail("Не удалось запустить проверку пароля".into());}}
                }
                if ui.button("Восстановить пароль").clicked() {self.error=Some("Для восстановления серверного пароля обратитесь к администратору системы. Локальный пароль не передаётся серверу; его восстановление через email недоступно.".into());}
                ui.add_enabled(false,egui::Button::new("Войти на сервер")).on_disabled_hover_text("Адрес и контракт REST API ещё не предоставлены");
            });
            if self.auth_busy {ui.spinner();ui.label("Проверка пароля…");}
            ui.add_space(12.0);ui.small("Локальный пароль блокирует доступ через приложение. Файлы данных не зашифрованы; используйте защиту учётной записи Windows и диска.");
        });
    }
    fn home(&mut self, ui: &mut egui::Ui) {
        let mut open_order = None;
        let mut open_schedule = None;
        let today = Local::now().format("%Y-%m-%d").to_string();
        let now = now_string();
        let shop = &self.state.profile.shop;
        let equipment = self
            .state
            .equipment
            .iter()
            .filter(|e| &e.shop == shop)
            .count();
        let repair = self
            .state
            .equipment
            .iter()
            .filter(|e| &e.shop == shop && e.status == EquipmentStatus::Repair)
            .count();
        let mut active: Vec<_> = self
            .state
            .work_orders
            .iter()
            .filter(|o| &o.shop == shop && o.status.is_active())
            .collect();
        active.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        let overdue = active.iter().filter(|o| o.planned_end < now).count();
        let todays: Vec<_> = self
            .state
            .work_orders
            .iter()
            .filter(|o| &o.shop == shop && o.created_at.starts_with(&today))
            .collect();
        let today_count = todays.len()
            + self
                .state
                .schedules
                .iter()
                .filter(|s| {
                    &s.shop == shop
                        && s.planned_start.starts_with(&today)
                        && !todays.iter().any(|o| o.schedule_id == s.id)
                })
                .count();
        let month = Local::now().format("%Y-%m").to_string();
        let previous = (Local::now().date_naive().with_day(1).unwrap() - chrono::Duration::days(1))
            .format("%Y-%m")
            .to_string();
        let average = |month: &str| {
            let values: Vec<_> = self
                .state
                .work_orders
                .iter()
                .filter(|o| {
                    &o.shop == shop
                        && o.status == WorkOrderStatus::Closed
                        && o.closed_at.starts_with(month)
                })
                .filter_map(|o| calculate_downtime_hours(&o.created_at, &o.closed_at).ok())
                .collect();
            if values.is_empty() {
                None
            } else {
                Some(values.iter().sum::<f64>() / values.len() as f64 / 24.0)
            }
        };
        let mean = average(&month);
        let prev = average(&previous);
        egui::Grid::new("kpi")
            .num_columns(2)
            .min_col_width(270.0)
            .spacing([22.0, 14.0])
            .show(ui, |ui| {
                ui.group(|ui| {
                    ui.label("Оборудование в цехе");
                    ui.heading(equipment.to_string());
                    ui.label(format!("В ремонте: {repair}"));
                });
                ui.group(|ui| {
                    ui.label("Активные заявки");
                    ui.heading(active.len().to_string());
                    ui.label(format!("Просрочено: {overdue}"));
                });
                ui.end_row();
                ui.group(|ui| {
                    ui.label("Заявок на сегодня");
                    ui.heading(today_count.to_string());
                    ui.label("Созданы сегодня и запланированы из ТО");
                });
                ui.group(|ui| {
                    ui.label("Среднее время закрытия в этом месяце");
                    ui.heading(
                        mean.map(|x| format!("{x:.1} дн."))
                            .unwrap_or_else(|| "Нет закрытых заявок".into()),
                    );
                    ui.label(match (mean, prev) {
                        (Some(a), Some(b)) => format!("К прошлому месяцу: {:+.1} дн.", a - b),
                        _ => "Для сравнения нужны данные прошлого месяца".into(),
                    });
                });
                ui.end_row();
            });
        ui.add_space(14.0);
        ui.heading("Активные заявки (до 10)");
        if active.is_empty() {
            ui.label("Здесь появятся заявки после назначения бригады.");
        }
        for order in active.into_iter().take(10) {
            if ui
                .link(format!(
                    "{} · {} · {}",
                    order.number,
                    order.status.label(),
                    order.description
                ))
                .clicked()
            {
                open_order = Some(order.clone());
            }
        }
        ui.separator();
        ui.heading("Ближайшее ТО (до 7)");
        let through = (Local::now() + chrono::Duration::days(7))
            .format("%Y-%m-%d")
            .to_string();
        let mut schedules: Vec<_> = self
            .state
            .schedules
            .iter()
            .filter(|s| {
                &s.shop == shop
                    && s.planned_start.as_str() >= today.as_str()
                    && s.planned_start.get(..10).unwrap_or("") <= through.as_str()
                    && !matches!(
                        s.status,
                        ScheduleStatus::Completed | ScheduleStatus::Cancelled
                    )
            })
            .collect();
        schedules.sort_by_key(|s| s.planned_start.clone());
        if schedules.is_empty() {
            ui.label("Добавьте оборудование и запись в разделе «График ТО».");
        }
        for item in schedules.into_iter().take(7) {
            let text = format!(
                "{} · {} · {}",
                item.planned_start,
                self.equipment_name(&item.equipment_id),
                item.maintenance_type
            );
            if ui.link(text).clicked() {
                open_schedule = Some(item.clone());
            }
        }
        ui.separator();
        ui.small("Показатели рассчитаны по локальным данным. Обновление каждые 60 секунд.");
        if let Some(order) = open_order {
            self.page = Page::Orders;
            self.selected = order.id.clone();
            self.assignment = order.brigade_id.clone();
            self.state.drafts.work_order = order;
            self.changed();
        }
        if let Some(schedule) = open_schedule {
            self.page = Page::Schedule;
            self.selected = schedule.id.clone();
            self.state.drafts.schedule = schedule;
            self.changed();
        }
    }
    fn equipment_name(&self, id: &str) -> String {
        self.state
            .equipment
            .iter()
            .find(|e| e.id == id)
            .map(|e| format!("{} — {}", e.inventory_number, e.name))
            .unwrap_or_else(|| "Не указано".into())
    }
    fn settings(&mut self, ui: &mut egui::Ui) {
        ui.heading("Локальное рабочее пространство");
        ui.label(format!(
            "Мастер: {} · Цех: {}",
            self.state.profile.name, self.state.profile.shop
        ));
        ui.label("Цех закреплён при создании пространства. После интеграции назначение цеха и итоговые права задаёт сервер.");
        ui.horizontal(|ui| {
            ui.label("Блокировка при бездействии, секунд:");
            if ui
                .add(egui::DragValue::new(&mut self.state.settings.idle_seconds).range(15..=86400))
                .changed()
            {
                self.changed();
            }
            if ui.button("Проверочная конфигурация: 15 секунд").clicked()
            {
                self.state.settings.idle_seconds = 15;
                self.success("Таймер блокировки: 15 секунд");
            }
        });
        ui.label(format!("Локальные данные: {}", self.root.display()));
        if ui.button("Открыть папку данных").clicked() {
            open_path(&self.root);
        }
        ui.separator();
        ui.heading("Подключение сервера");
        ui.label("REST API не подключён. Серверная авторизация, общие остатки, итоговые права и получение результатов бригады пока недоступны.");
        ui.label("Локальные записи сохраняются отдельно и не отправятся автоматически при появлении API.");
        ui.label("Прямого подключения к PostgreSQL нет.");
        if ui.button("Заблокировать сейчас").clicked() {
            self.locked = true;
            self.password.zeroize();
        }
    }
    fn dialogs(&mut self, ctx: &egui::Context) {
        if let Some(error) = self.error.clone() {
            egui::Modal::new(egui::Id::new("error_modal")).show(ctx, |ui| {
                ui.set_max_width(500.0);
                ui.heading("Сообщение");
                ui.label(error);
                ui.label("Исправьте указанные данные и повторите действие.");
                if self.save_error && ui.button("Повторить сохранение").clicked()
                {
                    self.save();
                    self.error = None;
                }
                if ui.button("Закрыть").clicked() {
                    self.error = None;
                }
            });
        }
        if !self.authenticated || self.locked {
            self.confirm = None;
            self.toast = None;
        }
        if let Some((id, kind)) = self.confirm.clone() {
            egui::Modal::new(egui::Id::new("confirmation_modal")).show(ctx, |ui| {
                ui.heading("Подтверждение");
                ui.label(format!(
                    "{}?",
                    if kind == "equipment" {
                        "Удалить выбранное оборудование"
                    } else if kind == "schedule" {
                        "Удалить выбранную запись ТО"
                    } else {
                        "Отменить выбранную заявку"
                    }
                ));
                ui.horizontal(|ui| {
                    if ui.button("Подтвердить").clicked() {
                        let now = now_string();
                        let applied = self.transact(
                            |s| match kind.as_str() {
                                "equipment" => s.delete_equipment(&id),
                                "schedule" => s.delete_schedule(&id),
                                _ => s.cancel_work_order(&id, &now),
                            },
                            "Операция сохранена локально",
                        );
                        if applied {
                            match kind.as_str() {
                                "equipment" => self.state.drafts.equipment = Equipment::default(),
                                "schedule" => self.state.drafts.schedule = Schedule::default(),
                                _ => self.reload_order(&id),
                            }
                            self.changed();
                        }
                        self.confirm = None;
                        self.selected.clear();
                    }
                    if ui.button("Назад").clicked() {
                        self.confirm = None;
                    }
                });
            });
        }
        if let Some((at, text)) = &self.toast {
            if at.elapsed() < Duration::from_millis(2800) {
                egui::Area::new(egui::Id::new("toast"))
                    .anchor(egui::Align2::RIGHT_BOTTOM, [-18.0, -35.0])
                    .show(ctx, |ui| {
                        egui::Frame::popup(ui.style()).show(ui, |ui| {
                            ui.label(text);
                        });
                    });
            } else {
                self.toast = None;
            }
        }
    }
}

impl ToirApp {
    fn render(&mut self, ctx: &egui::Context) {
        self.events();
        if ctx.input(|i| i.viewport().close_requested())
            && (self.revision > self.saved_revision
                || self.auth_busy
                || self.export_busy
                || self.save_error)
        {
            ctx.send_viewport_cmd(egui::ViewportCommand::CancelClose);
            self.close_after_save = true;
            self.save();
        }
        if self.close_after_save
            && !self.save_error
            && self.revision == self.saved_revision
            && !self.auth_busy
            && !self.export_busy
        {
            self.close_after_save = false;
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
        }
        ctx.request_repaint_after(Duration::from_millis(100));
        if let Some(fatal) = &self.fatal {
            egui::CentralPanel::default().show(ctx,|ui|{ui.heading("Не удалось открыть рабочее пространство");ui.label(fatal);ui.label(format!("Папка: {}",self.root.display()));ui.label("Закройте другую копию приложения. При повреждении данных сохраните исходные файлы и восстановите state.backup.json вручную. После исправления перезапустите приложение.");});
            return;
        }
        if self.authenticated && !self.locked {
            if ctx.input(|i| !i.events.is_empty()) {
                self.last_input = Instant::now();
            }
            if self.last_input.elapsed().as_secs() >= self.state.settings.idle_seconds.max(15) {
                self.locked = true;
                self.password.zeroize();
            }
        }
        if self.last_refresh.elapsed() >= Duration::from_secs(60) {
            self.last_refresh = Instant::now();
        }
        if self
            .dirty_since
            .is_some_and(|t| t.elapsed() > Duration::from_millis(700))
        {
            self.save();
        }
        if !self.authenticated || self.locked {
            egui::CentralPanel::default().show(ctx, |ui| self.login(ui));
            self.dialogs(ctx);
            return;
        }
        egui::TopBottomPanel::top("header").show(ctx, |ui| {
            ui.horizontal_wrapped(|ui| {
                ui.strong("ТОиР-Проф");
                ui.separator();
                ui.label(format!(
                    "{} · Мастер цеха · {}",
                    self.state.profile.name, self.state.profile.shop
                ));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.button("Выйти").clicked() {
                        self.save();
                        self.authenticated = false;
                        self.password.zeroize();
                    }
                    if ui.button("Блокировка").clicked() {
                        self.locked = true;
                        self.password.zeroize();
                    }
                });
            });
        });
        egui::SidePanel::left("navigation")
            .default_width(155.0)
            .resizable(true)
            .show(ctx, |ui| {
                for page in Page::ALL {
                    if ui
                        .selectable_label(self.page == page, page.label())
                        .clicked()
                    {
                        self.page = page;
                        self.selected.clear();
                        self.validation.clear();
                    }
                }
                ui.separator();
                ui.small("Локальные данные");
                ui.small("REST API ожидается");
            });
        egui::TopBottomPanel::bottom("status").show(ctx, |ui| {
            ui.horizontal_wrapped(|ui| {
                if self.save_error {
                    ui.colored_label(Color32::DARK_RED, "Ошибка сохранения");
                    if ui.button("Повторить сохранение").clicked() {
                        self.save();
                    }
                } else if self.revision > self.saved_revision {
                    ui.spinner();
                    ui.label("Сохранение локально…");
                } else {
                    ui.label("Сохранено локально");
                }
                ui.separator();
                ui.label("Серверу не отправлено · Автоотправка отключена");
            });
        });
        egui::CentralPanel::default().show(ctx, |ui| {
            ui.small(format!("Главная / {}", self.page.label()));
            ui.heading(self.page.label());
            ui.separator();
            egui::ScrollArea::both()
                .id_salt("main_scroll")
                .show(ui, |ui| match self.page {
                    Page::Home => self.home(ui),
                    Page::Equipment => self.equipment(ui),
                    Page::Orders => self.orders(ui),
                    Page::Schedule => self.schedule(ui),
                    Page::Materials => self.materials(ui),
                    Page::Brigades => self.brigades(ui),
                    Page::Reports => self.reports(ui),
                    Page::Settings => self.settings(ui),
                });
        });
        self.dialogs(ctx);
    }
}
impl eframe::App for ToirApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.render(ctx);
    }
}
impl Drop for ToirApp {
    fn drop(&mut self) {
        self.password.zeroize();
        if self.fatal.is_none() && self.revision > self.saved_revision {
            let _ = self.jobs.send(Job::Save(self.revision, self.state.clone()));
        }
        let _ = self.jobs.send(Job::Quit);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
fn log_error(root: &PathBuf, code: &str) {
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(root.join("errors.log"))
    {
        let _ = writeln!(f, "{} {code}", now_string());
    }
}
fn open_path(path: &std::path::Path) {
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer.exe").arg(path).spawn();
    }
}

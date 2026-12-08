use super::*;

fn field(ui: &mut egui::Ui, label: &str, value: &mut String) -> bool {
    ui.label(label);
    let changed = ui
        .add(egui::TextEdit::singleline(value).desired_width(320.0))
        .changed();
    ui.end_row();
    changed
}
fn choose<T: Copy + PartialEq>(
    ui: &mut egui::Ui,
    id: &str,
    label: &str,
    value: &mut T,
    options: &[(T, String)],
) -> bool {
    ui.label(label);
    let mut changed = false;
    let selected = options
        .iter()
        .find(|(v, _)| v == value)
        .map(|(_, s)| s.as_str())
        .unwrap_or("Выберите");
    egui::ComboBox::from_id_salt(id)
        .selected_text(selected)
        .width(320.0)
        .show_ui(ui, |ui| {
            for (v, s) in options {
                changed |= ui.selectable_value(value, *v, s).changed();
            }
        });
    ui.end_row();
    changed
}
fn reference(
    ui: &mut egui::Ui,
    id: &str,
    label: &str,
    value: &mut String,
    options: &[(String, String)],
) -> bool {
    ui.label(label);
    let mut changed = false;
    let selected = options
        .iter()
        .find(|(v, _)| v == value)
        .map(|(_, s)| s.as_str())
        .unwrap_or("Не выбрано");
    egui::ComboBox::from_id_salt(id)
        .selected_text(selected)
        .width(320.0)
        .show_ui(ui, |ui| {
            changed |= ui
                .selectable_value(value, String::new(), "Не выбрано")
                .changed();
            for (v, s) in options {
                changed |= ui.selectable_value(value, v.clone(), s).changed();
            }
        });
    ui.end_row();
    changed
}
fn validation(ui: &mut egui::Ui, errors: &[FieldError], name: &str) {
    if let Some(e) = errors.iter().find(|e| e.field == name) {
        ui.label("");
        ui.colored_label(Color32::DARK_RED, &e.message);
        ui.end_row();
    }
}
fn history(ui: &mut egui::Ui, entries: &[HistoryEntry]) {
    egui::CollapsingHeader::new("История изменений")
        .default_open(false)
        .show(ui, |ui| {
            for e in entries.iter().rev() {
                ui.label(format!("{} · {}", e.at, e.message));
            }
            if entries.is_empty() {
                ui.label("История пока пуста");
            }
        });
}

impl ToirApp {
    pub(super) fn equipment(&mut self, ui: &mut egui::Ui) {
        let rows = self
            .state
            .equipment
            .iter()
            .filter(|e| e.shop == self.state.profile.shop)
            .map(|e| {
                (
                    e.id.clone(),
                    vec![
                        e.inventory_number.clone(),
                        e.name.clone(),
                        e.model.clone(),
                        e.status.label().into(),
                        e.location.clone(),
                        e.manufacturer.clone(),
                    ],
                    None,
                )
            })
            .collect();
        let filters: Vec<_> = EquipmentStatus::all().iter().map(|s| s.label()).collect();
        if let Some(id) = table(
            ui,
            "equipment_table",
            &[
                "Инв. номер",
                "Наименование",
                "Модель",
                "Статус",
                "Место",
                "Производитель",
            ],
            rows,
            &mut self.views[0],
            &self.selected,
            &filters,
        ) {
            self.selected = id.clone();
            if let Some(e) = self.state.equipment.iter().find(|e| e.id == id) {
                self.state.drafts.equipment = e.clone();
                self.changed();
            }
        }
        ui.separator();
        ui.horizontal(|ui| {
            ui.heading("Карточка оборудования");
            if ui.button("Добавить оборудование").clicked() {
                self.selected.clear();
                self.state.drafts.equipment = Equipment::default();
                self.changed();
            }
        });
        let mut changed = false;
        egui::Grid::new("equipment_form")
            .num_columns(2)
            .show(ui, |ui| {
                let e = &mut self.state.drafts.equipment;
                ui.label("Инвентарный номер *");
                changed |= ui
                    .add_enabled(
                        e.id.is_empty(),
                        egui::TextEdit::singleline(&mut e.inventory_number).desired_width(320.0),
                    )
                    .changed();
                ui.end_row();
                changed |= field(ui, "Наименование *", &mut e.name);
                changed |= field(ui, "Модель", &mut e.model);
                changed |= field(ui, "Заводской номер", &mut e.serial_number);
                changed |= field(ui, "Дата ввода (ГГГГ-ММ-ДД)", &mut e.commissioned_date);
                changed |= field(ui, "Дата начала работы", &mut e.started_date);
                changed |= field(ui, "Гарантия до", &mut e.warranty_date);
                changed |= field(ui, "Производитель", &mut e.manufacturer);
                changed |= field(ui, "Местоположение", &mut e.location);
                let options: Vec<_> = EquipmentStatus::all()
                    .iter()
                    .map(|s| (*s, s.label().into()))
                    .collect();
                changed |= choose(ui, "eq_status", "Статус", &mut e.status, &options);
                ui.label("Цех");
                ui.label(&self.state.profile.shop);
                ui.end_row();
            });
        if changed {
            self.changed();
        }
        ui.horizontal(|ui| {
            if ui.button("Сохранить оборудование").clicked() {
                let e = self.state.drafts.equipment.clone();
                if self.transact(|s| s.save_equipment(e), "Оборудование сохранено локально")
                {
                    self.state.drafts.equipment = Equipment::default();
                    self.selected.clear();
                    self.changed();
                }
            }
            if ui
                .add_enabled(
                    !self.state.drafts.equipment.id.is_empty(),
                    egui::Button::new("Удалить…"),
                )
                .clicked()
            {
                self.confirm = Some((self.state.drafts.equipment.id.clone(), "equipment".into()));
            }
        });
        let id = self.state.drafts.equipment.id.clone();
        if let Some(e) = self.state.equipment.iter().find(|e| e.id == id) {
            history(ui, &e.history);
            ui.collapsing("История заявок и ТО", |ui| {
                for o in self
                    .state
                    .work_orders
                    .iter()
                    .filter(|o| o.equipment_id == id)
                {
                    ui.label(format!(
                        "{} · {} · {}",
                        o.number,
                        o.status.label(),
                        o.description
                    ));
                }
                for s in self.state.schedules.iter().filter(|s| s.equipment_id == id) {
                    ui.label(format!(
                        "{} · {} · {}",
                        s.planned_start,
                        s.maintenance_type,
                        s.status.label()
                    ));
                }
            });
        }
    }
    pub(super) fn orders(&mut self, ui: &mut egui::Ui) {
        let now = now_string();
        let rows = self
            .state
            .work_orders
            .iter()
            .filter(|o| o.shop == self.state.profile.shop)
            .map(|o| {
                (
                    o.id.clone(),
                    vec![
                        o.number.clone(),
                        self.equipment_name(&o.equipment_id),
                        o.kind.label().into(),
                        o.priority.label().into(),
                        o.status.label().into(),
                        o.planned_start.clone(),
                        o.planned_end.clone(),
                    ],
                    if o.status.is_active() && o.planned_end < now {
                        Some(Color32::DARK_RED)
                    } else {
                        None
                    },
                )
            })
            .collect();
        let filters: Vec<_> = WorkOrderStatus::all()
            .iter()
            .map(|s| s.label())
            .chain(WorkOrderType::all().iter().map(|s| s.label()))
            .chain(Priority::all().iter().map(|s| s.label()))
            .collect();
        if let Some(id) = table(
            ui,
            "order_table",
            &[
                "Номер",
                "Оборудование",
                "Тип",
                "Приоритет",
                "Статус",
                "Начало",
                "Окончание",
            ],
            rows,
            &mut self.views[1],
            &self.selected,
            &filters,
        ) {
            self.selected = id.clone();
            if let Some(o) = self.state.work_orders.iter().find(|o| o.id == id) {
                self.state.drafts.work_order = o.clone();
                self.assignment = o.brigade_id.clone();
                self.validation.clear();
                self.changed();
            }
        }
        ui.separator();
        ui.horizontal(|ui| {
            ui.heading("Карточка заявки");
            if ui.button("Создать заявку").clicked() {
                self.selected.clear();
                self.state.drafts.work_order = WorkOrder::default();
                self.validation.clear();
                self.changed();
            }
        });
        let options: Vec<_> = self
            .state
            .equipment
            .iter()
            .filter(|e| e.shop == self.state.profile.shop && e.status != EquipmentStatus::Retired)
            .map(|e| (e.id.clone(), format!("{} — {}", e.inventory_number, e.name)))
            .collect();
        let mut changed = false;
        let errors = self.validation.clone();
        egui::Grid::new("order_form").num_columns(2).show(ui, |ui| {
            let o = &mut self.state.drafts.work_order;
            changed |= reference(
                ui,
                "order_equipment",
                "Оборудование *",
                &mut o.equipment_id,
                &options,
            );
            validation(ui, &errors, "equipment_id");
            let kinds: Vec<_> = WorkOrderType::all()
                .iter()
                .map(|s| (*s, s.label().into()))
                .collect();
            changed |= choose(ui, "order_kind", "Тип *", &mut o.kind, &kinds);
            let priorities: Vec<_> = Priority::all()
                .iter()
                .map(|s| (*s, s.label().into()))
                .collect();
            changed |= choose(
                ui,
                "order_priority",
                "Приоритет *",
                &mut o.priority,
                &priorities,
            );
            ui.label("Описание * (до 500 символов)");
            changed |= ui
                .add(
                    egui::TextEdit::multiline(&mut o.description)
                        .desired_width(420.0)
                        .desired_rows(3),
                )
                .changed();
            ui.end_row();
            validation(ui, &errors, "description");
            changed |= field(ui, "Причина аварии * для аварийной", &mut o.cause);
            validation(ui, &errors, "cause");
            changed |= field(ui, "Плановое начало *", &mut o.planned_start);
            validation(ui, &errors, "planned_start");
            changed |= field(ui, "Плановое окончание *", &mut o.planned_end);
            validation(ui, &errors, "planned_end");
            ui.label("Формат дат");
            ui.label("ГГГГ-ММ-ДД ЧЧ:ММ");
            ui.end_row();
            ui.label("Статус");
            ui.label(o.status.label());
            ui.end_row();
        });
        if changed {
            self.changed();
        }
        if ui.button("Сохранить заявку").clicked() {
            let o = self.state.drafts.work_order.clone();
            let validation_date = self
                .state
                .work_orders
                .iter()
                .find(|v| v.id == o.id)
                .map(validation_baseline)
                .unwrap_or(&now);
            self.validation = validate_work_order(&o, validation_date);
            if self.validation.is_empty()
                && self.transact(|s| s.save_work_order(o, &now), "Заявка сохранена локально")
            {
                self.state.drafts.work_order = WorkOrder::default();
                self.selected.clear();
                self.changed();
            }
        }
        let id = self.state.drafts.work_order.id.clone();
        if let Some(order) = self.state.work_orders.iter().find(|o| o.id == id).cloned() {
            ui.separator();
            ui.strong(format!("{} · {}", order.number, order.status.label()));
            let brigades: Vec<_> = self
                .state
                .brigades
                .iter()
                .filter(|b| b.shop == self.state.profile.shop)
                .map(|b| {
                    (
                        b.id.clone(),
                        format!(
                            "{} ({})",
                            b.name,
                            if b.available {
                                "доступна"
                            } else {
                                "недоступна"
                            }
                        ),
                    )
                })
                .collect();
            egui::Grid::new("assign").num_columns(2).show(ui, |ui| {
                reference(
                    ui,
                    "assign_brigade",
                    "Бригада",
                    &mut self.assignment,
                    &brigades,
                );
            });
            ui.horizontal(|ui| {
                if ui
                    .add_enabled(
                        matches!(
                            order.status,
                            WorkOrderStatus::Created | WorkOrderStatus::Assigned
                        ),
                        egui::Button::new("Назначить бригаду"),
                    )
                    .clicked()
                {
                    let brigade = self.assignment.clone();
                    let candidate = self.state.drafts.work_order.clone();
                    if self.transact(
                        |s| {
                            s.save_work_order(candidate, &now)?;
                            s.assign_brigade(&id, &brigade, &now)
                        },
                        "Назначение сохранено локально",
                    ) {
                        self.reload_order(&id);
                    }
                }
                if ui
                    .add_enabled(
                        order.status == WorkOrderStatus::Completed,
                        egui::Button::new("Принять работу и закрыть"),
                    )
                    .clicked()
                {
                    if self.transact(
                        |s| s.close_work_order(&id, &now),
                        "Работа принята. Заявка закрыта локально",
                    ) {
                        self.reload_order(&id);
                    }
                }
                if ui
                    .add_enabled(
                        !matches!(
                            order.status,
                            WorkOrderStatus::Completed
                                | WorkOrderStatus::Closed
                                | WorkOrderStatus::Cancelled
                        ),
                        egui::Button::new("Отменить заявку…"),
                    )
                    .clicked()
                {
                    self.confirm = Some((id.clone(), "order".into()));
                }
            });
            if !matches!(
                order.status,
                WorkOrderStatus::Completed | WorkOrderStatus::Closed
            ) {
                ui.small("Начало и завершение работ фиксирует бригада. Получение её результата станет доступно через REST API.");
            }
            ui.label(format!(
                "Фактические работы: {} — {}",
                order.actual_start, order.actual_end
            ));
            ui.label(format!(
                "Отчёт бригады: {}",
                if order.report.is_empty() {
                    "Ещё не получен"
                } else {
                    &order.report
                }
            ));
            ui.collapsing("Расход материалов", |ui| {
                if order.consumption.is_empty() {
                    ui.label("Списаний нет");
                }
                for c in &order.consumption {
                    ui.label(format!(
                        "{} · {} {} · {:.2} ₽",
                        c.material_name,
                        c.quantity,
                        c.unit,
                        c.quantity * c.price_kopecks as f64 / 100.0
                    ));
                }
            });
            history(ui, &order.history);
        }
    }
    pub(super) fn reload_order(&mut self, id: &str) {
        if let Some(order) = self.state.work_orders.iter().find(|o| o.id == id) {
            self.state.drafts.work_order = order.clone();
            self.changed();
        }
    }
    pub(super) fn schedule(&mut self, ui: &mut egui::Ui) {
        self.calendar(ui);
        ui.separator();
        ui.horizontal_wrapped(|ui| {
            ui.label("Период с");
            ui.add(
                egui::TextEdit::singleline(&mut self.views[2].date_from)
                    .hint_text("ГГГГ-ММ-ДД")
                    .desired_width(100.0),
            );
            ui.label("по");
            ui.add(
                egui::TextEdit::singleline(&mut self.views[2].date_to)
                    .hint_text("ГГГГ-ММ-ДД")
                    .desired_width(100.0),
            );
            ui.checkbox(&mut self.views[2].only_overdue, "Просрочено");
        });
        let now = now_string();
        let near = (Local::now() + chrono::Duration::days(3))
            .format("%Y-%m-%d %H:%M")
            .to_string();
        let rows = self
            .state
            .schedules
            .iter()
            .filter(|s| s.shop == self.state.profile.shop)
            .filter(|s| {
                let date = s.planned_start.get(..10).unwrap_or("");
                (self.views[2].date_from.is_empty() || date >= self.views[2].date_from.as_str())
                    && (self.views[2].date_to.is_empty() || date <= self.views[2].date_to.as_str())
                    && (!self.views[2].only_overdue
                        || (s.planned_end < now
                            && !matches!(
                                s.status,
                                ScheduleStatus::Completed | ScheduleStatus::Cancelled
                            )))
            })
            .map(|s| {
                (
                    s.id.clone(),
                    vec![
                        self.equipment_name(&s.equipment_id),
                        s.maintenance_type.clone(),
                        s.planned_start.clone(),
                        s.planned_end.clone(),
                        s.status.label().into(),
                        s.interval_days.to_string(),
                    ],
                    if matches!(
                        s.status,
                        ScheduleStatus::Completed | ScheduleStatus::Cancelled
                    ) {
                        None
                    } else if s.planned_end < now {
                        Some(Color32::DARK_RED)
                    } else if s.planned_start <= near {
                        Some(Color32::from_rgb(150, 100, 0))
                    } else {
                        None
                    },
                )
            })
            .collect();
        let mut filters: Vec<_> = ScheduleStatus::all().iter().map(|s| s.label()).collect();
        let types: Vec<_> = self
            .state
            .schedules
            .iter()
            .map(|s| s.maintenance_type.as_str())
            .collect();
        filters.extend(types);
        if let Some(id) = table(
            ui,
            "schedule_table",
            &[
                "Оборудование",
                "Вид ТО",
                "Начало",
                "Окончание",
                "Статус",
                "Период, дни",
            ],
            rows,
            &mut self.views[2],
            &self.selected,
            &filters,
        ) {
            self.selected = id.clone();
            if let Some(s) = self.state.schedules.iter().find(|s| s.id == id) {
                self.state.drafts.schedule = s.clone();
                self.changed();
            }
        }
        ui.small("Красным выделено просроченное ТО, жёлтым — ближайшие три дня. Поиск принимает даты и часть названия.");
        ui.separator();
        ui.horizontal(|ui| {
            ui.heading("Запись графика ТО");
            if ui.button("Добавить запись ТО").clicked() {
                self.selected.clear();
                self.state.drafts.schedule = Schedule::default();
                self.changed();
            }
        });
        let equipment: Vec<_> = self
            .state
            .equipment
            .iter()
            .filter(|e| e.shop == self.state.profile.shop && e.status != EquipmentStatus::Retired)
            .map(|e| (e.id.clone(), format!("{} — {}", e.inventory_number, e.name)))
            .collect();
        let brigades: Vec<_> = self
            .state
            .brigades
            .iter()
            .filter(|b| b.shop == self.state.profile.shop)
            .map(|b| (b.id.clone(), b.name.clone()))
            .collect();
        let mut changed = false;
        egui::Grid::new("schedule_form")
            .num_columns(2)
            .show(ui, |ui| {
                let s = &mut self.state.drafts.schedule;
                changed |= reference(
                    ui,
                    "schedule_equipment",
                    "Оборудование *",
                    &mut s.equipment_id,
                    &equipment,
                );
                changed |= field(ui, "Вид ТО *", &mut s.maintenance_type);
                changed |= field(ui, "Плановое начало *", &mut s.planned_start);
                changed |= field(ui, "Плановое окончание *", &mut s.planned_end);
                changed |= reference(
                    ui,
                    "schedule_brigade",
                    "Предпочтительная бригада",
                    &mut s.brigade_id,
                    &brigades,
                );
                ui.label("Повтор через дней (0 — без повтора)");
                changed |= ui
                    .add(egui::DragValue::new(&mut s.interval_days).range(0..=36500))
                    .changed();
                ui.end_row();
                ui.label("Формат дат");
                ui.label("ГГГГ-ММ-ДД ЧЧ:ММ");
                ui.end_row();
            });
        if changed {
            self.changed();
        }
        ui.horizontal(|ui| {
            if ui.button("Сохранить запись ТО").clicked() {
                let s = self.state.drafts.schedule.clone();
                if self.transact(
                    |state| state.save_schedule(s, &now),
                    "Запись ТО сохранена локально",
                ) {
                    self.state.drafts.schedule = Schedule::default();
                    self.selected.clear();
                    self.changed();
                }
            }
            let id = self.state.drafts.schedule.id.clone();
            if ui
                .add_enabled(!id.is_empty(), egui::Button::new("Создать плановую заявку"))
                .clicked()
            {
                let mut created = String::new();
                let preferred_brigade = self.state.drafts.schedule.brigade_id.clone();
                if self.transact(
                    |s| {
                        created = s.create_from_schedule(&id, &now)?;
                        Ok(())
                    },
                    "Плановая заявка создана локально",
                ) {
                    self.page = Page::Orders;
                    self.selected = created.clone();
                    self.reload_order(&created);
                    self.assignment = preferred_brigade;
                }
            }
            if ui
                .add_enabled(!id.is_empty(), egui::Button::new("Удалить запись ТО…"))
                .clicked()
            {
                self.confirm = Some((id, "schedule".into()));
            }
        });
    }
    fn calendar(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            if ui.button("← месяц").clicked() && self.calendar_month.year() > 1900 {
                self.calendar_month = (self.calendar_month - chrono::Duration::days(1))
                    .with_day(1)
                    .unwrap();
            }
            ui.strong(self.calendar_month.format("%m.%Y").to_string());
            if ui.button("месяц →").clicked() && self.calendar_month.year() < 2200 {
                self.calendar_month = (self.calendar_month + chrono::Duration::days(32))
                    .with_day(1)
                    .unwrap();
            }
            if ui.button("Все даты").clicked() {
                self.views[2].search.clear();
            }
            if ui.button("Сегодня").clicked() {
                self.calendar_month = Local::now().date_naive().with_day(1).unwrap();
                self.views[2].search = Local::now().format("%Y-%m-%d").to_string();
                self.views[2].page = 0;
            }
            if ui.button("Обновить").clicked() {
                self.last_refresh = Instant::now();
            }
        });
        let offset = self.calendar_month.weekday().num_days_from_monday();
        let next = (self.calendar_month + chrono::Duration::days(32))
            .with_day(1)
            .unwrap();
        let days = (next - self.calendar_month).num_days() as u32;
        let today = Local::now().date_naive();
        egui::Grid::new("calendar")
            .spacing([12.0, 5.0])
            .show(ui, |ui| {
                for name in ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] {
                    ui.strong(name);
                }
                ui.end_row();
                for cell in 0..(days + offset).div_ceil(7) * 7 {
                    let day = cell as i32 - offset as i32 + 1;
                    if day < 1 || day > days as i32 {
                        ui.label("");
                    } else {
                        let date = self.calendar_month.with_day(day as u32).unwrap();
                        let date_text = date.to_string();
                        let count = self
                            .state
                            .schedules
                            .iter()
                            .filter(|s| {
                                s.shop == self.state.profile.shop
                                    && s.planned_start.starts_with(&date_text)
                                    && !matches!(
                                        s.status,
                                        ScheduleStatus::Cancelled | ScheduleStatus::Completed
                                    )
                            })
                            .count();
                        let mut text = RichText::new(if count > 0 {
                            format!("{day} ({count})")
                        } else {
                            day.to_string()
                        });
                        if date == today {
                            text = text.strong();
                        }
                        if date < today && count > 0 {
                            text = text.color(Color32::DARK_RED);
                        }
                        if ui
                            .add(egui::Button::new(text).min_size(egui::vec2(64.0, 26.0)))
                            .clicked()
                        {
                            self.views[2].search = date_text;
                            self.views[2].page = 0;
                        }
                    }
                    if cell % 7 == 6 {
                        ui.end_row();
                    }
                }
            });
    }
    pub(super) fn materials(&mut self, ui: &mut egui::Ui) {
        let rows = self
            .state
            .materials
            .iter()
            .filter(|m| m.shop == self.state.profile.shop)
            .map(|m| {
                (
                    m.id.clone(),
                    vec![
                        m.name.clone(),
                        m.unit.clone(),
                        format!("{:.3}", m.quantity),
                        format!("{:.2}", m.price_kopecks as f64 / 100.0),
                    ],
                    if m.quantity == 0.0 {
                        Some(Color32::DARK_RED)
                    } else {
                        None
                    },
                )
            })
            .collect();
        if let Some(id) = table(
            ui,
            "materials_table",
            &["Материал", "Ед.", "Остаток", "Цена, ₽"],
            rows,
            &mut self.views[3],
            &self.selected,
            &[],
        ) {
            self.selected = id.clone();
            self.consume_material = id.clone();
            if let Some(m) = self.state.materials.iter().find(|m| m.id == id) {
                self.state.drafts.material = m.clone();
                self.changed();
            }
        }
        ui.separator();
        ui.horizontal(|ui| {
            ui.heading("Материал");
            if ui.button("Добавить материал").clicked() {
                self.state.drafts.material = Material::default();
                self.selected.clear();
                self.changed();
            }
        });
        let mut changed = false;
        egui::Grid::new("material_form")
            .num_columns(2)
            .show(ui, |ui| {
                let m = &mut self.state.drafts.material;
                changed |= field(ui, "Наименование *", &mut m.name);
                changed |= field(ui, "Единица измерения *", &mut m.unit);
                ui.label("Локальный остаток");
                changed |= ui
                    .add(egui::DragValue::new(&mut m.quantity).speed(0.1))
                    .changed();
                ui.end_row();
                ui.label("Цена за единицу, копейки");
                changed |= ui.add(egui::DragValue::new(&mut m.price_kopecks)).changed();
                ui.end_row();
            });
        if changed {
            self.changed();
        }
        if ui.button("Сохранить материал").clicked() {
            let m = self.state.drafts.material.clone();
            if self.transact(|s| s.save_material(m), "Материал сохранён локально")
            {
                self.state.drafts.material = Material::default();
                self.changed();
            }
        }
        ui.separator();
        ui.heading("Списание по заявке");
        ui.label("Остаток и расход заявки изменяются одной локальной операцией. Общий склад станет доступен через API.");
        let orders: Vec<_> = self
            .state
            .work_orders
            .iter()
            .filter(|o| {
                o.shop == self.state.profile.shop
                    && !matches!(
                        o.status,
                        WorkOrderStatus::Closed | WorkOrderStatus::Cancelled
                    )
            })
            .map(|o| (o.id.clone(), format!("{} — {}", o.number, o.description)))
            .collect();
        let materials: Vec<_> = self
            .state
            .materials
            .iter()
            .filter(|m| m.shop == self.state.profile.shop)
            .map(|m| {
                (
                    m.id.clone(),
                    format!("{} ({} {})", m.name, m.quantity, m.unit),
                )
            })
            .collect();
        let before = (
            self.consume_order.clone(),
            self.consume_material.clone(),
            self.consume_quantity,
        );
        egui::Grid::new("consumption_form")
            .num_columns(2)
            .show(ui, |ui| {
                reference(
                    ui,
                    "consume_order",
                    "Заявка *",
                    &mut self.consume_order,
                    &orders,
                );
                reference(
                    ui,
                    "consume_material",
                    "Материал *",
                    &mut self.consume_material,
                    &materials,
                );
                ui.label("Количество *");
                ui.add(egui::DragValue::new(&mut self.consume_quantity).speed(0.1));
                ui.end_row();
            });
        if before
            != (
                self.consume_order.clone(),
                self.consume_material.clone(),
                self.consume_quantity,
            )
        {
            self.state.drafts.consumption_order = self.consume_order.clone();
            self.state.drafts.consumption_material = self.consume_material.clone();
            self.state.drafts.consumption_quantity = self.consume_quantity;
            self.changed();
        }
        if ui.button("Списать материал").clicked() {
            let order = self.consume_order.clone();
            let material = self.consume_material.clone();
            let quantity = self.consume_quantity;
            let now = now_string();
            if self.transact(
                |s| s.consume_material(&order, &material, quantity, &now),
                "Материал списан локально",
            ) {}
        }
        ui.collapsing("История расхода", |ui| {
            for o in self
                .state
                .work_orders
                .iter()
                .filter(|o| o.shop == self.state.profile.shop)
            {
                for c in &o.consumption {
                    ui.label(format!(
                        "{} · {} · {} · {} {}",
                        c.at, o.number, c.material_name, c.quantity, c.unit
                    ));
                }
            }
        });
    }
    pub(super) fn brigades(&mut self, ui: &mut egui::Ui) {
        let rows = self
            .state
            .brigades
            .iter()
            .filter(|b| b.shop == self.state.profile.shop)
            .map(|b| {
                let load = self
                    .state
                    .work_orders
                    .iter()
                    .filter(|o| o.brigade_id == b.id && o.status.is_active())
                    .count();
                (
                    b.id.clone(),
                    vec![
                        b.name.clone(),
                        b.specialization.clone(),
                        if b.available {
                            "Доступна".into()
                        } else {
                            "Недоступна".into()
                        },
                        load.to_string(),
                    ],
                    None,
                )
            })
            .collect();
        if let Some(id) = table(
            ui,
            "brigades_table",
            &["Бригада", "Специализация", "Доступность", "Активных заявок"],
            rows,
            &mut self.views[4],
            &self.selected,
            &["Доступна", "Недоступна"],
        ) {
            self.selected = id.clone();
            if let Some(b) = self.state.brigades.iter().find(|b| b.id == id) {
                self.state.drafts.brigade = b.clone();
                self.changed();
            }
        }
        ui.separator();
        ui.horizontal(|ui| {
            ui.heading("Бригада");
            if ui.button("Добавить бригаду").clicked() {
                self.state.drafts.brigade = Brigade {
                    available: true,
                    ..Default::default()
                };
                self.selected.clear();
                self.changed();
            }
        });
        let mut changed = false;
        egui::Grid::new("brigade_form")
            .num_columns(2)
            .show(ui, |ui| {
                let b = &mut self.state.drafts.brigade;
                changed |= field(ui, "Название *", &mut b.name);
                changed |= field(ui, "Специализация", &mut b.specialization);
                ui.label("Доступность");
                changed |= ui
                    .checkbox(&mut b.available, "Доступна для назначения")
                    .changed();
                ui.end_row();
            });
        if changed {
            self.changed();
        }
        if ui.button("Сохранить бригаду").clicked() {
            let b = self.state.drafts.brigade.clone();
            if self.transact(|s| s.save_brigade(b), "Бригада сохранена локально")
            {
                self.state.drafts.brigade = Brigade::default();
                self.changed();
            }
        }
        ui.collapsing("Загрузка выбранной бригады", |ui| {
            for o in self.state.work_orders.iter().filter(|o| {
                o.brigade_id == self.state.drafts.brigade.id
                    && !o.brigade_id.is_empty()
                    && o.status.is_active()
            }) {
                ui.label(format!(
                    "{} · {} — {} · {}",
                    o.number,
                    o.planned_start,
                    o.planned_end,
                    o.status.label()
                ));
            }
        });
        ui.small("При назначении проверяются доступность и пересечение интервалов. Итоговую проверку после интеграции выполняет сервер.");
    }
    pub(super) fn reports(&mut self, ui: &mut egui::Ui) {
        let mut changed = false;
        ui.add_enabled_ui(!self.export_busy, |ui| {
            egui::Grid::new("report_form")
                .num_columns(2)
                .show(ui, |ui| {
                    let kinds: Vec<_> = ReportKind::ALL
                        .into_iter()
                        .map(|k| (k, k.label().into()))
                        .collect();
                    changed |= choose(
                        ui,
                        "report_kind",
                        "Тип отчёта",
                        &mut self.report_kind,
                        &kinds,
                    );
                    changed |= field(ui, "Период с (ГГГГ-ММ-ДД)", &mut self.report_start);
                    changed |= field(ui, "По включительно", &mut self.report_end);
                });
        });
        if changed {
            self.state.settings.report_type = self.report_kind.label().into();
            self.state.settings.report_start = self.report_start.clone();
            self.state.settings.report_end = self.report_end.clone();
            self.preview = None;
            self.changed();
        }
        if ui
            .add_enabled(
                !self.export_busy,
                egui::Button::new("Сформировать предпросмотр"),
            )
            .clicked()
        {
            self.export_busy = true;
            if self
                .jobs
                .send(Job::Preview {
                    state: self.state.clone(),
                    kind: self.report_kind,
                    start: self.report_start.clone(),
                    end: self.report_end.clone(),
                })
                .is_err()
            {
                self.export_busy = false;
                self.fail("Не удалось запустить формирование отчёта".into());
            }
        }
        if self.export_busy {
            ui.spinner();
            ui.label("Формирование отчёта… Окно доступно для работы.");
        }
        if let Some(report) = self.preview.clone() {
            ui.separator();
            ui.heading(&report.title);
            ui.label(&report.summary);
            let rows = report
                .rows
                .iter()
                .enumerate()
                .map(|(i, c)| (i.to_string(), c.clone(), None))
                .collect();
            let headers: Vec<_> = report.headers.iter().map(String::as_str).collect();
            table(
                ui,
                "report_preview",
                &headers,
                rows,
                &mut self.views[5],
                "",
                &[],
            );
            if self.report_kind == ReportKind::Downtime {
                let mut totals = std::collections::BTreeMap::<String, f64>::new();
                for row in &report.rows {
                    if let (Some(name), Some(hours)) =
                        (row.get(1), row.get(4).and_then(|s| s.parse::<f64>().ok()))
                    {
                        *totals.entry(name.clone()).or_default() += hours;
                    }
                }
                let max = totals.values().copied().fold(0.0, f64::max).max(1.0);
                ui.strong("Простои по оборудованию, часы");
                for (name, hours) in totals {
                    ui.label(name);
                    ui.add(
                        egui::ProgressBar::new((hours / max) as f32).text(format!("{hours:.2} ч")),
                    );
                }
            }
            if self.report_kind == ReportKind::MaintenanceSchedule {
                let total = report.rows.len().max(1);
                let complete = report
                    .rows
                    .iter()
                    .filter(|r| {
                        r.get(4)
                            .is_some_and(|v| v == ScheduleStatus::Completed.label())
                    })
                    .count();
                ui.add(
                    egui::ProgressBar::new(complete as f32 / total as f32).text(format!(
                        "Выполнено {complete} из {} записей ТО",
                        report.rows.len()
                    )),
                );
            }
            ui.separator();
            ui.label("Полный путь для сохранения нового файла отчёта");
            ui.add(egui::TextEdit::singleline(&mut self.export_path).desired_width(650.0));
            ui.horizontal(|ui| {
                for (pdf, label, extension) in [
                    (false, "Сохранить Excel", "xlsx"),
                    (true, "Сохранить PDF", "pdf"),
                ] {
                    if ui
                        .add_enabled(!self.export_busy, egui::Button::new(label))
                        .clicked()
                    {
                        let path = PathBuf::from(&self.export_path).with_extension(extension);
                        self.export_path = path.to_string_lossy().into_owned();
                        if path.exists() {
                            self.error = Some(
                                "Файл уже существует. Укажите новое имя для сохранения отчёта."
                                    .into(),
                            );
                        } else {
                            self.export_busy = true;
                            if self
                                .jobs
                                .send(Job::Export {
                                    report: report.clone(),
                                    path,
                                    pdf,
                                })
                                .is_err()
                            {
                                self.export_busy = false;
                                self.fail("Не удалось запустить экспорт".into());
                            }
                        }
                    }
                }
                if ui.button("Открыть папку отчётов").clicked() {
                    if let Some(parent) = PathBuf::from(&self.export_path).parent() {
                        open_path(parent);
                    }
                }
            });
        }
        ui.separator();
        ui.small("Сводные отчёты по предприятию недоступны до подключения сервера. Локальный отчёт содержит только фактические записи закреплённого цеха.");
    }
}

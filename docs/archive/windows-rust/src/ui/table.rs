use eframe::egui::{self, Color32};

pub struct TableView {
    pub date_from: String,
    pub date_to: String,
    pub only_overdue: bool,
    pub search: String,
    pub filter: String,
    pub size: usize,
    pub page: usize,
    pub sort: usize,
    pub descending: bool,
}
impl Default for TableView {
    fn default() -> Self {
        Self {
            date_from: String::new(),
            date_to: String::new(),
            only_overdue: false,
            search: String::new(),
            filter: String::new(),
            size: 25,
            page: 0,
            sort: 0,
            descending: false,
        }
    }
}
pub type Row = (String, Vec<String>, Option<Color32>);
pub fn table(
    ui: &mut egui::Ui,
    id: &str,
    headers: &[&str],
    mut rows: Vec<Row>,
    view: &mut TableView,
    selected: &str,
    filters: &[&str],
) -> Option<String> {
    ui.horizontal_wrapped(|ui| {
        ui.label("Поиск:");
        if ui
            .add(egui::TextEdit::singleline(&mut view.search).desired_width(210.0))
            .changed()
        {
            view.page = 0;
        }
        if !filters.is_empty() {
            ui.label("Фильтр:");
            egui::ComboBox::from_id_salt((id, "filter"))
                .selected_text(if view.filter.is_empty() {
                    "Все"
                } else {
                    &view.filter
                })
                .show_ui(ui, |ui| {
                    if ui
                        .selectable_value(&mut view.filter, String::new(), "Все")
                        .changed()
                    {
                        view.page = 0;
                    }
                    for value in filters {
                        if ui
                            .selectable_value(&mut view.filter, (*value).into(), *value)
                            .changed()
                        {
                            view.page = 0;
                        }
                    }
                });
        }
        ui.label("На странице:");
        egui::ComboBox::from_id_salt((id, "size"))
            .selected_text(view.size.to_string())
            .show_ui(ui, |ui| {
                for n in [25, 50, 100] {
                    if ui
                        .selectable_value(&mut view.size, n, n.to_string())
                        .changed()
                    {
                        view.page = 0;
                    }
                }
            });
    });
    let query = view.search.to_lowercase();
    rows.retain(|(_, cells, _)| {
        cells.iter().any(|s| s.to_lowercase().contains(&query))
            && (view.filter.is_empty() || cells.iter().any(|s| s == &view.filter))
    });
    rows.sort_by(|a, b| {
        let left = a.1.get(view.sort).map(String::as_str).unwrap_or_default();
        let right = b.1.get(view.sort).map(String::as_str).unwrap_or_default();
        let ord = match (left.parse::<f64>(), right.parse::<f64>()) {
            (Ok(l), Ok(r)) => l.total_cmp(&r),
            _ => left.to_lowercase().cmp(&right.to_lowercase()),
        };
        if view.descending { ord.reverse() } else { ord }
    });
    let count = rows.len();
    let pages = count.div_ceil(view.size).max(1);
    view.page = view.page.min(pages - 1);
    let mut clicked = None;
    egui::ScrollArea::horizontal()
        .id_salt((id, "scroll"))
        .show(ui, |ui| {
            egui::Grid::new(id)
                .striped(true)
                .spacing([14.0, 6.0])
                .show(ui, |ui| {
                    for (i, title) in headers.iter().enumerate() {
                        let arrow = if i == view.sort {
                            if view.descending { " ↓" } else { " ↑" }
                        } else {
                            ""
                        };
                        if ui.button(format!("{title}{arrow}")).clicked() {
                            if i == view.sort {
                                view.descending = !view.descending;
                            } else {
                                view.sort = i;
                                view.descending = false;
                            }
                        }
                    }
                    ui.end_row();
                    for (id, cells, color) in
                        rows.into_iter().skip(view.page * view.size).take(view.size)
                    {
                        for cell in cells {
                            let text = if let Some(color) = color {
                                egui::RichText::new(cell).color(color)
                            } else {
                                egui::RichText::new(cell)
                            };
                            if ui.selectable_label(id == selected, text).clicked() {
                                clicked = Some(id.clone());
                            }
                        }
                        ui.end_row();
                    }
                });
        });
    if count == 0 {
        ui.label("Записей нет. Добавьте первую запись или измените фильтр.");
    }
    ui.horizontal(|ui| {
        if ui
            .add_enabled(view.page > 0, egui::Button::new("Назад"))
            .clicked()
        {
            view.page -= 1;
        }
        ui.label(format!(
            "Страница {} из {} · Записей: {count}",
            view.page + 1,
            pages
        ));
        if ui
            .add_enabled(view.page + 1 < pages, egui::Button::new("Вперёд"))
            .clicked()
        {
            view.page += 1;
        }
    });
    clicked
}

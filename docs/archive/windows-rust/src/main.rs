#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod server_ui;

fn main() -> eframe::Result {
    let options = eframe::NativeOptions {
        viewport: eframe::egui::ViewportBuilder::default()
            .with_inner_size([1280.0, 720.0])
            .with_min_inner_size([800.0, 540.0]),
        ..Default::default()
    };
    eframe::run_native(
        "ТОиР-Проф",
        options,
        Box::new(|cc| Ok(Box::new(server_ui::ServerApp::new(cc)))),
    )
}

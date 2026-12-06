use super::*;

fn workspace() -> (tempfile::TempDir, ToirApp) {
    let directory = tempfile::tempdir().unwrap();
    let mut app = ToirApp::load(directory.path().to_path_buf());
    assert!(app.fatal.is_none());
    app.state.profile = Profile {
        name: "Проверочный мастер".into(),
        shop: "Проверочный цех".into(),
    };
    app.authenticated = true;
    (directory, app)
}

#[test]
fn every_screen_renders_at_1366_by_768_with_dpi_scaling() {
    let (_directory, mut app) = workspace();
    let ctx = egui::Context::default();
    for dpi in [1.0_f32, 1.25, 1.5] {
        ctx.set_pixels_per_point(dpi);
        for page in Page::ALL {
            app.page = page;
            let input = egui::RawInput {
                screen_rect: Some(egui::Rect::from_min_size(
                    egui::Pos2::ZERO,
                    egui::vec2(1366.0 / dpi, 768.0 / dpi),
                )),
                ..Default::default()
            };
            let output = ctx.run(input, |ctx| app.render(ctx));
            assert!(!output.shapes.is_empty(), "screen must produce visible UI");
        }
    }
}

#[test]
fn locked_workspace_cannot_execute_confirmation_or_transaction() {
    let (_directory, mut app) = workspace();
    app.locked = true;
    app.confirm = Some(("equipment-id".into(), "equipment".into()));
    let result = app.transact(
        |s| {
            s.profile.name = "Не должно измениться".into();
            Ok(())
        },
        "saved",
    );
    assert!(!result);
    assert_eq!(app.state.profile.name, "Проверочный мастер");
    assert!(app.confirm.is_none());
}

#[test]
fn success_notification_waits_for_storage_acknowledgement() {
    let (_directory, mut app) = workspace();
    app.success("Сохранено локально");
    assert!(app.toast.is_none());
    assert!(app.pending_toast.is_some());
    for _ in 0..100 {
        app.events();
        if app.saved_revision == app.revision {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(app.saved_revision, app.revision);
    assert!(app.toast.is_some());
}

#[test]
fn failed_save_prevents_normal_window_close() {
    let (_directory, mut app) = workspace();
    let (tx, rx) = mpsc::channel();
    app.events = rx;
    app.revision = 2;
    app.saved_revision = 1;
    tx.send(Event::Saved(2, Err("Диск заполнен".into())))
        .unwrap();
    let ctx = egui::Context::default();
    let mut input = egui::RawInput::default();
    input
        .viewports
        .get_mut(&egui::ViewportId::ROOT)
        .unwrap()
        .events
        .push(egui::ViewportEvent::Close);
    let output = ctx.run(input, |ctx| app.render(ctx));
    assert!(app.save_error);
    assert!(
        output.viewport_output[&egui::ViewportId::ROOT]
            .commands
            .iter()
            .any(|c| matches!(c, egui::ViewportCommand::CancelClose))
    );
}

#[test]
fn verification_timeout_locks_workspace_and_clears_pending_confirmation() {
    let (_directory, mut app) = workspace();
    app.state.settings.idle_seconds = 15;
    app.last_input = Instant::now() - Duration::from_secs(16);
    app.confirm = Some(("record".into(), "equipment".into()));
    let ctx = egui::Context::default();
    let _ = ctx.run(egui::RawInput::default(), |ctx| app.render(ctx));
    assert!(app.locked);
    assert!(app.confirm.is_none());
}

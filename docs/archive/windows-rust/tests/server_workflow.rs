//! Explicit opt-in integration check against the isolated real backend.
use serde_json::Value;
use toir_prof::api::Api;

#[test]
#[ignore = "requires TOIR_E2E_FIXTURE and running isolated backend; closes Android-completed fixture order"]
fn master_accepts_android_completed_order_and_exports_report() {
    let path = std::env::var("TOIR_E2E_FIXTURE").expect("TOIR_E2E_FIXTURE is required");
    let fixture: Value = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
    let mut api =
        Api::new(&std::env::var("TOIR_API_URL").unwrap_or("http://127.0.0.1:8000/api/v1".into()))
            .unwrap();
    let user = api
        .login(
            fixture["masterEmail"].as_str().unwrap(),
            fixture["masterPassword"].as_str().unwrap(),
        )
        .unwrap();
    assert_eq!(user["role"], "master");
    let orders = api.list("/work-orders").unwrap();
    let order_id = fixture["orders"][0].as_str().unwrap();
    assert!(orders.iter().any(|o| o["id"] == order_id));
    let path = format!("/work-orders/{order_id}");
    let detail = api.request("GET", &path, None).unwrap();
    assert!(matches!(
        detail["workOrder"]["status"].as_str(),
        Some("completed" | "closed")
    ));
    assert!(
        !detail["workOrder"]["completionReport"]
            .as_str()
            .unwrap()
            .is_empty()
    );
    let photos = api.list(&format!("{path}/photos")).unwrap();
    assert!(
        photos.len() >= 2,
        "Android before/after evidence is required"
    );
    for photo in photos {
        let bytes = api.photo(order_id, photo["id"].as_str().unwrap()).unwrap();
        assert!(image::load_from_memory(&bytes).is_ok());
    }
    if detail["workOrder"]["status"] == "completed" {
        api.request("POST", &format!("{path}/close"), None).unwrap();
    }
    let detail = api.request("GET", &path, None).unwrap();
    assert_eq!(detail["workOrder"]["status"], "closed");
    assert_eq!(detail["equipment"]["status"], "active");
    std::fs::create_dir_all(".test-data").unwrap();
    let root = tempfile::tempdir_in(".test-data").unwrap();
    let today = chrono::Local::now().date_naive();
    for (format, signature) in [
        ("pdf", b"%PDF".as_slice()),
        ("xlsx", b"PK".as_slice()),
        ("csv", b"\xef\xbb\xbf".as_slice()),
    ] {
        let file = root.path().join(format!("report.{format}"));
        api.export(
            "requests",
            format,
            &format!("{}-01-01", today.format("%Y")),
            &today.to_string(),
            &file,
        )
        .unwrap();
        assert!(std::fs::read(file).unwrap().starts_with(signature));
    }
    api.request("POST", "/auth/logout", None).unwrap();
}

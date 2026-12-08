use std::fs;
use toir_prof::domain::State;
use toir_prof::store::{LocalRepository, Repository};

#[test]
fn new_workspace_is_empty_and_roundtrips_after_restart() {
    let directory = tempfile::tempdir().unwrap();
    let repository = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    let mut state = repository.load().unwrap();
    assert_eq!(
        serde_json::to_value(&state).unwrap(),
        serde_json::to_value(State::default()).unwrap()
    );
    assert!(!directory.path().join("state.json").exists());
    state.profile.name = "Мастер проверки".into();
    state.profile.shop = "Цех проверки".into();
    state.drafts.work_order.description = "Незавершённый ввод".into();
    let expected = serde_json::to_value(&state).unwrap();
    repository.save(&state).unwrap();
    drop(repository);

    let reopened = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    assert_eq!(
        serde_json::to_value(reopened.load().unwrap()).unwrap(),
        expected
    );
}

#[test]
fn exclusive_lock_is_released_when_repository_is_dropped() {
    let directory = tempfile::tempdir().unwrap();
    let first = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    assert!(LocalRepository::open(directory.path().to_path_buf()).is_err());
    drop(first);
    assert!(LocalRepository::open(directory.path().to_path_buf()).is_ok());
}

#[test]
fn damaged_primary_is_never_overwritten_by_autosave_or_open() {
    let directory = tempfile::tempdir().unwrap();
    let repository = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    let mut first = State::default();
    first.profile.name = "Первая версия".into();
    repository.save(&first).unwrap();
    let damaged = b"{ broken: confidential-field-content }";
    fs::write(directory.path().join("state.json"), damaged).unwrap();

    assert!(repository.load().is_err());
    assert!(repository.save(&State::default()).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        damaged
    );
    let log = fs::read_to_string(directory.path().join("errors.log")).unwrap();
    assert!(!log.contains("confidential-field-content"));
    drop(repository);
    assert!(LocalRepository::open(directory.path().to_path_buf()).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        damaged
    );
}

#[test]
fn backup_contains_the_previous_valid_snapshot() {
    let directory = tempfile::tempdir().unwrap();
    let repository = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    let mut first = State::default();
    first.profile.name = "Первая версия".into();
    repository.save(&first).unwrap();
    let previous = fs::read(directory.path().join("state.json")).unwrap();

    let mut second = first.clone();
    second.profile.name = "Вторая версия".into();
    repository.save(&second).unwrap();

    assert_eq!(
        fs::read(directory.path().join("state.backup.json")).unwrap(),
        previous
    );
    let _: State = serde_json::from_slice(&previous).unwrap();
    assert_eq!(repository.load().unwrap().profile.name, "Вторая версия");
    assert!(!fs::read_dir(directory.path()).unwrap().any(|entry| {
        entry
            .unwrap()
            .file_name()
            .to_string_lossy()
            .ends_with(".tmp")
    }));
}

#[test]
fn missing_primary_with_backup_requires_explicit_recovery() {
    let directory = tempfile::tempdir().unwrap();
    fs::write(
        directory.path().join("state.backup.json"),
        serde_json::to_vec(&State::default()).unwrap(),
    )
    .unwrap();

    assert!(LocalRepository::open(directory.path().to_path_buf()).is_err());
    assert!(!directory.path().join("state.json").exists());
}

#[test]
fn future_schema_is_preserved_and_cannot_be_downgraded() {
    let directory = tempfile::tempdir().unwrap();
    let mut future = serde_json::to_value(State::default()).unwrap();
    future["schema_version"] = 999.into();
    let bytes = serde_json::to_vec(&future).unwrap();
    fs::write(directory.path().join("state.json"), &bytes).unwrap();

    assert!(LocalRepository::open(directory.path().to_path_buf()).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        bytes
    );
}

#[test]
fn unversioned_json_is_not_silently_interpreted_as_an_empty_workspace() {
    let directory = tempfile::tempdir().unwrap();
    fs::write(directory.path().join("state.json"), b"{}").unwrap();
    assert!(LocalRepository::open(directory.path().to_path_buf()).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        b"{}"
    );
}

#[test]
fn incomplete_versioned_snapshot_is_not_treated_as_an_empty_workspace() {
    let directory = tempfile::tempdir().unwrap();
    let bytes = br#"{"schema_version":1}"#;
    fs::write(directory.path().join("state.json"), bytes).unwrap();
    assert!(LocalRepository::open(directory.path().to_path_buf()).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        bytes
    );
}

#[test]
fn non_finite_quantity_cannot_replace_a_readable_snapshot() {
    let directory = tempfile::tempdir().unwrap();
    let repository = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    repository.save(&State::default()).unwrap();
    let previous = fs::read(directory.path().join("state.json")).unwrap();
    let mut invalid = State::default();
    invalid.drafts.material.quantity = f64::NAN;

    assert!(repository.save(&invalid).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        previous
    );
    assert!(repository.load().is_ok());
}

#[test]
fn failed_backup_preserves_the_primary_and_in_memory_state() {
    let directory = tempfile::tempdir().unwrap();
    let repository = LocalRepository::open(directory.path().to_path_buf()).unwrap();
    let state = State::default();
    repository.save(&state).unwrap();
    let previous = fs::read(directory.path().join("state.json")).unwrap();
    fs::create_dir(directory.path().join("state.backup.json")).unwrap();

    assert!(repository.save(&state).is_err());
    assert_eq!(
        fs::read(directory.path().join("state.json")).unwrap(),
        previous
    );
    assert!(repository.load().is_ok());
}

#[test]
fn repository_boundary_can_be_used_by_a_background_worker() {
    fn assert_send<T: Send>() {}
    assert_send::<LocalRepository>();
    let directory = tempfile::tempdir().unwrap();
    let repository: Box<dyn Repository> =
        Box::new(LocalRepository::open(directory.path().to_path_buf()).unwrap());
    std::thread::spawn(move || repository.save(&repository.load().unwrap()).unwrap())
        .join()
        .unwrap();
}

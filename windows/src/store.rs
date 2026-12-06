//! Durable, isolated storage for the local workspace. No network operations.
use crate::domain::State;
use fs2::FileExt;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

const SCHEMA_VERSION: u32 = 1;

/// The UI depends on this boundary; a future REST implementation must preserve
/// explicit local/server status and must not silently upload existing records.
pub trait Repository: Send {
    fn load(&self) -> Result<State, String>;
    fn save(&self, state: &State) -> Result<(), String>;
}

pub struct LocalRepository {
    root: PathBuf,
    _lock: File,
    operation: Mutex<()>,
}

/// TOIR_DATA_DIR overrides the per-user location, including for isolated checks.
pub fn default_data_dir() -> PathBuf {
    if let Some(path) = std::env::var_os("TOIR_DATA_DIR").filter(|p| !p.is_empty()) {
        return PathBuf::from(path);
    }
    if let Some(path) = std::env::var_os("LOCALAPPDATA") {
        return PathBuf::from(path).join("ToirProf");
    }
    if let Some(path) = std::env::var_os("XDG_DATA_HOME") {
        return PathBuf::from(path).join("ToirProf");
    }
    if let Some(path) = std::env::var_os("USERPROFILE") {
        return PathBuf::from(path).join("AppData/Local/ToirProf");
    }
    if let Some(path) = std::env::var_os("HOME") {
        return PathBuf::from(path).join(".local/share/ToirProf");
    }
    // Refuse to pretend that a temporary directory is durable user storage.
    PathBuf::from("ToirProf-data")
}

impl LocalRepository {
    pub fn open(root: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&root).map_err(|_| {
            "Не удалось создать папку данных. Проверьте путь и права доступа.".to_owned()
        })?;
        let lock = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(root.join("store.lock"))
            .map_err(|_| "Не удалось открыть блокировку папки данных.".to_owned())?;
        FileExt::try_lock_exclusive(&lock).map_err(|_| {
            "Рабочее пространство уже открыто другим экземпляром приложения. Закройте его и повторите запуск.".to_owned()
        })?;
        let repository = Self {
            root,
            _lock: lock,
            operation: Mutex::new(()),
        };
        repository.load()?;
        Ok(repository)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn load(&self) -> Result<State, String> {
        <Self as Repository>::load(self)
    }

    pub fn save(&self, state: &State) -> Result<(), String> {
        <Self as Repository>::save(self, state)
    }

    fn read_current(&self) -> Result<Option<(State, Vec<u8>)>, String> {
        let path = self.root.join("state.json");
        let mut file = match File::open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                if self.root.join("state.backup.json").exists() {
                    self.log("load", "missing_primary_with_backup");
                    return Err("Основной файл данных отсутствует, но есть state.backup.json. Закройте приложение и восстановите копию в state.json. Пустое пространство не создано.".to_owned());
                }
                return Ok(None);
            }
            Err(_) => {
                self.log("load", "open_failed");
                return Err(
                    "Не удалось прочитать state.json. Проверьте права доступа; данные не изменены."
                        .to_owned(),
                );
            }
        };
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes).map_err(|_| {
            self.log("load", "read_failed");
            "Не удалось полностью прочитать state.json. Повторите после проверки диска.".to_owned()
        })?;
        let raw: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| {
            self.log("load", "invalid_json");
            "Файл state.json повреждён или имеет несовместимый формат. Данные сохранены без изменений. Закройте приложение, сохраните повреждённый файл отдельно и проверьте state.backup.json перед восстановлением.".to_owned()
        })?;
        // State has serde defaults for future optional fields. A file without
        // an explicit storage version must not silently become an empty State.
        if raw
            .get("schema_version")
            .and_then(|version| version.as_u64())
            != Some(u64::from(SCHEMA_VERSION))
        {
            self.log("load", "missing_or_unsupported_schema");
            return Err("Отсутствует или не поддерживается версия файла данных. Файл не изменён; проверьте резервную копию или версию приложения.".to_owned());
        }
        if [
            "equipment",
            "work_orders",
            "schedules",
            "materials",
            "brigades",
            "profile",
            "settings",
            "drafts",
        ]
        .iter()
        .any(|key| raw.get(key).is_none())
        {
            self.log("load", "incomplete_snapshot");
            return Err("Файл данных содержит неполный снимок рабочего пространства. Он не изменён; проверьте резервную копию.".to_owned());
        }
        let state: State = serde_json::from_value(raw).map_err(|_| {
            self.log("load", "invalid_state");
            "Структура state.json повреждена. Файл не изменён; сохраните его отдельно и проверьте резервную копию.".to_owned()
        })?;
        self.validate_version(&state)?;
        Ok(Some((state, bytes)))
    }

    fn validate_version(&self, state: &State) -> Result<(), String> {
        if state.schema_version != SCHEMA_VERSION {
            self.log("load", "unsupported_schema");
            return Err("Версия файла данных не поддерживается. Откройте его подходящей версией приложения; файл не изменён.".to_owned());
        }
        Ok(())
    }

    /// Only fixed operation/error identifiers are logged, never field contents,
    /// credentials, serialized state, or unfiltered parser/OS error messages.
    fn log(&self, operation: &str, reason: &str) {
        if let Ok(mut log) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(self.root.join("errors.log"))
        {
            let timestamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            let _ = writeln!(log, "{timestamp} operation={operation} reason={reason}");
        }
    }
}

impl Repository for LocalRepository {
    fn load(&self) -> Result<State, String> {
        let _guard = self.operation.lock().map_err(|_| {
            "Операция хранения была прервана. Перезапустите приложение и проверьте данные."
                .to_owned()
        })?;
        Ok(self
            .read_current()?
            .map(|(state, _)| state)
            .unwrap_or_default())
    }

    fn save(&self, state: &State) -> Result<(), String> {
        let _guard = self.operation.lock().map_err(|_| {
            "Операция хранения была прервана. Перезапустите приложение и проверьте данные."
                .to_owned()
        })?;
        self.validate_version(state)?;
        // Always revalidate the on-disk primary before touching either file.
        // An externally damaged file must never be overwritten by autosave.
        let previous = self.read_current()?;
        let bytes = serde_json::to_vec_pretty(state).map_err(|_| {
            self.log("save", "serialize_failed");
            "Не удалось подготовить данные к сохранению. Введённые данные остаются в окне."
                .to_owned()
        })?;
        // JSON encodes non-finite floats as null. Reject any snapshot that
        // cannot be read back before replacing a known-good primary/backup.
        serde_json::from_slice::<State>(&bytes).map_err(|_| {
            self.log("save", "snapshot_not_roundtrippable");
            "Данные содержат недопустимое числовое значение. Исправьте количество или цену; файл не изменён.".to_owned()
        })?;
        if let Some((_, previous_bytes)) = previous {
            atomic_write(&self.root, "state.backup.json", &previous_bytes).map_err(|_| {
                self.log("save", "backup_failed");
                "Не удалось сохранить резервную копию. Основной файл не изменён; проверьте свободное место и повторите.".to_owned()
            })?;
        }
        atomic_write(&self.root, "state.json", &bytes).map_err(|_| {
            self.log("save", "commit_failed");
            "Не удалось завершить сохранение. Не закрывайте окно: проверьте место на диске и повторите. Предыдущие данные сохранены.".to_owned()
        })?;
        Ok(())
    }
}

struct PendingFile(PathBuf);

impl Drop for PendingFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn atomic_write(root: &Path, name: &str, bytes: &[u8]) -> std::io::Result<()> {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let mut allocated = None;
    for attempt in 0..100 {
        let path = root.join(format!(
            ".{name}.{}.{timestamp}.{attempt}.tmp",
            std::process::id()
        ));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => {
                allocated = Some((PendingFile(path), file));
                break;
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    }
    let (pending, mut file) = allocated.ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::AlreadyExists,
            "temporary_file_collision",
        )
    })?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    replace_file(&pending.0, &root.join(name))?;
    // Persist the directory entry on platforms that support directory fsync.
    #[cfg(unix)]
    File::open(root)?.sync_all()?;
    Ok(())
}

#[cfg(not(windows))]
fn replace_file(source: &Path, destination: &Path) -> std::io::Result<()> {
    fs::rename(source, destination)
}

#[cfg(windows)]
fn replace_file(source: &Path, destination: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MoveFileExW(existing: *const u16, new: *const u16, flags: u32) -> i32;
    }
    let source: Vec<u16> = source.as_os_str().encode_wide().chain(Some(0)).collect();
    let destination: Vec<u16> = destination
        .as_os_str()
        .encode_wide()
        .chain(Some(0))
        .collect();
    // MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH. Both paths are in the
    // same directory, so this is a rename, never a cross-volume copy/delete.
    let result = unsafe { MoveFileExW(source.as_ptr(), destination.as_ptr(), 0x1 | 0x8) };
    if result == 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}

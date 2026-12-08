#![windows_subsystem = "windows"]

use std::{ffi::c_void, path::PathBuf, ptr};

const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{FCA58951-22B6-4FBC-9F15-A9675AF1189B}_is1";
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

#[link(name = "advapi32")]
unsafe extern "system" {
    fn RegGetValueW(
        key: *mut c_void,
        subkey: *const u16,
        value: *const u16,
        flags: u32,
        kind: *mut u32,
        data: *mut c_void,
        size: *mut u32,
    ) -> i32;
}
#[link(name = "user32")]
unsafe extern "system" {
    fn MessageBoxW(window: *mut c_void, text: *const u16, caption: *const u16, flags: u32) -> i32;
}
#[link(name = "shell32")]
unsafe extern "system" {
    fn ShellExecuteW(
        window: *mut c_void,
        operation: *const u16,
        file: *const u16,
        parameters: *const u16,
        directory: *const u16,
        show: i32,
    ) -> isize;
}

fn message(text: &str, error: bool) {
    unsafe {
        MessageBoxW(
            ptr::null_mut(),
            wide(text).as_ptr(),
            wide("Удаление ТОиР-Проф").as_ptr(),
            if error { 0x10 } else { 0x40 },
        );
    }
}

fn installed_folder() -> Option<PathBuf> {
    // Inno Setup устанавливает программу для текущего пользователя.
    let current_user = 0x8000_0001_u32 as i32 as isize as *mut c_void;
    let mut buffer = vec![0u16; 32768];
    let mut size = (buffer.len() * 2) as u32;
    let status = unsafe {
        RegGetValueW(
            current_user,
            wide(KEY).as_ptr(),
            wide("InstallLocation").as_ptr(),
            0x0000_0002,
            ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut size,
        )
    };
    if status != 0 {
        return None;
    }
    let count = buffer.iter().position(|c| *c == 0)?;
    let folder = PathBuf::from(String::from_utf16(&buffer[..count]).ok()?);
    if !folder.is_absolute() {
        return None;
    }
    Some(folder)
}

fn main() {
    if std::env::args_os().skip(1).any(|arg| arg == "--check") {
        std::process::exit(
            if installed_folder().is_some_and(|p| p.join("unins000.exe").is_file()) {
                0
            } else {
                3
            },
        );
    }
    let Some(folder) = installed_folder() else {
        message(
            "ТОиР-Проф не установлен для текущего пользователя. Этот файл запускает штатный мастер удаления установленной программы. Папка с исходниками и переносимая версия не удаляются.",
            false,
        );
        return;
    };
    let remover = folder.join("unins000.exe");
    if !remover.is_file() {
        message(
            "Штатный удалитель не найден. Запустите установщик повторно в ту же папку, затем повторите удаление. Пользовательские данные не изменены.",
            true,
        );
        return;
    }
    // Только фиксированный unins000.exe из зарегистрированной папки установки;
    // не исполняем произвольную командную строку из реестра.
    let result = unsafe {
        ShellExecuteW(
            ptr::null_mut(),
            wide("open").as_ptr(),
            wide(&remover.to_string_lossy()).as_ptr(),
            ptr::null(),
            wide(&folder.to_string_lossy()).as_ptr(),
            1,
        )
    };
    if result <= 32 {
        message(
            "Не удалось запустить удаление. Используйте «Параметры Windows → Приложения → ТОиР-Проф → Удалить».",
            true,
        );
    }
}

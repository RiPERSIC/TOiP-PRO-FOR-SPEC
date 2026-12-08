//! Real camelCase API transport. Secrets are supplied to curl over stdin, never
//! command arguments, disk, or logs. curl.exe is included in supported Windows.
use serde_json::{Value, json};
use std::{
    io::Write,
    process::{Command, Stdio},
};

pub struct Api {
    pub base: String,
    access: String,
    refresh: String,
}
impl Drop for Api {
    fn drop(&mut self) {
        use zeroize::Zeroize;
        self.access.zeroize();
        self.refresh.zeroize();
    }
}
fn quoted(s: &str) -> String {
    format!(
        "\"{}\"",
        s.replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('\n', "\\n")
            .replace('\r', "\\r")
    )
}
impl Api {
    pub fn new(base: &str) -> Result<Self, String> {
        let base = base.trim().trim_end_matches('/');
        if !(base.starts_with("http://") || base.starts_with("https://"))
            || base.chars().any(char::is_whitespace)
            || base.contains(['"', '\\', '@', '#', '?'])
        {
            return Err("Укажите HTTP(S) адрес API, например http://localhost:8000/api/v1".into());
        }
        Ok(Self {
            base: base.into(),
            access: String::new(),
            refresh: String::new(),
        })
    }
    fn transport(
        &self,
        method: &str,
        url: &str,
        body: Option<&Value>,
        bearer: bool,
    ) -> Result<(u16, Vec<u8>), String> {
        let mut config = format!(
            "url = {}\nrequest = {}\nsilent\nshow-error\nmax-time = 30\nconnect-timeout = 8\nwrite-out = \"\\n%{{http_code}}\"\n",
            quoted(url),
            quoted(method)
        );
        if bearer && !self.access.is_empty() {
            config += &format!(
                "header = {}\n",
                quoted(&format!("Authorization: Bearer {}", self.access))
            );
        }
        if let Some(body) = body {
            config += &format!(
                "header = \"Content-Type: application/json\"\ndata = {}\n",
                quoted(&body.to_string())
            );
        }
        let mut command = Command::new(if cfg!(windows) { "curl.exe" } else { "curl" });
        command
            .args(["-q", "--config", "-"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command.spawn().map_err(|_| {
            "Не удалось запустить системный curl. Требуется Windows 10/11 с curl.exe".to_string()
        })?;
        child
            .stdin
            .take()
            .ok_or("Нет stdin транспорта")?
            .write_all(config.as_bytes())
            .map_err(|_| "Ошибка передачи запроса".to_string())?;
        let output = child
            .wait_with_output()
            .map_err(|_| "Ошибка HTTP транспорта".to_string())?;
        if !output.status.success() {
            return Err("Сервер недоступен или соединение прервано. Проверьте адрес и повторите обновление; изменение могло быть принято сервером.".into());
        }
        let split = output
            .stdout
            .iter()
            .rposition(|b| *b == b'\n')
            .ok_or("Нет HTTP статуса")?;
        let status = String::from_utf8_lossy(&output.stdout[split + 1..])
            .parse()
            .map_err(|_| "Некорректный HTTP статус")?;
        Ok((status, output.stdout[..split].to_vec()))
    }
    pub fn request(
        &mut self,
        method: &str,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, String> {
        let url = format!("{}{}", self.base, path);
        let (mut status, mut bytes) = self.transport(method, &url, body.as_ref(), true)?;
        if status == 401 && !self.refresh.is_empty() && !path.starts_with("/auth/") {
            let (code, data) = self.transport(
                "POST",
                &format!("{}/auth/refresh", self.base),
                Some(&json!({"refreshToken": self.refresh})),
                false,
            )?;
            if code != 200 {
                return Err("Сессия истекла. Выйдите и войдите повторно.".into());
            }
            let data: Value = serde_json::from_slice(&data)
                .map_err(|_| "Некорректный ответ обновления сессии")?;
            self.set_tokens(&data["data"])?;
            (status, bytes) = self.transport(method, &url, body.as_ref(), true)?;
        }
        let envelope: Value = serde_json::from_slice(&bytes)
            .map_err(|_| format!("Сервер вернул ответ другого формата (HTTP {status})"))?;
        if !(200..300).contains(&status) || envelope["success"] == false {
            return Err(format!(
                "HTTP {status}: {}",
                envelope["message"].as_str().unwrap_or("Запрос отклонён")
            ));
        }
        Ok(envelope["data"].clone())
    }
    fn set_tokens(&mut self, data: &Value) -> Result<(), String> {
        self.access = data["accessToken"]
            .as_str()
            .ok_or("Нет accessToken")?
            .into();
        self.refresh = data["refreshToken"]
            .as_str()
            .ok_or("Нет refreshToken")?
            .into();
        Ok(())
    }
    pub fn login(&mut self, email: &str, password: &str) -> Result<Value, String> {
        let data = self.request(
            "POST",
            "/auth/login",
            Some(json!({"email":email,"password":password})),
        )?;
        self.set_tokens(&data)?;
        Ok(data["user"].clone())
    }
    pub fn list(&mut self, path: &str) -> Result<Vec<Value>, String> {
        let mut result = Vec::new();
        let mut page = 1;
        loop {
            let data = self.request("GET", &format!("{path}?page={page}&pageSize=200"), None)?;
            if let Some(rows) = data.as_array() {
                return Ok(rows.clone());
            }
            let rows = data["items"].as_array().ok_or("Некорректный список API")?;
            result.extend(rows.iter().cloned());
            if result.len() as u64 >= data["total"].as_u64().ok_or("Нет total списка")? {
                return Ok(result);
            }
            if rows.is_empty() {
                return Err("Список изменился во время чтения. Обновите данные.".into());
            }
            page += 1;
        }
    }
    pub fn photo(&self, order: &str, photo: &str) -> Result<Vec<u8>, String> {
        if [order, photo]
            .iter()
            .any(|s| s.is_empty() || !s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
        {
            return Err("Некорректный ID фотографии".into());
        }
        let (status, bytes) = self.transport(
            "GET",
            &format!("{}/work-orders/{order}/photos/{photo}/file", self.base),
            None,
            true,
        )?;
        if status != 200 {
            return Err(format!("Не удалось получить фото: HTTP {status}"));
        }
        Ok(bytes)
    }
    pub fn export(
        &mut self,
        kind: &str,
        format: &str,
        from: &str,
        to: &str,
        path: &std::path::Path,
    ) -> Result<(), String> {
        let data = self.request(
            "POST",
            "/export/report",
            Some(json!({"type":kind,"format":format,"from":from,"to":to})),
        )?;
        let relative = data["url"].as_str().ok_or("Нет URL экспорта")?;
        let authority_end = self.base.find("://").unwrap() + 3;
        let origin_end = self.base[authority_end..]
            .find('/')
            .map(|n| authority_end + n)
            .unwrap_or(self.base.len());
        if !relative.starts_with('/') || relative.starts_with("//") {
            return Err("Небезопасный адрес экспорта".into());
        }
        let (status, bytes) = self.transport(
            "GET",
            &format!("{}{}", &self.base[..origin_end], relative),
            None,
            false,
        )?;
        if status != 200 {
            return Err(format!("Не удалось скачать отчёт: HTTP {status}"));
        }
        std::fs::write(path, bytes)
            .map_err(|_| "Не удалось сохранить отчёт. Проверьте путь и права.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_injected_addresses() {
        for s in [
            "file:///x",
            "http://x\nheader=x",
            "https://user@host/api",
            "https://x/\"a",
        ] {
            assert!(Api::new(s).is_err());
        }
    }
    #[test]
    fn curl_config_preserves_json_and_quotes() {
        assert_eq!(quoted("a\"\\\n"), "\"a\\\"\\\\\\n\"");
    }
}

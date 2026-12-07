use std::fs;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager};

const STATE_FILE: &str = "state.json";
const BACKUP_FILE: &str = "state.backup.json";

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Returns the saved app state as raw JSON, or None on first run.
/// Falls back to the backup copy if the main file is missing.
#[tauri::command]
fn load_state(app: AppHandle) -> Result<Option<String>, String> {
    let dir = data_dir(&app)?;
    for name in [STATE_FILE, BACKUP_FILE] {
        let path = dir.join(name);
        if path.exists() {
            return fs::read_to_string(path).map(Some).map_err(|e| e.to_string());
        }
    }
    Ok(None)
}

/// Writes state atomically: write to a temp file, keep the previous save as a backup, then swap.
#[tauri::command]
fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    let dir = data_dir(&app)?;
    let path = dir.join(STATE_FILE);
    let tmp = dir.join("state.json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    if path.exists() {
        fs::copy(&path, dir.join(BACKUP_FILE)).map_err(|e| e.to_string())?;
    }
    // std::fs::rename replaces the destination on Windows.
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

// ---------- Stickers ----------
// User images are copied into %APPDATA%\com.timetable.widget\stickers\<id>.<ext> so the
// layout keeps working even if the original file is moved or deleted.

const STICKER_EXTS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "bmp"];
const MAX_STICKER_BYTES: usize = 25 * 1024 * 1024;
/// Unreferenced sticker files are only deleted once they are this old (protects undo and
/// falling back to an older backup state).
const PRUNE_AFTER: Duration = Duration::from_secs(7 * 24 * 60 * 60);

fn stickers_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = data_dir(app)?.join("stickers");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Only plain "<id>.<ext>" names, so a name can never point outside the stickers folder.
fn check_name(name: &str) -> Result<(), String> {
    let (stem, ext) = name.rsplit_once('.').ok_or("bad sticker name")?;
    let stem_ok = !stem.is_empty() && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if stem_ok && STICKER_EXTS.contains(&ext.to_ascii_lowercase().as_str()) {
        Ok(())
    } else {
        Err(format!("bad sticker name: {name}"))
    }
}

/// Saves image bytes sent as the raw request body. The file name comes in the `name` header.
#[tauri::command]
fn save_sticker(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let name = request
        .headers()
        .get("name")
        .and_then(|v| v.to_str().ok())
        .ok_or("missing name header")?
        .to_string();
    check_name(&name)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw image bytes".into());
    };
    if bytes.is_empty() || bytes.len() > MAX_STICKER_BYTES {
        return Err("image is empty or too large".into());
    }
    fs::write(stickers_dir(&app)?.join(&name), bytes).map_err(|e| e.to_string())
}

/// Returns the image bytes; the frontend receives an ArrayBuffer.
#[tauri::command]
fn read_sticker(app: AppHandle, name: String) -> Result<Response, String> {
    check_name(&name)?;
    let bytes = fs::read(stickers_dir(&app)?.join(&name)).map_err(|e| e.to_string())?;
    Ok(Response::new(bytes))
}

/// Deletes sticker files that no saved layout uses any more (and that are old enough).
#[tauri::command]
fn prune_stickers(app: AppHandle, keep: Vec<String>) -> Result<u32, String> {
    let mut removed = 0;
    let now = SystemTime::now();
    for entry in fs::read_dir(stickers_dir(&app)?).map_err(|e| e.to_string())? {
        let Ok(entry) = entry else { continue };
        let name = entry.file_name().to_string_lossy().to_string();
        if keep.contains(&name) || check_name(&name).is_err() {
            continue;
        }
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| now.duration_since(t).ok())
            .is_some_and(|age| age > PRUNE_AFTER);
        if old && fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_state, save_state, save_sticker, read_sticker, prune_stickers])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

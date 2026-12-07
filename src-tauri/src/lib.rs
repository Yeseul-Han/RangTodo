use std::fs;
use std::path::PathBuf;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_state, save_state])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

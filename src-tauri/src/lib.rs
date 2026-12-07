use std::fs;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::WindowEvent;
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

const WINDOW_FLAGS: StateFlags = StateFlags::POSITION.union(StateFlags::SIZE);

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

// ---------- Tray ----------
// The widget's ✕ only hides the window; the tray icon brings it back or quits the app.

/// Installed font family names, from the Windows font registry (machine + per-user installs).
/// Value names look like "Malgun Gothic Bold (TrueType)" or "A & B (TrueType)"; the style words are
/// stripped here, and the frontend drops any name that doesn't actually render.
#[tauri::command]
fn list_fonts() -> Vec<String> {
    let mut names = std::collections::BTreeSet::new();
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        use winreg::RegKey;
        const KEY: &str = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts";
        // Weight/slant words only: "Arial Black" or "Segoe UI Black" are families of their own.
        const STYLES: [&str; 13] = [
            "Bold", "Italic", "Oblique", "Regular", "Light", "Medium", "SemiBold", "Semibold", "Semilight",
            "ExtraBold", "ExtraLight", "Thin", "Demibold",
        ];
        for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            let Ok(key) = RegKey::predef(root).open_subkey(KEY) else { continue };
            for (value, _) in key.enum_values().flatten() {
                let base = value.split(" (").next().unwrap_or(&value);
                for part in base.split(" & ") {
                    let mut words: Vec<&str> = part.split_whitespace().collect();
                    while words.len() > 1 && STYLES.contains(words.last().unwrap()) {
                        words.pop();
                    }
                    let name = words.join(" ");
                    if !name.is_empty() && !name.starts_with('@') {
                        names.insert(name);
                    }
                }
            }
        }
    }
    names.into_iter().collect()
}

/// Windows screen and window-frame calls (GDI, DWM), declared directly to avoid a big dependency.
#[cfg(windows)]
mod screen {
    use core::ffi::c_void;
    type H = *mut c_void;

    #[repr(C)]
    struct BitmapInfo {
        size: u32,
        width: i32,
        height: i32,
        planes: u16,
        bit_count: u16,
        compression: u32,
        size_image: u32,
        x_ppm: i32,
        y_ppm: i32,
        clr_used: u32,
        clr_important: u32,
        colors: [u32; 4],
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDC(hwnd: H) -> H;
        fn ReleaseDC(hwnd: H, dc: H) -> i32;
    }
    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn CreateCompatibleDC(dc: H) -> H;
        fn CreateCompatibleBitmap(dc: H, w: i32, h: i32) -> H;
        fn SelectObject(dc: H, obj: H) -> H;
        fn SetStretchBltMode(dc: H, mode: i32) -> i32;
        fn SetBrushOrgEx(dc: H, x: i32, y: i32, old: *mut c_void) -> i32;
        fn StretchBlt(dst: H, x: i32, y: i32, w: i32, h: i32, src: H, sx: i32, sy: i32, sw: i32, sh: i32, rop: u32) -> i32;
        fn GetDIBits(dc: H, bmp: H, start: u32, lines: u32, bits: *mut c_void, info: *mut BitmapInfo, usage: u32) -> i32;
        fn DeleteObject(obj: H) -> i32;
        fn DeleteDC(dc: H) -> i32;
    }
    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmSetWindowAttribute(hwnd: H, attr: u32, value: *const c_void, size: u32) -> i32;
    }

    /// Windows 11 rounds every window's corners. The widget draws its own corners (theme 모서리 slider),
    /// so the window stays square; on Windows 10 the call just fails.
    pub fn square_corners(hwnd: H) {
        const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
        let no_round: u32 = 1; // DWMWCP_DONOTROUND
        unsafe {
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &no_round as *const u32 as *const c_void, 4);
        }
    }

    /// The screen inside a rectangle (physical px), shrunk to w×h by averaging. RGB rows, top to bottom.
    pub fn sample(x: i32, y: i32, sw: i32, sh: i32, w: i32, h: i32) -> Option<Vec<u8>> {
        unsafe {
            let screen = GetDC(std::ptr::null_mut());
            if screen.is_null() {
                return None;
            }
            let mem = CreateCompatibleDC(screen);
            let bmp = CreateCompatibleBitmap(screen, w, h);
            let old = SelectObject(mem, bmp);
            SetStretchBltMode(mem, 4); // HALFTONE: average the pixels instead of picking some
            SetBrushOrgEx(mem, 0, 0, std::ptr::null_mut());
            // SRCCOPY | CAPTUREBLT (include layered windows)
            let ok = StretchBlt(mem, 0, 0, w, h, screen, x, y, sw, sh, 0x00CC_0020 | 0x4000_0000);
            SelectObject(mem, old); // GetDIBits wants the bitmap out of the DC
            let mut info = BitmapInfo {
                size: 40,
                width: w,
                height: -h, // top-down rows
                planes: 1,
                bit_count: 32,
                compression: 0,
                size_image: 0,
                x_ppm: 0,
                y_ppm: 0,
                clr_used: 0,
                clr_important: 0,
                colors: [0; 4],
            };
            let mut buf = vec![0u8; (w * h * 4) as usize];
            let lines = if ok != 0 {
                GetDIBits(screen, bmp, 0, h as u32, buf.as_mut_ptr() as *mut c_void, &mut info, 0)
            } else {
                0
            };
            DeleteObject(bmp);
            DeleteDC(mem);
            ReleaseDC(std::ptr::null_mut(), screen);
            if lines == 0 {
                return None;
            }
            Some(buf.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0]]).collect())
        }
    }
}

/// What is on screen where the widget is (desktop or windows behind it, plus the widget's own see-through
/// sheet), shrunk to 48×30: [w, h, r, g, b, …]. The page averages it to pick a readable text color.
/// Nothing is stored; empty while the window is hidden.
#[tauri::command]
fn sample_behind(window: tauri::WebviewWindow) -> Result<Response, String> {
    #[cfg(windows)]
    {
        const W: i32 = 48;
        const H: i32 = 30;
        if !window.is_visible().unwrap_or(false) || window.is_minimized().unwrap_or(true) {
            return Ok(Response::new(Vec::<u8>::new()));
        }
        let pos = window.outer_position().map_err(|e| e.to_string())?;
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let Some(rgb) = screen::sample(pos.x, pos.y, size.width as i32, size.height as i32, W, H) else {
            return Ok(Response::new(Vec::<u8>::new()));
        };
        let mut out = vec![W as u8, H as u8];
        out.extend(rgb);
        Ok(Response::new(out))
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Ok(Response::new(Vec::<u8>::new()))
    }
}

/// ✕ in the top bar (after the page asked "정말 종료할까요?"): quit like the tray's 종료.
#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "시간표 열기", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("TimeTable")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// The plugin saves on a clean exit only. The widget is usually never "closed" (✕ hides it, and
/// Windows may end it at shutdown), so also save shortly after every move or resize.
fn save_window_on_change(app: &tauri::App) {
    let Some(window) = app.get_webview_window("main") else { return };
    let handle = app.handle().clone();
    let latest = Arc::new(AtomicU64::new(0));
    window.on_window_event(move |event| {
        if !matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
            return;
        }
        let n = latest.fetch_add(1, Ordering::SeqCst) + 1;
        let (handle, latest) = (handle.clone(), latest.clone());
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(600));
            if latest.load(Ordering::SeqCst) == n {
                // Save on the main thread. From this thread it deadlocks: save_window_state holds the
                // plugin's cache lock while asking the main thread for the window size, and the main
                // thread may be in the plugin's own Resized handler waiting for that same lock
                // → the window freezes ("Not Responding") while being resized.
                let h = handle.clone();
                let _ = handle.run_on_main_thread(move || {
                    let _ = h.save_window_state(WINDOW_FLAGS);
                });
            }
        });
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Remembers where the widget sits and how big it is (saved on close, restored on start).
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(WINDOW_FLAGS)
                .build(),
        )
        // "윈도우 켤 때 같이 실행" in the settings panel.
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            build_tray(app)?;
            save_window_on_change(app);
            #[cfg(windows)]
            if let Some(w) = app.get_webview_window("main") {
                // The OS shadow comes with a 1px frame line (seen as a stray line along the top) and a square
                // outline that doesn't match rounded CSS corners. The widget needs neither.
                let _ = w.set_shadow(false);
                if let Ok(hwnd) = w.hwnd() {
                    screen::square_corners(hwnd.0 as _);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![load_state, save_state, save_sticker, read_sticker, prune_stickers, list_fonts, sample_behind, quit_app])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

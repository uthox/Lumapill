mod apps_monitor;
mod clipboard;
mod config;
mod icons;
mod lyrics;
mod media;
mod net;
mod ocr;
mod shell;
mod spectrum;
mod state;
mod system;
mod timeline;
mod weather;
mod window;

use crate::{
    config::Config,
    media::{MediaCommand, MediaState},
    state::{announce_visibility, lock, AppState, HitRect},
};
use serde::Serialize;
use std::{path::PathBuf, sync::atomic::Ordering, time::SystemTime};
use tauri::{AppHandle, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

const REPOSITORY: &str = "https://github.com/Fuwni/dynamic-island-windows";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    config: Config,
    media: Option<MediaState>,
    art: Option<String>,
    apps: Vec<apps_monitor::ActiveApp>,
    hidden: bool,
    failed_hotkeys: Vec<String>,
    version: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveResult {
    config: Config,
    failed_hotkeys: Option<Vec<String>>,
}

/// Everything the UI needs on start (events sent before it was listening are lost).
#[tauri::command]
fn get_snapshot(app: AppHandle, state: State<'_, AppState>) -> Snapshot {
    let failed_hotkeys = shell::register_hotkeys(&app);
    Snapshot {
        config: lock(&state.config).clone(),
        media: lock(&state.media).clone(),
        art: lock(&state.art).clone(),
        apps: lock(&state.active_apps).clone(),
        hidden: state.is_hidden(),
        failed_hotkeys,
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[tauri::command]
fn save_config(app: AppHandle, state: State<'_, AppState>, config: Config) -> SaveResult {
    let config = config.sanitize();
    let old = std::mem::replace(&mut *lock(&state.config), config.clone());
    config.save();
    let hotkeys_changed = old.hotkeys != config.hotkeys;
    let failed_hotkeys = hotkeys_changed.then(|| shell::register_hotkeys(&app));
    if hotkeys_changed || old.language != config.language {
        shell::refresh_tray(&app, &config);
    }
    if old.position != config.position {
        window::place(&app);
    }
    if old.hide_in_fullscreen != config.hide_in_fullscreen {
        announce_visibility(&app);
    }
    SaveResult { config, failed_hotkeys }
}

#[tauri::command]
fn reset_appearance(app: AppHandle) -> Config {
    shell::reset_position_and_theme(&app)
}

#[tauri::command]
fn set_hit_rects(state: State<'_, AppState>, rects: Vec<HitRect>) {
    *lock(&state.hit_rects) = rects;
}

/// While a hotkey is being recorded the current bindings must reach the page, not fire.
#[tauri::command]
fn suspend_hotkeys(app: AppHandle, suspended: bool) -> Vec<String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    if suspended {
        let _ = app.global_shortcut().unregister_all();
        Vec::new()
    } else {
        shell::register_hotkeys(&app)
    }
}

#[tauri::command]
fn start_drag(app: AppHandle, state: State<'_, AppState>) {
    state.dragging.store(true, Ordering::Relaxed);
    *lock(&state.moved) = Some(std::time::Instant::now());
    if let Some(w) = window::main_window(&app) {
        let _ = w.start_dragging();
    }
}

#[tauri::command]
fn media_control(app: AppHandle, action: String, value: Option<f64>) {
    let command = match action.as_str() {
        "toggle" => MediaCommand::Toggle,
        "next" => MediaCommand::Next,
        "previous" => MediaCommand::Previous,
        "seek" => MediaCommand::Seek(value.unwrap_or(0.0)),
        _ => return,
    };
    media::send(&app, command);
}

#[tauri::command]
async fn get_lyrics(artist: String, title: String, duration: f64) -> Result<lyrics::Lyrics, String> {
    blocking(move || lyrics::fetch(&artist, &title, duration)).await
}

#[tauri::command]
async fn get_weather(city: String, language: String) -> Result<weather::Weather, String> {
    blocking(move || weather::fetch(&city, &language)).await
}

#[tauri::command]
async fn capture(app: AppHandle, ocr: bool) -> Result<String, String> {
    blocking(move || ocr::capture(&app, ocr)).await
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn app_icon(state: State<'_, AppState>, id: String) -> Option<String> {
    // only programs the monitor found can be asked about, never an arbitrary path
    let path = lock(&state.active_apps).iter().find(|a| a.id == id)?.exe.clone()?;
    icons::exe_icon(&path)
}

#[tauri::command]
fn set_stats(state: State<'_, AppState>, on: bool) {
    state.stats_wanted.store(on, Ordering::Relaxed);
}

#[tauri::command]
fn set_spectrum(state: State<'_, AppState>, on: bool) {
    state.spectrum_wanted.store(on, Ordering::Relaxed);
}

#[tauri::command]
fn set_volume(app: AppHandle, level: f32) {
    system::set_volume(&app, level);
}

#[tauri::command]
fn clipboard_list(state: State<'_, AppState>, query: String) -> Vec<clipboard::Preview> {
    lock(&state.clipboard).list(&query)
}

#[tauri::command]
fn clipboard_copy(state: State<'_, AppState>, id: u64) -> Result<(), String> {
    let text = lock(&state.clipboard).text(id).ok_or("gone")?;
    clipboard::write(text)
}

#[tauri::command]
fn clipboard_clear(state: State<'_, AppState>) {
    lock(&state.clipboard).clear();
}

/// Lets the user choose a picture and copies it into the media folder.
#[tauri::command]
async fn pick_image(app: AppHandle, slot: String) -> Result<Option<String>, String> {
    if !["icon", "background", "avatar"].contains(&slot.as_str()) {
        return Err("bad-slot".into());
    }
    let picked = app
        .dialog()
        .file()
        .add_filter("Images", &["png", "jpg", "jpeg", "gif", "webp", "svg"])
        .blocking_pick_file();
    let Some(source) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    let size = std::fs::metadata(&source).map_err(|e| e.to_string())?.len();
    if size > 15 * 1024 * 1024 {
        return Err("too-big".into());
    }
    let extension = source.extension().and_then(|e| e.to_str()).unwrap_or("png").to_lowercase();
    let stamp = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let folder = config::media_dir();
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let target = folder.join(format!("{slot}-{stamp}.{extension}"));
    std::fs::copy(&source, &target).map_err(|e| e.to_string())?;
    Ok(Some(target.to_string_lossy().into_owned()))
}

/// The small picture shown under the cursor while a shelf file is dragged out.
#[tauri::command]
fn drag_preview() -> Result<String, String> {
    let path = config::data_dir().join("drag.png");
    if !path.exists() {
        std::fs::create_dir_all(config::data_dir()).map_err(|e| e.to_string())?;
        std::fs::write(&path, include_bytes!("../icons/drag.png")).map_err(|e| e.to_string())?;
    }
    Ok(path.to_string_lossy().into_owned())
}

fn explorer(argument: std::ffi::OsString) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("explorer.exe")
        .raw_arg(argument)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Shows a shelf file in Explorer (never runs it).
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    if !path.exists() {
        return Err("missing".into());
    }
    let mut argument = std::ffi::OsString::from("/select,\"");
    argument.push(&path);
    argument.push("\"");
    explorer(argument)
}

#[tauri::command]
fn open_repository() -> Result<(), String> {
    explorer(REPOSITORY.into())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            // a second launch just brings the island back
            app.state::<AppState>().user_hidden.store(false, Ordering::Relaxed);
            announce_visibility(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AppState::new(Config::load()))
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            save_config,
            reset_appearance,
            set_hit_rects,
            suspend_hotkeys,
            start_drag,
            media_control,
            get_lyrics,
            get_weather,
            capture,
            app_icon,
            set_stats,
            set_spectrum,
            set_volume,
            clipboard_list,
            clipboard_copy,
            clipboard_clear,
            pick_image,
            drag_preview,
            reveal_path,
            open_repository,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            window::place(&handle);
            if let Some(w) = window::main_window(&handle) {
                // start click-through; the cursor engine takes over once the UI reports its shape
                let _ = w.set_ignore_cursor_events(true);
                let _ = w.show();
            }
            shell::create_tray(&handle)?;
            window::start_cursor_engine(handle.clone());
            media::start(handle.clone());
            spectrum::start(handle.clone());
            system::start(handle.clone());
            apps_monitor::start(handle.clone());
            clipboard::start(handle);
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Moved(position) => window::remember_drag(window.app_handle(), position.x, position.y),
            WindowEvent::ScaleFactorChanged { .. } => window::place(window.app_handle()),
            // Alt+F4 hides the island; "Exit" lives in the tray menu
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                shell::toggle_hidden(window.app_handle());
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("failed to start Dynamic Island");
}

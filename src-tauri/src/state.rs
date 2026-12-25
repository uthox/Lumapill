//! State shared by the background threads and the commands.

use crate::{apps_monitor::ActiveApp, clipboard::ClipStore, config::Config, media::MediaState};
use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc::Sender,
    Mutex, MutexGuard,
};
use tauri::{AppHandle, Emitter, Manager};

/// A clickable area of the island, in CSS pixels relative to the window.
#[derive(Deserialize, Clone, Copy, Debug)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl HitRect {
    pub fn contains(&self, x: f64, y: f64, pad: f64) -> bool {
        x >= self.x - pad && x <= self.x + self.w + pad && y >= self.y - pad && y <= self.y + self.h + pad
    }
}

pub struct AppState {
    pub config: Mutex<Config>,
    pub hit_rects: Mutex<Vec<HitRect>>,
    /// hidden by the hotkey or the tray
    pub user_hidden: AtomicBool,
    /// a full-screen game or presentation is running
    pub fullscreen: AtomicBool,
    /// hidden while the screen snip is open
    pub capturing: AtomicBool,
    /// the window is being moved with Shift + drag
    pub dragging: AtomicBool,
    pub moved: Mutex<Option<std::time::Instant>>,
    pub stats_wanted: AtomicBool,
    pub spectrum_wanted: AtomicBool,
    pub media: Mutex<Option<MediaState>>,
    /// cover of the current track as a data URL
    pub art: Mutex<Option<String>>,
    pub media_tx: Mutex<Option<Sender<crate::media::Message>>>,
    pub volume_tx: Mutex<Option<Sender<f32>>>,
    pub active_apps: Mutex<Vec<ActiveApp>>,
    pub clipboard: Mutex<ClipStore>,
}

/// A panic in one background thread must not take the whole island down with a poisoned lock.
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl AppState {
    pub fn new(config: Config) -> Self {
        Self {
            config: Mutex::new(config),
            hit_rects: Mutex::new(Vec::new()),
            user_hidden: AtomicBool::new(false),
            fullscreen: AtomicBool::new(false),
            capturing: AtomicBool::new(false),
            dragging: AtomicBool::new(false),
            moved: Mutex::new(None),
            stats_wanted: AtomicBool::new(false),
            spectrum_wanted: AtomicBool::new(false),
            media: Mutex::new(None),
            art: Mutex::new(None),
            media_tx: Mutex::new(None),
            volume_tx: Mutex::new(None),
            active_apps: Mutex::new(Vec::new()),
            clipboard: Mutex::new(ClipStore::default()),
        }
    }

    pub fn is_hidden(&self) -> bool {
        self.user_hidden.load(Ordering::Relaxed)
            || self.capturing.load(Ordering::Relaxed)
            || (self.fullscreen.load(Ordering::Relaxed) && lock(&self.config).hide_in_fullscreen)
    }
}

/// Tells the UI whether it should be on screen (it animates itself in and out).
pub fn announce_visibility(app: &AppHandle) {
    let _ = app.emit("hidden", app.state::<AppState>().is_hidden());
}

//! The transparent canvas window: placement, click-through, magnetic cursor feed, ghost mode.
//!
//! The window never changes size. All morphing happens inside the webview on the GPU,
//! so nothing here runs while the island animates.

use crate::{
    config::Position,
    state::{lock, AppState},
};
use serde::Serialize;
use std::{
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow};
use windows::Win32::{
    Foundation::{HWND, POINT, RECT},
    UI::{
        HiDpi::GetDpiForWindow,
        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MENU},
        WindowsAndMessaging::{GetCursorPos, GetWindowRect},
    },
};

pub const WIDTH: f64 = 680.0;
const EDGE_GAP: f64 = 4.0;
const NEAR: f64 = 28.0;

pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/// Top-left corner of the window for a preset, before the user's X/Y offset. Physical pixels.
fn anchor(app: &AppHandle, preset: &str) -> Option<(f64, f64, f64)> {
    let monitor = app.primary_monitor().ok().flatten()?;
    let scale = monitor.scale_factor();
    let pos = monitor.position();
    let size = monitor.size();
    let width = WIDTH * scale;
    let x = match preset {
        "left" => pos.x as f64 + EDGE_GAP * scale,
        "right" => pos.x as f64 + size.width as f64 - width - EDGE_GAP * scale,
        _ => pos.x as f64 + (size.width as f64 - width) / 2.0,
    };
    Some((x, pos.y as f64, scale))
}

pub fn place(app: &AppHandle) {
    let Some(window) = main_window(app) else { return };
    let position: Position = lock(&app.state::<AppState>().config).position.clone();
    let Some((ax, ay, scale)) = anchor(app, &position.preset) else { return };
    let mut x = ax + position.offset_x * scale;
    let mut y = ay + position.offset_y * scale;

    // a monitor that was unplugged must not leave the island off screen
    if let Ok(monitors) = window.available_monitors() {
        let centre = (x + WIDTH * scale / 2.0, y + 20.0 * scale);
        let visible = monitors.iter().any(|m| {
            let p = m.position();
            let s = m.size();
            centre.0 >= p.x as f64
                && centre.0 < p.x as f64 + s.width as f64
                && centre.1 >= p.y as f64
                && centre.1 < p.y as f64 + s.height as f64
        });
        if !visible {
            x = ax;
            y = ay;
        }
    }
    let _ = window.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

/// Called from the window's `Moved` event while the user drags it.
pub fn remember_drag(app: &AppHandle, x: i32, y: i32) {
    let state = app.state::<AppState>();
    if !state.dragging.load(Ordering::Relaxed) {
        return;
    }
    let preset = lock(&state.config).position.preset.clone();
    let Some((ax, ay, scale)) = anchor(app, &preset) else { return };
    let mut config = lock(&state.config);
    config.position.offset_x = ((x as f64 - ax) / scale).round();
    config.position.offset_y = ((y as f64 - ay) / scale).round();
    *lock(&state.moved) = Some(Instant::now());
}

#[derive(Serialize, Clone, PartialEq)]
struct Cursor {
    x: f64,
    y: f64,
    inside: bool,
    near: bool,
}

fn key_down(vk: u16) -> bool {
    // the high bit means "held right now"
    unsafe { GetAsyncKeyState(vk as i32) < 0 }
}

/// Polls the cursor (it cannot be observed from a click-through window) and switches
/// click-through on the instant the pointer leaves the island.
pub fn start_cursor_engine(app: AppHandle) {
    thread::spawn(move || {
        let Some(window) = main_window(&app) else { return };
        let Ok(handle) = window.hwnd() else { return };
        let hwnd = HWND(handle.0 as _);

        let mut interactive: Option<bool> = None;
        let mut last_cursor: Option<Cursor> = None;
        let mut ghost = false;
        let mut alt_since: Option<Instant> = None;
        let mut was_down = false;
        let mut held_inside = false;

        loop {
            let state = app.state::<AppState>();
            let mut point = POINT::default();
            let mut rect = RECT::default();
            // GetCursorPos fails on the lock screen / UAC desktop: just wait it out
            if unsafe { GetCursorPos(&mut point).is_err() || GetWindowRect(hwnd, &mut rect).is_err() } {
                thread::sleep(Duration::from_millis(200));
                continue;
            }
            let scale = unsafe { GetDpiForWindow(hwnd) }.max(96) as f64 / 96.0;
            let x = (point.x - rect.left) as f64 / scale;
            let y = (point.y - rect.top) as f64 / scale;

            let hidden = state.is_hidden();
            let rects = lock(&state.hit_rects).clone();
            let inside = !hidden && rects.iter().any(|r| r.contains(x, y, 0.0));
            let near = !hidden && rects.iter().any(|r| r.contains(x, y, NEAR));

            let down = key_down(VK_LBUTTON.0);
            if down && !was_down {
                held_inside = inside;
                if !inside && !hidden {
                    let _ = app.emit("outside-click", ());
                }
            }
            if !down {
                held_inside = false;
            }
            was_down = down;

            let ghost_enabled = lock(&state.config).ghost_on_alt;
            if ghost_enabled && key_down(VK_MENU.0) {
                alt_since.get_or_insert_with(Instant::now);
            } else {
                alt_since = None;
            }
            // a short delay so that pressing Alt+Q / Alt+E does not flash the ghost look
            let now_ghost = alt_since.is_some_and(|t| t.elapsed() > Duration::from_millis(220));
            if now_ghost != ghost {
                ghost = now_ghost;
                let _ = app.emit("ghost", ghost);
            }

            let wanted = !hidden && !ghost && (inside || held_inside);
            if interactive != Some(wanted) && window.set_ignore_cursor_events(!wanted).is_ok() {
                interactive = Some(wanted);
            }

            let cursor = Cursor { x: x.round(), y: y.round(), inside, near };
            let was_near = last_cursor.as_ref().is_some_and(|c| c.near);
            if (near || was_near) && last_cursor.as_ref() != Some(&cursor) {
                let _ = app.emit("cursor", cursor.clone());
            }
            last_cursor = Some(cursor);

            // persist the position once a Shift-drag has come to rest
            if !down && state.dragging.load(Ordering::Relaxed) {
                let rested = lock(&state.moved).is_none_or(|t| t.elapsed() > Duration::from_millis(350));
                if rested {
                    state.dragging.store(false, Ordering::Relaxed);
                    if lock(&state.moved).take().is_some() {
                        let config = lock(&state.config).clone();
                        config.save();
                        let _ = app.emit("config", config);
                    }
                }
            }

            thread::sleep(Duration::from_millis(if near || down { 8 } else { 48 }));
        }
    });
}

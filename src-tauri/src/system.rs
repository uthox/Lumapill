//! Master volume (Core Audio), battery, CPU/RAM and full-screen detection.

use crate::state::{announce_visibility, lock, AppState};
use serde::Serialize;
use std::{
    sync::{
        atomic::Ordering,
        mpsc::{self, RecvTimeoutError},
    },
    thread,
    time::{Duration, Instant},
};
use sysinfo::System;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::{
    Media::Audio::{eConsole, eRender, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator},
    System::{
        Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
        Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS},
    },
    UI::Shell::{SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN},
};

#[derive(Serialize, Clone, Copy, PartialEq)]
pub struct Volume {
    pub level: f32,
    pub muted: bool,
}

#[derive(Serialize, Clone, Copy, PartialEq)]
pub struct Battery {
    pub percent: u8,
    pub charging: bool,
}

#[derive(Serialize, Clone)]
struct Stats {
    cpu: f32,
    ram: f32,
    volume: Option<Volume>,
    battery: Option<Battery>,
}

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Toast {
    Volume { level: f32, muted: bool },
    Battery { percent: u8, charging: bool },
}

fn endpoint() -> windows::core::Result<IAudioEndpointVolume> {
    unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)
    }
}

fn read_volume(endpoint: &IAudioEndpointVolume) -> Option<Volume> {
    unsafe {
        Some(Volume {
            level: endpoint.GetMasterVolumeLevelScalar().ok()?,
            muted: endpoint.GetMute().ok()?.as_bool(),
        })
    }
}

pub fn battery() -> Option<Battery> {
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status).ok()? };
    // 128 = no system battery, 255 = unknown
    if status.BatteryFlag & 128 != 0 || status.BatteryLifePercent > 100 {
        return None;
    }
    Some(Battery { percent: status.BatteryLifePercent, charging: status.ACLineStatus == 1 })
}

fn fullscreen_app_active() -> bool {
    unsafe {
        SHQueryUserNotificationState().is_ok_and(|s| {
            s == QUNS_BUSY || s == QUNS_RUNNING_D3D_FULL_SCREEN || s == QUNS_PRESENTATION_MODE
        })
    }
}

fn start_volume(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<f32>();
    *lock(&app.state::<AppState>().volume_tx) = Some(tx);
    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut device = endpoint().ok();
        let mut opened = Instant::now();
        let mut last: Option<Volume> = None;
        loop {
            match rx.recv_timeout(Duration::from_millis(220)) {
                Ok(level) => {
                    if let Some(d) = &device {
                        let level = level.clamp(0.0, 1.0);
                        unsafe {
                            let _ = d.SetMasterVolumeLevelScalar(level, std::ptr::null());
                            let _ = d.SetMute(false, std::ptr::null());
                        }
                        // our own slider needs no toast
                        last = read_volume(d);
                    }
                    continue;
                }
                Err(RecvTimeoutError::Disconnected) => break,
                Err(RecvTimeoutError::Timeout) => {}
            }
            // headphones plugged in: follow the new default device
            if device.is_none() || opened.elapsed() > Duration::from_secs(4) {
                device = endpoint().ok();
                opened = Instant::now();
            }
            let now = device.as_ref().and_then(read_volume);
            if let (Some(before), Some(after)) = (last, now) {
                if before != after && lock(&app.state::<AppState>().config).live_toasts {
                    let _ = app.emit("toast", Toast::Volume { level: after.level, muted: after.muted });
                }
            }
            last = now;
        }
    });
}

fn start_monitor(app: AppHandle) {
    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut system = System::new();
        let mut power = battery();
        loop {
            let state = app.state::<AppState>();

            let full = fullscreen_app_active();
            if state.fullscreen.swap(full, Ordering::Relaxed) != full {
                announce_visibility(&app);
            }

            let now = battery();
            if let (Some(before), Some(after)) = (power, now) {
                let plug_changed = before.charging != after.charging;
                let got_low = !after.charging && before.percent > 20 && after.percent <= 20;
                if (plug_changed || got_low) && lock(&state.config).live_toasts {
                    let _ = app.emit("toast", Toast::Battery { percent: after.percent, charging: after.charging });
                }
            }
            power = now;

            // CPU/RAM are sampled only while the System panel is open
            if state.stats_wanted.load(Ordering::Relaxed) {
                system.refresh_cpu_usage();
                system.refresh_memory();
                let ram = system.used_memory() as f32 / system.total_memory().max(1) as f32 * 100.0;
                let volume = endpoint().ok().as_ref().and_then(read_volume);
                let _ = app.emit("system", Stats { cpu: system.global_cpu_usage(), ram, volume, battery: now });
            }
            thread::sleep(Duration::from_millis(1000));
        }
    });
}

pub fn start(app: AppHandle) {
    start_volume(app.clone());
    start_monitor(app);
}

pub fn set_volume(app: &AppHandle, level: f32) {
    if let Some(tx) = lock(&app.state::<AppState>().volume_tx).as_ref() {
        let _ = tx.send(level);
    }
}

//! Watches which of the user's priority programs are running (by .exe or window title).

use crate::{
    config::AppRule,
    state::{lock, AppState},
};
use serde::Serialize;
use std::{collections::HashMap, thread, time::Duration};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    core::BOOL,
    Win32::{
        Foundation::{HWND, LPARAM},
        UI::WindowsAndMessaging::{EnumWindows, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible},
    },
};

#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct ActiveApp {
    pub id: String,
    /// full path of the matched program, used to show its own icon
    pub exe: Option<String>,
}

unsafe extern "system" fn collect(hwnd: HWND, data: LPARAM) -> BOOL {
    // SAFETY: `data` is the Vec passed to EnumWindows below, which calls back synchronously
    let titles = unsafe { &mut *(data.0 as *mut Vec<String>) };
    unsafe {
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid != std::process::id() && IsWindowVisible(hwnd).as_bool() {
            let mut buffer = [0u16; 512];
            let len = GetWindowTextW(hwnd, &mut buffer);
            if len > 0 {
                titles.push(String::from_utf16_lossy(&buffer[..len as usize]).to_lowercase());
            }
        }
    }
    true.into()
}

fn window_titles() -> Vec<String> {
    let mut titles: Vec<String> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut titles as *mut _ as isize));
    }
    titles
}

fn normalize_exe(name: &str) -> String {
    let name = name.trim().to_lowercase();
    if name.is_empty() || name.ends_with(".exe") {
        name
    } else {
        format!("{name}.exe")
    }
}

/// `processes` maps a lower-case exe name to its full path.
pub fn match_rules(rules: &[AppRule], processes: &HashMap<String, Option<String>>, titles: &[String]) -> Vec<ActiveApp> {
    rules
        .iter()
        .filter(|r| r.enabled && r.kind == "app")
        .filter_map(|r| {
            let process = r.exe.iter().find_map(|e| processes.get(&normalize_exe(e)));
            let by_title = r
                .titles
                .iter()
                .map(|t| t.trim().to_lowercase())
                .any(|needle| !needle.is_empty() && titles.iter().any(|t| t.contains(&needle)));
            (process.is_some() || by_title).then(|| ActiveApp { id: r.id.clone(), exe: process.cloned().flatten() })
        })
        .collect()
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut system = System::new();
        let refresh = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet);
        loop {
            system.refresh_processes_specifics(ProcessesToUpdate::All, true, refresh);
            let mut processes: HashMap<String, Option<String>> = HashMap::new();
            for process in system.processes().values() {
                let name = process.name().to_string_lossy().to_lowercase();
                let path = process.exe().map(|p| p.to_string_lossy().into_owned());
                let entry = processes.entry(name).or_default();
                if entry.is_none() {
                    *entry = path;
                }
            }

            let state = app.state::<AppState>();
            let rules = lock(&state.config).apps.clone();
            let active = match_rules(&rules, &processes, &window_titles());
            let changed = *lock(&state.active_apps) != active;
            if changed {
                *lock(&state.active_apps) = active.clone();
                let _ = app.emit("apps", active);
            }
            thread::sleep(Duration::from_millis(2000));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::default_apps;

    #[test]
    fn matches_by_process_and_by_title() {
        let processes = HashMap::from([("obs64.exe".to_string(), Some("C:\\obs\\obs64.exe".to_string()))]);
        let titles = vec!["new chat - claude - google chrome".to_string()];
        let ids: Vec<_> = match_rules(&default_apps(), &processes, &titles).into_iter().map(|a| a.id).collect();
        assert_eq!(ids, ["obs", "claude"]);
    }
}

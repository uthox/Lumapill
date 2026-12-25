//! Tray menu and global hotkeys (both rebuilt whenever language or bindings change).

use crate::{
    config::Config,
    media::{self, MediaCommand},
    state::{announce_visibility, lock, AppState},
    window,
};
use std::{str::FromStr, sync::atomic::Ordering};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const TRAY_ID: &str = "island";

pub fn toggle_hidden(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.user_hidden.fetch_xor(true, Ordering::Relaxed);
    announce_visibility(app);
}

fn show(app: &AppHandle) {
    app.state::<AppState>().user_hidden.store(false, Ordering::Relaxed);
    announce_visibility(app);
}

fn open_page(app: &AppHandle, page: &str) {
    show(app);
    let _ = app.emit("navigate", page);
}

/// Back to the factory look and the top centre of the screen. Language, apps and notes stay.
pub fn reset_position_and_theme(app: &AppHandle) -> Config {
    let state = app.state::<AppState>();
    let config = {
        let mut config = lock(&state.config);
        let defaults = Config::default();
        config.look = defaults.look;
        config.position = defaults.position;
        config.theme = defaults.theme;
        config.clone()
    };
    config.save();
    window::place(app);
    show(app);
    let _ = app.emit("config", config.clone());
    config
}

fn tray_menu(app: &AppHandle, config: &Config) -> tauri::Result<Menu<tauri::Wry>> {
    let ru = config.language == "ru";
    let t = |en: &'static str, rus: &'static str| if ru { rus } else { en };
    let toggle_label = if config.hotkeys.toggle.is_empty() {
        t("Show/Hide Island", "Показать/Скрыть остров").to_string()
    } else {
        format!("{} ({})", t("Show/Hide Island", "Показать/Скрыть остров"), config.hotkeys.toggle.replace("Key", ""))
    };
    let toggle = MenuItem::with_id(app, "toggle", toggle_label, true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", t("Settings", "Настройки"), true, None::<&str>)?;
    let about = MenuItem::with_id(app, "about", t("About", "О программе"), true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", t("Reset Position & Theme", "Сбросить позицию и тему"), true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "exit", t("Exit", "Выход"), true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    Menu::with_items(app, &[&toggle, &settings, &about, &reset, &separator, &exit])
}

pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let config = lock(&app.state::<AppState>().config).clone();
    let icon = Image::from_bytes(include_bytes!("../icons/tray.png"))?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Dynamic Island")
        .menu(&tray_menu(app, &config)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle" => toggle_hidden(app),
            "settings" => open_page(app, "settings"),
            "about" => open_page(app, "about"),
            "reset" => {
                reset_position_and_theme(app);
            }
            "exit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                toggle_hidden(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn refresh_tray(app: &AppHandle, config: &Config) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id(TRAY_ID), tray_menu(app, config)) {
        let _ = tray.set_menu(Some(menu));
    }
}

/// Registers the three bindings. Returns the ones Windows refused (taken by another program or invalid).
pub fn register_hotkeys(app: &AppHandle) -> Vec<String> {
    let hotkeys = lock(&app.state::<AppState>().config).hotkeys.clone();
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();
    let mut failed = Vec::new();
    for (name, combo) in [("toggle", &hotkeys.toggle), ("expand", &hotkeys.expand), ("playPause", &hotkeys.play_pause)] {
        if combo.is_empty() {
            continue;
        }
        let registered = Shortcut::from_str(combo).ok().is_some_and(|shortcut| {
            manager
                .on_shortcut(shortcut, move |app, _, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    match name {
                        "toggle" => toggle_hidden(app),
                        "expand" => {
                            show(app);
                            let _ = app.emit("hotkey", "expand");
                        }
                        _ => media::send(app, MediaCommand::Toggle),
                    }
                })
                .is_ok()
        });
        if !registered {
            failed.push(name.to_string());
        }
    }
    failed
}

//! Persistent user settings: `%APPDATA%\DynamicIsland\config.json`.
//! The file is the source of truth; the UI mirrors it into `localStorage` for an instant first paint.

use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};

pub fn data_dir() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("DynamicIsland")
}

/// User pictures (icons, background, avatar). The only folder the asset protocol may read.
pub fn media_dir() -> PathBuf {
    data_dir().join("media")
}

fn config_path() -> PathBuf {
    data_dir().join("config.json")
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Look {
    pub shape: String,
    pub width: f64,
    pub height: f64,
    pub radius: f64,
    pub scale: f64,
    pub border: String,
    pub border_brightness: f64,
    pub accent: String,
    pub background: String,
    pub colors: Vec<String>,
    pub angle: f64,
    pub flow: bool,
    pub image: String,
    pub image_dim: f64,
    pub image_blur: f64,
    pub opacity: f64,
    pub music_sync: bool,
}

impl Default for Look {
    fn default() -> Self {
        Self {
            shape: "pill".into(),
            width: 160.0,
            height: 35.0,
            radius: 18.0,
            scale: 1.0,
            border: "glass".into(),
            border_brightness: 0.8,
            accent: "#8b5cf6".into(),
            background: "glass".into(),
            colors: vec!["#2a1458".into(), "#6d28d9".into()],
            angle: 135.0,
            flow: false,
            image: String::new(),
            image_dim: 0.45,
            image_blur: 2.0,
            opacity: 0.88,
            music_sync: false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppRule {
    pub id: String,
    pub name: String,
    /// "timer", "media" or "app"
    pub kind: String,
    pub exe: Vec<String>,
    pub titles: Vec<String>,
    /// path of a user picture inside the media folder ("" = the program's own icon or a built-in glyph)
    pub icon: String,
    pub color: String,
    pub enabled: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Position {
    /// "center", "left" or "right"
    pub preset: String,
    /// logical pixels from the preset anchor
    pub offset_x: f64,
    pub offset_y: f64,
}

impl Default for Position {
    fn default() -> Self {
        Self { preset: "center".into(), offset_x: 0.0, offset_y: 0.0 }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Hotkeys {
    pub toggle: String,
    pub expand: String,
    pub play_pause: String,
}

impl Default for Hotkeys {
    fn default() -> Self {
        Self { toggle: "Alt+Q".into(), expand: "Alt+E".into(), play_pause: "Alt+Space".into() }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub version: u32,
    pub language: String,
    pub theme: String,
    pub look: Look,
    pub apps: Vec<AppRule>,
    pub pinned: String,
    pub position: Position,
    pub hotkeys: Hotkeys,
    pub ghost_on_alt: bool,
    pub hide_in_fullscreen: bool,
    pub collapse_on_leave: bool,
    pub live_toasts: bool,
    pub clipboard_history: bool,
    pub custom_avatar: String,
    pub notes: String,
    pub weather_city: String,
}

fn rule(id: &str, name: &str, kind: &str, exe: &[&str], titles: &[&str], color: &str) -> AppRule {
    AppRule {
        id: id.into(),
        name: name.into(),
        kind: kind.into(),
        exe: exe.iter().map(|s| s.to_string()).collect(),
        titles: titles.iter().map(|s| s.to_string()).collect(),
        icon: String::new(),
        color: color.into(),
        enabled: true,
    }
}

pub fn default_apps() -> Vec<AppRule> {
    vec![
        rule("timer", "Timer", "timer", &[], &[], "#ff9f0a"),
        rule("obs", "OBS Studio", "app", &["obs64.exe", "obs32.exe"], &[], "#5b5f6b"),
        rule("claude", "Claude", "app", &["claude.exe"], &["Claude"], "#d97757"),
        rule("chatgpt", "ChatGPT", "app", &["chatgpt.exe"], &["ChatGPT"], "#10a37f"),
        rule("gemini", "Gemini", "app", &["gemini.exe"], &["Google Gemini", "Gemini -"], "#4f7cff"),
        rule("music", "Spotify / Music", "media", &["spotify.exe"], &[], "#1db954"),
    ]
}

impl Default for Config {
    fn default() -> Self {
        Self {
            version: 1,
            language: "en".into(),
            theme: "custom".into(),
            look: Look::default(),
            apps: default_apps(),
            pinned: String::new(),
            position: Position::default(),
            hotkeys: Hotkeys::default(),
            ghost_on_alt: true,
            hide_in_fullscreen: true,
            collapse_on_leave: true,
            live_toasts: true,
            clipboard_history: true,
            custom_avatar: String::new(),
            notes: String::new(),
            weather_city: String::new(),
        }
    }
}

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

fn clamp(v: f64, min: f64, max: f64, fallback: f64) -> f64 {
    if v.is_finite() {
        v.clamp(min, max)
    } else {
        fallback
    }
}

fn one_of(value: &mut String, allowed: &[&str]) {
    if !allowed.contains(&value.as_str()) {
        *value = allowed[0].to_string();
    }
}

impl Config {
    /// Keeps a hand-edited or outdated file from producing an unusable island.
    pub fn sanitize(mut self) -> Self {
        one_of(&mut self.language, &["en", "ru"]);
        let d = Look::default();
        let l = &mut self.look;
        one_of(&mut l.shape, &["pill", "notch", "wave", "squircle"]);
        one_of(&mut l.border, &["glass", "neon", "double", "rainbow", "none"]);
        one_of(&mut l.background, &["glass", "gradient", "image"]);
        l.width = clamp(l.width, 130.0, 300.0, d.width);
        l.height = clamp(l.height, 30.0, 52.0, d.height);
        l.radius = clamp(l.radius, 6.0, 28.0, d.radius);
        l.scale = clamp(l.scale, 0.8, 1.3, d.scale);
        l.border_brightness = clamp(l.border_brightness, 0.0, 1.0, d.border_brightness);
        l.angle = clamp(l.angle, 0.0, 360.0, d.angle);
        l.image_dim = clamp(l.image_dim, 0.0, 0.9, d.image_dim);
        l.image_blur = clamp(l.image_blur, 0.0, 20.0, d.image_blur);
        l.opacity = clamp(l.opacity, 0.55, 1.0, d.opacity);
        if !is_hex_color(&l.accent) {
            l.accent = d.accent;
        }
        l.colors.retain(|c| is_hex_color(c));
        l.colors.truncate(3);
        if l.colors.len() < 2 {
            l.colors = d.colors;
        }

        let mut seen = std::collections::HashSet::new();
        self.apps.retain(|a| !a.id.is_empty() && seen.insert(a.id.clone()));
        // the two built-in activity kinds can be reordered but never lost
        for def in default_apps() {
            if (def.kind == "timer" || def.kind == "media") && !self.apps.iter().any(|a| a.id == def.id) {
                self.apps.push(def);
            }
        }

        one_of(&mut self.position.preset, &["center", "left", "right"]);
        self.position.offset_x = clamp(self.position.offset_x, -8000.0, 8000.0, 0.0);
        self.position.offset_y = clamp(self.position.offset_y, -4000.0, 4000.0, 0.0);
        self
    }

    pub fn load() -> Self {
        let path = config_path();
        match fs::read_to_string(&path) {
            Ok(text) => match serde_json::from_str::<Config>(&text) {
                Ok(cfg) => cfg.sanitize(),
                Err(err) => {
                    // keep the unreadable file for the user instead of silently overwriting it
                    eprintln!("config.json is unreadable ({err}); starting with defaults");
                    let _ = fs::rename(&path, path.with_file_name("config.broken.json"));
                    let cfg = Config::default();
                    cfg.save();
                    cfg
                }
            },
            Err(_) => {
                let cfg = Config::default();
                cfg.save();
                cfg
            }
        }
    }

    /// Atomic write: a crash in the middle never leaves half a file.
    pub fn save(&self) {
        let path = config_path();
        let write = || -> std::io::Result<()> {
            fs::create_dir_all(data_dir())?;
            let tmp = path.with_extension("json.tmp");
            fs::write(&tmp, serde_json::to_string_pretty(self)?)?;
            fs::rename(&tmp, &path)
        };
        if let Err(err) = write() {
            eprintln!("config.json was not saved: {err}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_english_and_stable_after_sanitize() {
        let c = Config::default();
        assert_eq!(c.language, "en");
        assert_eq!(c.clone().sanitize(), c);
    }

    #[test]
    fn partial_and_hostile_values_are_repaired() {
        let c: Config = serde_json::from_str(r#"{"language":"de","look":{"width":99999,"colors":["x"]},"apps":[]}"#).unwrap();
        let c = c.sanitize();
        assert_eq!(c.language, "en");
        assert_eq!(c.look.width, 300.0);
        assert_eq!(c.look.colors.len(), 2);
        assert!(c.apps.iter().any(|a| a.kind == "timer"));
        assert!(c.apps.iter().any(|a| a.kind == "media"));
    }
}

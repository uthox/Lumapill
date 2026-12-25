//! Clipboard history: the last 25 texts, in RAM only. Nothing is ever written to disk.

use crate::state::{lock, AppState};
use serde::Serialize;
use std::{collections::VecDeque, thread, time::Duration};
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    core::w,
    Win32::{
        Foundation::HGLOBAL,
        System::{
            DataExchange::{
                CloseClipboard, GetClipboardData, GetClipboardSequenceNumber, IsClipboardFormatAvailable,
                OpenClipboard, RegisterClipboardFormatW,
            },
            Memory::{GlobalLock, GlobalSize, GlobalUnlock},
        },
    },
};

const CAPACITY: usize = 25;
const MAX_CHARS: usize = 200_000;

#[derive(Clone)]
struct Item {
    id: u64,
    text: String,
}

#[derive(Default)]
pub struct ClipStore {
    items: VecDeque<Item>,
    next_id: u64,
}

#[derive(Serialize)]
pub struct Preview {
    pub id: u64,
    pub preview: String,
    pub chars: usize,
}

impl ClipStore {
    pub fn push(&mut self, text: String) {
        if text.trim().is_empty() {
            return;
        }
        let text = if text.chars().count() > MAX_CHARS { text.chars().take(MAX_CHARS).collect() } else { text };
        self.items.retain(|i| i.text != text);
        self.next_id += 1;
        self.items.push_front(Item { id: self.next_id, text });
        self.items.truncate(CAPACITY);
    }

    /// Short previews only, so the webview's small heap never holds big pastes.
    pub fn list(&self, query: &str) -> Vec<Preview> {
        let query = query.to_lowercase();
        self.items
            .iter()
            .filter(|i| query.is_empty() || i.text.to_lowercase().contains(&query))
            .map(|i| Preview {
                id: i.id,
                preview: i.text.chars().take(160).collect(),
                chars: i.text.chars().count(),
            })
            .collect()
    }

    pub fn text(&self, id: u64) -> Option<String> {
        self.items.iter().find(|i| i.id == id).map(|i| i.text.clone())
    }

    pub fn clear(&mut self) {
        self.items.clear();
    }
}

pub fn sequence() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

/// Password managers mark their copies so that histories skip them.
fn is_private() -> bool {
    unsafe {
        let exclude = RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
        if IsClipboardFormatAvailable(exclude).is_ok() {
            return true;
        }
        let history = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
        if IsClipboardFormatAvailable(history).is_err() || OpenClipboard(None).is_err() {
            return false;
        }
        let mut private = false;
        if let Ok(handle) = GetClipboardData(history) {
            let memory = HGLOBAL(handle.0);
            let pointer = GlobalLock(memory) as *const u32;
            if !pointer.is_null() {
                private = GlobalSize(memory) >= 4 && pointer.read_unaligned() == 0;
                let _ = GlobalUnlock(memory);
            }
        }
        let _ = CloseClipboard();
        private
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut seen = sequence();
        loop {
            thread::sleep(Duration::from_millis(400));
            let now = sequence();
            if now == seen {
                continue;
            }
            seen = now;
            let state = app.state::<AppState>();
            if !lock(&state.config).clipboard_history || is_private() {
                continue;
            }
            if let Ok(text) = arboard::Clipboard::new().and_then(|mut c| c.get_text()) {
                lock(&state.clipboard).push(text);
                let _ = app.emit("clipboard", ());
            }
        }
    });
}

pub fn write(text: String) -> Result<(), String> {
    arboard::Clipboard::new().and_then(|mut c| c.set_text(text)).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_25_unique_newest_first() {
        let mut store = ClipStore::default();
        for i in 0..40 {
            store.push(format!("item {i}"));
        }
        store.push("item 30".into());
        let list = store.list("");
        assert_eq!(list.len(), 25);
        assert_eq!(list[0].preview, "item 30");
        assert_eq!(store.list("ITEM 39").len(), 1);
        assert_eq!(list.iter().filter(|p| p.preview == "item 30").count(), 1);
    }
}

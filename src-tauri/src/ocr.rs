//! Screen snip (the system's own scissors) followed by Windows.Media.Ocr. Everything stays on the PC.

use crate::{
    clipboard,
    state::{announce_visibility, AppState},
};
use std::{
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};
use windows::{
    core::{w, PWSTR},
    Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
    Media::Ocr::OcrEngine,
    Storage::Streams::DataWriter,
    Win32::{
        Foundation::CloseHandle,
        System::{
            Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION},
            WinRT::{RoInitialize, RO_INIT_MULTITHREADED},
        },
        UI::{
            Shell::ShellExecuteW,
            WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId, SW_SHOWNORMAL},
        },
    },
};

fn snip_in_front() -> bool {
    unsafe {
        let mut pid = 0u32;
        GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid));
        let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return false };
        let mut buffer = [0u16; 520];
        let mut length = buffer.len() as u32;
        let ok = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, PWSTR(buffer.as_mut_ptr()), &mut length).is_ok();
        let _ = CloseHandle(process);
        if !ok {
            return false;
        }
        let path = String::from_utf16_lossy(&buffer[..length as usize]).to_lowercase();
        ["screenclippinghost.exe", "snippingtool.exe", "screensketch.exe"].iter().any(|n| path.ends_with(n))
    }
}

/// Opens the system snip and waits for the picture to arrive on the clipboard.
fn snip() -> Result<arboard::ImageData<'static>, String> {
    let before = clipboard::sequence();
    let result = unsafe {
        ShellExecuteW(None, w!("open"), w!("ms-screenclip:?clippingMode=Rectangle"), None, None, SW_SHOWNORMAL)
    };
    if result.0 as usize <= 32 {
        return Err("snip-unavailable".into());
    }
    let started = Instant::now();
    let mut seen_overlay = false;
    let mut left_at: Option<Instant> = None;
    while started.elapsed() < Duration::from_secs(60) {
        thread::sleep(Duration::from_millis(150));
        if clipboard::sequence() != before {
            if let Ok(image) = arboard::Clipboard::new().and_then(|mut c| c.get_image()) {
                return Ok(image);
            }
        }
        if snip_in_front() {
            seen_overlay = true;
            left_at = None;
        } else if seen_overlay {
            // the overlay closed and no picture followed: the user pressed Esc
            if left_at.get_or_insert_with(Instant::now).elapsed() > Duration::from_millis(1500) {
                break;
            }
        }
    }
    Err("cancelled".into())
}

fn recognize(image: &arboard::ImageData) -> windows::core::Result<String> {
    let engine = OcrEngine::TryCreateFromUserProfileLanguages()?;
    let max = OcrEngine::MaxImageDimension()? as usize;
    // huge multi-monitor snips are sampled down to what the engine accepts
    let step = image.width.max(image.height).div_ceil(max).max(1);
    let (width, height) = (image.width / step, image.height / step);
    let mut bgra = Vec::with_capacity(width * height * 4);
    for y in 0..height {
        for x in 0..width {
            let i = (y * step * image.width + x * step) * 4;
            let p = &image.bytes[i..i + 4];
            bgra.extend_from_slice(&[p[2], p[1], p[0], 255]);
        }
    }
    let writer = DataWriter::new()?;
    writer.WriteBytes(&bgra)?;
    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
        &writer.DetachBuffer()?,
        BitmapPixelFormat::Bgra8,
        width as i32,
        height as i32,
    )?;
    let result = engine.RecognizeAsync(&bitmap)?.get()?;
    let lines: Vec<String> = result.Lines()?.into_iter().filter_map(|l| l.Text().ok()).map(|t| t.to_string()).collect();
    Ok(lines.join("\n"))
}

/// Blocking. With `ocr` the recognised text is put on the clipboard and returned;
/// without it the picture simply stays on the clipboard.
pub fn capture(app: &AppHandle, ocr: bool) -> Result<String, String> {
    let state = app.state::<AppState>();
    if state.capturing.swap(true, Ordering::SeqCst) {
        return Err("busy".into());
    }
    announce_visibility(app);
    thread::sleep(Duration::from_millis(280)); // let the island leave the screen
    unsafe {
        let _ = RoInitialize(RO_INIT_MULTITHREADED);
    }
    let image = snip();
    state.capturing.store(false, Ordering::SeqCst);
    announce_visibility(app);

    let image = image?;
    if !ocr {
        return Ok(String::new());
    }
    let text = recognize(&image).map_err(|e| format!("ocr-failed: {}", e.message()))?;
    if !text.is_empty() {
        clipboard::write(text.clone())?;
    }
    Ok(text)
}

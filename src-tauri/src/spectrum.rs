//! Six-band equalizer of what the speakers play (WASAPI loopback).
//! Captures only while music is on screen; otherwise the thread sleeps.

use crate::state::AppState;
use std::{
    sync::{atomic::Ordering, LazyLock},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::{
    Media::{
        Audio::{
            eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
            AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX,
            WAVEFORMATEXTENSIBLE,
        },
        KernelStreaming::WAVE_FORMAT_EXTENSIBLE,
        Multimedia::{KSDATAFORMAT_SUBTYPE_IEEE_FLOAT, WAVE_FORMAT_IEEE_FLOAT},
    },
    System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED},
};

const BANDS: [f32; 6] = [70.0, 180.0, 450.0, 1100.0, 2800.0, 8000.0];
const WINDOW: usize = 2048;

/// Hann window against spectral leakage.
fn hann(i: usize, len: usize) -> f32 {
    0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / len as f32).cos()
}

static HANN: LazyLock<[f32; WINDOW]> = LazyLock::new(|| std::array::from_fn(|i| hann(i, WINDOW)));

/// Goertzel magnitude of one frequency, mapped from -55…-10 dB to 0…1.
pub fn band_level(samples: &[f32], rate: f32, frequency: f32) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let coefficient = 2.0 * (std::f32::consts::TAU * frequency / rate).cos();
    let (mut s1, mut s2) = (0.0f32, 0.0f32);
    for (i, &x) in samples.iter().enumerate() {
        let w = if samples.len() == WINDOW { HANN[i] } else { hann(i, samples.len()) };
        let s0 = x * w + coefficient * s1 - s2;
        s2 = s1;
        s1 = s0;
    }
    let power = (s1 * s1 + s2 * s2 - coefficient * s1 * s2).max(0.0);
    let amplitude = power.sqrt() * 4.0 / samples.len() as f32;
    let db = 20.0 * amplitude.max(1e-6).log10();
    ((db + 55.0) / 45.0).clamp(0.0, 1.0)
}

struct Capture {
    client: IAudioClient,
    reader: IAudioCaptureClient,
    channels: usize,
    rate: f32,
}

impl Capture {
    fn open() -> windows::core::Result<Option<Capture>> {
        unsafe {
            let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let client: IAudioClient =
                enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)?;
            let format: *mut WAVEFORMATEX = client.GetMixFormat()?;
            let tag = (*format).wFormatTag as u32;
            let float = tag == WAVE_FORMAT_IEEE_FLOAT
                || (tag == WAVE_FORMAT_EXTENSIBLE && {
                    let sub = std::ptr::addr_of!((*(format as *const WAVEFORMATEXTENSIBLE)).SubFormat).read_unaligned();
                    sub == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT
                });
            let channels = (*format).nChannels as usize;
            let rate = (*format).nSamplesPerSec as f32;
            let init = client.Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                2_000_000, // 200 ms
                0,
                format,
                None,
            );
            CoTaskMemFree(Some(format as *const _));
            init?;
            // the shared mix format is float on every current Windows
            if !float || channels == 0 {
                return Ok(None);
            }
            let reader: IAudioCaptureClient = client.GetService()?;
            client.Start()?;
            Ok(Some(Capture { client, reader, channels, rate }))
        }
    }

    /// Appends the newest mono samples to `ring` and returns how many frames arrived.
    fn drain(&self, ring: &mut Vec<f32>) -> windows::core::Result<u32> {
        let mut received = 0;
        unsafe {
            while self.reader.GetNextPacketSize()? > 0 {
                let mut data = std::ptr::null_mut();
                let (mut frames, mut flags) = (0u32, 0u32);
                self.reader.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                if flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0 || data.is_null() {
                    ring.extend(std::iter::repeat_n(0.0, frames as usize));
                } else {
                    let samples = std::slice::from_raw_parts(data as *const f32, frames as usize * self.channels);
                    ring.extend(samples.chunks_exact(self.channels).map(|c| c.iter().sum::<f32>() / self.channels as f32));
                }
                self.reader.ReleaseBuffer(frames)?;
                received += frames;
            }
        }
        if ring.len() > WINDOW {
            ring.drain(..ring.len() - WINDOW);
        }
        Ok(received)
    }
}

impl Drop for Capture {
    fn drop(&mut self) {
        unsafe {
            let _ = self.client.Stop();
        }
    }
}

pub fn start(app: AppHandle) {
    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut capture: Option<Capture> = None;
        let mut ring: Vec<f32> = Vec::with_capacity(WINDOW * 2);
        let mut silent_ticks = 0u8;
        let mut was_quiet = false;
        loop {
            if !app.state::<AppState>().spectrum_wanted.load(Ordering::Relaxed) {
                capture = None;
                was_quiet = false;
                ring.clear();
                thread::sleep(Duration::from_millis(250));
                continue;
            }
            if capture.is_none() {
                capture = Capture::open().ok().flatten();
                if capture.is_none() {
                    thread::sleep(Duration::from_secs(2));
                    continue;
                }
            }
            thread::sleep(Duration::from_millis(33));
            let Some(c) = &capture else { continue };
            match c.drain(&mut ring) {
                // loopback delivers nothing during silence: let the bars fall instead of freezing
                Ok(0) => {
                    silent_ticks = silent_ticks.saturating_add(1);
                    if silent_ticks > 6 {
                        ring.clear();
                    }
                }
                Ok(_) => silent_ticks = 0,
                Err(_) => {
                    capture = None; // device changed
                    continue;
                }
            }
            let levels: Vec<f32> = BANDS.iter().map(|&f| band_level(&ring, c.rate, f)).collect();
            let quiet = levels.iter().all(|&l| l < 0.005);
            if !(quiet && was_quiet) {
                let _ = app.emit("spectrum", levels);
            }
            was_quiet = quiet;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tone_lights_its_own_band() {
        let rate = 48_000.0;
        let tone: Vec<f32> = (0..WINDOW).map(|i| (std::f32::consts::TAU * 1100.0 * i as f32 / rate).sin() * 0.3).collect();
        assert!(band_level(&tone, rate, 1100.0) > 0.8);
        assert!(band_level(&tone, rate, 8000.0) < 0.2);
    }
}

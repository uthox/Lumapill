//! "Now playing" through Windows media controls (Spotify, Yandex Music, browsers, …).
//!
//! Windows tells us when something changes, so the island reacts at once; a slow poll
//! only covers players that forget to raise their events.

use crate::{
    state::{lock, AppState},
    timeline::Anchor,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::{
    sync::mpsc::{self, RecvTimeoutError, Sender},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    Foundation::TypedEventHandler,
    Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager_,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Storage::Streams::DataReader,
    Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED},
};

/// Safety net for players that raise no events.
const FALLBACK_POLL: Duration = Duration::from_millis(1000);
/// Between two tracks some players report nothing for a moment.
const GAP_GRACE: Duration = Duration::from_millis(1200);
/// Players often publish the new cover a moment after the new title.
const ART_READS_MS: [u64; 5] = [0, 150, 500, 1200, 2500];

#[derive(Serialize, Clone, PartialEq, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source: String,
    pub playing: bool,
    /// seconds, as reported at `updated_at`
    pub position: f64,
    pub duration: f64,
    /// Unix milliseconds; the UI extrapolates from here while playing
    pub updated_at: f64,
}

pub enum MediaCommand {
    Toggle,
    Next,
    Previous,
    Seek(f64),
}

pub enum Message {
    Command(MediaCommand),
    /// playback state or timeline moved
    Changed,
    /// title, artist or cover changed
    Properties,
    /// a player appeared or disappeared
    Sessions,
}

/// Seconds between 1601-01-01 (WinRT DateTime) and 1970-01-01, in 100 ns ticks.
const UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;
const TICKS: f64 = 10_000_000.0;

fn now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

fn pretty_source(aumid: &str) -> String {
    let lower = aumid.to_lowercase();
    for (needle, name) in [
        ("spotify", "Spotify"),
        ("yandex.desktop.music", "Яндекс Музыка"),
        ("yandex.music", "Яндекс Музыка"),
        ("chrome", "Chrome"),
        ("msedge", "Edge"),
        ("firefox", "Firefox"),
        ("opera", "Opera"),
        ("brave", "Brave"),
        ("yandex", "Yandex Browser"),
    ] {
        if lower.contains(needle) {
            return name.to_string();
        }
    }
    let name = aumid.rsplit('!').next().unwrap_or(aumid).trim_end_matches(".exe");
    // Firefox and a few others report an opaque hash
    if name.len() >= 12 && name.chars().all(|c| c.is_ascii_hexdigit()) {
        "Browser".to_string()
    } else {
        name.to_string()
    }
}

fn is_playing(session: &Session) -> bool {
    session.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|s| s == Status::Playing)
}

/// Windows' "current" session may be a paused tab while another app plays: follow the one that plays.
fn pick_session(manager: &Manager_) -> Option<Session> {
    let current = manager.GetCurrentSession().ok();
    if current.as_ref().is_some_and(is_playing) {
        return current;
    }
    let playing = manager
        .GetSessions()
        .ok()
        .and_then(|list| list.into_iter().find(is_playing));
    playing.or(current)
}

fn read_art(session: &Session) -> Option<String> {
    let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.get().ok()?;
    let size = u32::try_from(stream.Size().ok()?).ok()?;
    if size == 0 || size > 4 * 1024 * 1024 {
        return None;
    }
    let mime = stream.ContentType().ok().map(|s| s.to_string()).filter(|s| s.starts_with("image/"));
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    reader.LoadAsync(size).ok()?.get().ok()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes).ok()?;
    Some(format!("data:{};base64,{}", mime.as_deref().unwrap_or("image/png"), STANDARD.encode(bytes)))
}

/// The cover travels on its own ("art" event), so a progress update never resends it.
fn read_state(session: &Session, anchor: &mut Option<(String, Anchor)>, was_playing: bool) -> Option<MediaState> {
    let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let playing = match session.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()) {
        // skipping tracks: do not blink to "paused" and back
        Ok(status) if status == Status::Changing => was_playing,
        Ok(status) => status == Status::Playing,
        Err(_) => false,
    };
    let mut state = MediaState {
        title,
        artist: props.Artist().map(|s| s.to_string()).unwrap_or_default(),
        album: props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default(),
        source: pretty_source(&session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default()),
        playing,
        ..Default::default()
    };
    let (mut position, mut stamp) = (0.0, 0.0);
    if let Ok(timeline) = session.GetTimelineProperties() {
        let raw = timeline.Position().map(|t| t.Duration).unwrap_or(0);
        let start = timeline.StartTime().map(|t| t.Duration).unwrap_or(0);
        let end = timeline.EndTime().map(|t| t.Duration).unwrap_or(0);
        position = (raw - start).max(0) as f64 / TICKS;
        state.duration = (end - start).max(0) as f64 / TICKS;
        if let Ok(updated) = timeline.LastUpdatedTime() {
            // some players leave this at zero
            stamp = ((updated.UniversalTime - UNIX_EPOCH_TICKS) as f64 / 10_000.0).max(0.0);
        }
    }
    let key = format!("{}\n{}\n{}", state.source, state.artist, state.title);
    let previous = anchor.take().filter(|(k, _)| *k == key).map(|(_, a)| a);
    let next = Anchor::next(previous, position, stamp, playing, now_ms());
    state.position = next.position;
    state.updated_at = next.at;
    *anchor = Some((key, next));
    Some(state)
}

/// Sends the request and returns at once; the player's events report the result.
fn run_command(session: &Session, command: MediaCommand) {
    let result = match command {
        MediaCommand::Toggle => session.TryTogglePlayPauseAsync().map(drop),
        MediaCommand::Next => session.TrySkipNextAsync().map(drop),
        MediaCommand::Previous => session.TrySkipPreviousAsync().map(drop),
        MediaCommand::Seek(seconds) => {
            let start = session.GetTimelineProperties().and_then(|t| t.StartTime()).map(|t| t.Duration).unwrap_or(0);
            session.TryChangePlaybackPositionAsync(start + (seconds.max(0.0) * TICKS) as i64).map(drop)
        }
    };
    if let Err(err) = result {
        eprintln!("media command failed: {err}");
    }
}

/// Event subscriptions of one player, removed when dropped.
struct Watch {
    session: Session,
    properties: Option<i64>,
    playback: Option<i64>,
    timeline: Option<i64>,
}

impl Watch {
    fn new(session: Session, tx: &Sender<Message>) -> Watch {
        let properties_tx = tx.clone();
        let playback_tx = tx.clone();
        let timeline_tx = tx.clone();
        let properties = session
            .MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                let _ = properties_tx.send(Message::Properties);
                Ok(())
            }))
            .ok();
        let playback = session
            .PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                let _ = playback_tx.send(Message::Changed);
                Ok(())
            }))
            .ok();
        let timeline = session
            .TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                let _ = timeline_tx.send(Message::Changed);
                Ok(())
            }))
            .ok();
        Watch { session, properties, playback, timeline }
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        if let Some(token) = self.properties {
            let _ = self.session.RemoveMediaPropertiesChanged(token);
        }
        if let Some(token) = self.playback {
            let _ = self.session.RemovePlaybackInfoChanged(token);
        }
        if let Some(token) = self.timeline {
            let _ = self.session.RemoveTimelinePropertiesChanged(token);
        }
    }
}

fn watch_all(manager: &Manager_, tx: &Sender<Message>) -> Vec<Watch> {
    manager.GetSessions().map(|list| list.into_iter().map(|s| Watch::new(s, tx)).collect()).unwrap_or_default()
}

fn publish_art(app: &AppHandle, art: Option<String>) {
    let state = app.state::<AppState>();
    if *lock(&state.art) != art {
        *lock(&state.art) = art.clone();
        let _ = app.emit("art", art);
    }
}

fn publish(app: &AppHandle, media: &Option<MediaState>) {
    *lock(&app.state::<AppState>().media) = media.clone();
    let _ = app.emit("media", media);
}

pub fn start(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<Message>();
    *lock(&app.state::<AppState>().media_tx) = Some(tx.clone());

    thread::spawn(move || {
        unsafe {
            let _ = RoInitialize(RO_INIT_MULTITHREADED);
        }
        let manager = match Manager_::RequestAsync().and_then(|op| op.get()) {
            Ok(m) => m,
            Err(err) => {
                eprintln!("Windows media controls are unavailable: {err}");
                return;
            }
        };

        let current_tx = tx.clone();
        let _ = manager.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
            let _ = current_tx.send(Message::Sessions);
            Ok(())
        }));
        let list_tx = tx.clone();
        let _ = manager.SessionsChanged(&TypedEventHandler::new(move |_, _| {
            let _ = list_tx.send(Message::Sessions);
            Ok(())
        }));
        let mut watches = watch_all(&manager, &tx);

        let mut anchor: Option<(String, Anchor)> = None;
        let mut last: Option<MediaState> = None;
        let mut track = String::new();
        let mut art_due: Vec<Instant> = Vec::new();
        let mut art_found = false;
        let mut missing_since: Option<Instant> = None;

        loop {
            let now = Instant::now();
            let next_art = art_due.iter().map(|t| t.saturating_duration_since(now)).min();
            let wait = if missing_since.is_some() {
                Duration::from_millis(100)
            } else {
                next_art.map_or(FALLBACK_POLL, |t| t.min(FALLBACK_POLL))
            };
            let mut message = match rx.recv_timeout(wait) {
                Ok(m) => Some(m),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => break,
            };
            // a burst of events needs only one read
            while let Some(m) = message {
                match m {
                    Message::Command(command) => {
                        if let Some(s) = pick_session(&manager) {
                            run_command(&s, command);
                        }
                    }
                    Message::Changed => {}
                    Message::Properties => art_due.push(Instant::now()),
                    Message::Sessions => watches = watch_all(&manager, &tx),
                }
                message = rx.try_recv().ok();
            }

            let session = pick_session(&manager);
            let was_playing = last.as_ref().is_some_and(|m| m.playing);
            let next = session.as_ref().and_then(|s| read_state(s, &mut anchor, was_playing));

            if next.is_none() && last.is_some() && session.is_some() {
                let since = *missing_since.get_or_insert_with(Instant::now);
                if since.elapsed() < GAP_GRACE {
                    continue;
                }
            }
            missing_since = None;

            let key = next.as_ref().map(|m| format!("{}\n{}\n{}", m.source, m.artist, m.title)).unwrap_or_default();
            if key != track {
                track = key;
                art_found = false;
                art_due.clear();
                if next.is_some() {
                    let start = Instant::now();
                    art_due.extend(ART_READS_MS.iter().map(|&ms| start + Duration::from_millis(ms)));
                } else {
                    publish_art(&app, None);
                }
            }

            // the title goes out first: reading the cover can take a while
            if next != last {
                publish(&app, &next);
                last = next;
            }

            let now = Instant::now();
            if art_due.iter().any(|t| *t <= now) {
                art_due.retain(|t| *t > now);
                if let Some(fresh) = session.as_ref().and_then(read_art) {
                    art_found = true;
                    publish_art(&app, Some(fresh));
                }
                if art_due.is_empty() && !art_found {
                    publish_art(&app, None);
                }
            }
        }
        drop(watches);
    });
}

pub fn send(app: &AppHandle, command: MediaCommand) {
    if let Some(tx) = lock(&app.state::<AppState>().media_tx).as_ref() {
        let _ = tx.send(Message::Command(command));
    }
}

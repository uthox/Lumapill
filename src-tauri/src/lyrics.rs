//! Synced lyrics from LRCLIB (lrclib.net, free, no key).
//! The title clean-up and result picking follow the logic of Atoll's `LyricsService.cs`
//! (MIT, © 2026 mykolaichechelnytskyi).

use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{
        mpsc::{self, Receiver},
        LazyLock, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Line {
    pub time: f64,
    pub text: String,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Lyrics {
    pub lines: Vec<Line>,
    pub synced: bool,
    pub instrumental: bool,
}

static CACHE: LazyLock<Mutex<HashMap<String, Lyrics>>> = LazyLock::new(Default::default);

fn re(pattern: &str) -> Regex {
    Regex::new(pattern).expect("static pattern")
}

static JUNK: LazyLock<Regex> = LazyLock::new(|| {
    re(r"(?i)\s*[\(\[][^\)\]]*(official|video|audio|lyric|clip|клип|visuali[sz]er|remaster|\bmv\b|\bhd\b|4k)[^\)\]]*[\)\]]")
});
static FEAT: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)\s*[\(\[](?:feat\.?|ft\.?|featuring|prod\.?|explicit|ost)\b[^\)\]]*[\)\]]"));
static VERSION: LazyLock<Regex> =
    LazyLock::new(|| re(r"(?i)\s+-\s+[^-]*(remaster|live|version|edit|mix|mono|stereo|acoustic|demo)[^-]*$"));
static DASH: LazyLock<Regex> = LazyLock::new(|| re(r"\s+[-–—]\s+"));
static STAMP: LazyLock<Regex> = LazyLock::new(|| re(r"\[(\d+):(\d+(?:[.:]\d+)?)\]"));
static OFFSET: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^\s*\[offset:\s*([+-]?\d+)\s*\]"));

/// Strips "(Official Video)" and friends, and splits YouTube-style "Artist - Song" titles.
pub fn clean(artist: &str, title: &str) -> (String, String) {
    let title = title.split(" | ").next().unwrap_or(title);
    let title = JUNK.replace_all(title, "");
    let title = FEAT.replace_all(&title, "");
    let title = VERSION.replace_all(&title, "").trim().to_string();
    let artist = artist.replace(" - Topic", "").trim().to_string();
    if let Some(m) = DASH.find(&title) {
        let (left, right) = (title[..m.start()].trim(), title[m.end()..].trim());
        if !left.is_empty() && !right.is_empty() {
            return (left.to_string(), right.to_string());
        }
    }
    (artist, title)
}

/// "[mm:ss.xx]text" lines, several stamps per line and the `[offset:]` tag supported.
pub fn parse_lrc(lrc: &str) -> Vec<Line> {
    let mut offset = 0.0;
    let mut out = Vec::new();
    for raw in lrc.lines() {
        if let Some(c) = OFFSET.captures(raw) {
            offset = c[1].parse::<f64>().unwrap_or(0.0) / 1000.0;
            continue;
        }
        let text = STAMP.replace_all(raw, "").trim().to_string();
        for c in STAMP.captures_iter(raw) {
            let minutes: f64 = c[1].parse().unwrap_or(0.0);
            let seconds: f64 = c[2].replace(':', ".").parse().unwrap_or(0.0);
            out.push(Line { time: minutes * 60.0 + seconds, text: text.clone() });
        }
    }
    for line in &mut out {
        line.time = (line.time - offset).max(0.0);
    }
    out.sort_by(|a, b| a.time.total_cmp(&b.time));
    out
}

fn from_record(record: &Value) -> Option<Lyrics> {
    if let Some(lines) = record["syncedLyrics"].as_str().map(parse_lrc).filter(|l| !l.is_empty()) {
        return Some(Lyrics { lines, synced: true, instrumental: false });
    }
    if let Some(plain) = record["plainLyrics"].as_str() {
        let lines: Vec<Line> = plain
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .map(|l| Line { time: 0.0, text: l.to_string() })
            .collect();
        if !lines.is_empty() {
            return Some(Lyrics { lines, synced: false, instrumental: false });
        }
    }
    record["instrumental"]
        .as_bool()
        .filter(|b| *b)
        .map(|_| Lyrics { instrumental: true, ..Default::default() })
}

/// The best search result of the same length (±2 s): synced beats plain.
pub fn pick_best(items: &[Value], duration: f64) -> Option<Lyrics> {
    items
        .iter()
        .filter(|item| {
            let d = item["duration"].as_f64().unwrap_or(0.0);
            duration <= 0.0 || d <= 0.0 || (d - duration).abs() <= 2.0
        })
        .filter_map(from_record)
        .max_by_key(rank)
}

fn rank(l: &Lyrics) -> u8 {
    if l.synced {
        3
    } else if !l.lines.is_empty() {
        2
    } else {
        1
    }
}

type Answer = (bool, Result<Option<Lyrics>, String>);

/// How long a synced search hit waits for the exact-match endpoint.
const EXACT_GRACE: Duration = Duration::from_millis(500);

/// Takes `(is_exact, answer)` pairs and returns as soon as a synced text is good enough.
fn choose(answers: Receiver<Answer>, grace: Duration) -> Result<Option<Lyrics>, String> {
    let mut best: Option<Lyrics> = None;
    let mut error = None;
    let mut deadline: Option<Instant> = None;
    loop {
        let answer = match deadline {
            Some(d) => answers.recv_timeout(d.saturating_duration_since(Instant::now())).ok(),
            None => answers.recv().ok(),
        };
        let Some((exact, answer)) = answer else { break };
        match answer {
            Ok(Some(found)) => {
                let better = best.as_ref().is_none_or(|b| rank(&found) > rank(b) || (exact && rank(&found) == rank(b)));
                if better {
                    let synced = found.synced;
                    best = Some(found);
                    if synced && exact {
                        break;
                    }
                    if synced {
                        deadline = Some(Instant::now() + grace);
                    }
                }
            }
            Ok(None) => {}
            Err(err) => error = Some(err),
        }
    }
    match (best, error) {
        (None, Some(err)) => Err(err),
        (best, _) => Ok(best),
    }
}

fn get_json(url: &str, query: &[(&str, &str)]) -> Result<Option<Value>, String> {
    let mut request = crate::net::agent().get(url);
    for (k, v) in query {
        request = request.query(k, v);
    }
    match request.call() {
        Ok(mut response) => response.body_mut().read_json::<Value>().map(Some).map_err(|e| e.to_string()),
        Err(ureq::Error::StatusCode(404)) => Ok(None),
        Err(err) => Err(err.to_string()),
    }
}

/// Blocking. `Ok(empty)` means "no lyrics exist"; `Err` is a network problem worth retrying.
pub fn fetch(artist: &str, title: &str, duration: f64) -> Result<Lyrics, String> {
    let (artist, title) = clean(artist, title);
    if title.is_empty() {
        return Ok(Lyrics::default());
    }
    let key = format!("{artist}\n{title}\n{}", (duration / 2.0).round());
    if let Some(hit) = crate::state::lock(&CACHE).get(&key) {
        return Ok(hit.clone());
    }

    let (tx, rx) = mpsc::channel();
    if !artist.is_empty() && duration > 0.0 {
        let (tx, artist, title) = (tx.clone(), artist.clone(), title.clone());
        thread::spawn(move || {
            let seconds = format!("{}", duration.round());
            let found = get_json(
                "https://lrclib.net/api/get",
                &[("track_name", &title), ("artist_name", &artist), ("duration", &seconds)],
            )
            .map(|v| v.as_ref().and_then(from_record));
            let _ = tx.send((true, found));
        });
    }
    let q = format!("{artist} {title}");
    thread::spawn(move || {
        let found = get_json("https://lrclib.net/api/search", &[("q", q.trim())])
            .map(|v| v.and_then(|v| v.as_array().and_then(|items| pick_best(items, duration))));
        let _ = tx.send((false, found));
    });
    let result = choose(rx, EXACT_GRACE)?;
    let lyrics = result.unwrap_or_default();
    let mut cache = crate::state::lock(&CACHE);
    if cache.len() > 40 {
        cache.clear();
    }
    cache.insert(key, lyrics.clone());
    Ok(lyrics)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn cleans_video_titles() {
        assert_eq!(clean("Channel", "Daft Punk - One More Time (Official Video)"), ("Daft Punk".into(), "One More Time".into()));
        assert_eq!(clean("Queen", "Bohemian Rhapsody - Remastered 2011"), ("Queen".into(), "Bohemian Rhapsody".into()));
    }

    #[test]
    fn parses_stamps_and_offset() {
        let lines = parse_lrc("[offset:+500]\n[00:02.50][01:00]La\n[ar:x]\n[00:01.00]First");
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0], Line { time: 0.5, text: "First".into() });
        assert_eq!(lines[2].time, 59.5);
    }

    #[test]
    fn prefers_synced_result_of_same_length() {
        let items = [
            json!({"duration": 100, "syncedLyrics": "[00:01.00]wrong length"}),
            json!({"duration": 200, "plainLyrics": "plain"}),
            json!({"duration": 201, "syncedLyrics": "[00:01.00]right"}),
        ];
        assert_eq!(pick_best(&items, 200.0).unwrap().lines[0].text, "right");
    }

    fn text(line: &str, synced: bool) -> Lyrics {
        Lyrics { lines: vec![Line { time: 0.0, text: line.into() }], synced, instrumental: false }
    }

    fn run(answers: Vec<Answer>) -> Result<Option<Lyrics>, String> {
        let (tx, rx) = mpsc::channel();
        answers.into_iter().for_each(|a| tx.send(a).unwrap());
        drop(tx);
        choose(rx, Duration::from_millis(5))
    }

    #[test]
    fn exact_match_beats_search_and_synced_beats_plain() {
        let got = run(vec![(false, Ok(Some(text("search", true)))), (true, Ok(Some(text("exact", true))))]);
        assert_eq!(got.unwrap().unwrap().lines[0].text, "exact");
        let got = run(vec![(true, Ok(Some(text("plain", false)))), (false, Ok(Some(text("synced", true))))]);
        assert_eq!(got.unwrap().unwrap().lines[0].text, "synced");
    }

    #[test]
    fn a_failed_request_is_an_error_only_without_any_text() {
        assert!(run(vec![(true, Err("offline".into())), (false, Ok(None))]).is_err());
        assert!(run(vec![(true, Err("offline".into())), (false, Ok(Some(text("a", false))))]).unwrap().is_some());
    }
}

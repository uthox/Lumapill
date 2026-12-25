//! Keeps the progress bar honest across pause and resume.
//!
//! Many players announce "paused" or "playing" before they refresh their timeline. Extrapolating
//! from that stale report makes the bar jump back on pause and leap forward on resume.

#[derive(Clone, Copy, Debug)]
pub struct Anchor {
    reported: (f64, f64),
    playing: bool,
    /// seconds into the track at the moment `at`
    pub position: f64,
    /// Unix milliseconds
    pub at: f64,
}

impl Anchor {
    /// `position` and `stamp` are what the player reports; `stamp` is 0 when it gives none.
    pub fn next(previous: Option<Anchor>, position: f64, stamp: f64, playing: bool, now: f64) -> Anchor {
        let reported = (position, stamp);
        match previous {
            Some(a) if a.reported == reported => {
                if a.playing == playing {
                    a
                } else {
                    let elapsed = if a.playing { (now - a.at).max(0.0) / 1000.0 } else { 0.0 };
                    Anchor { reported, playing, position: a.position + elapsed, at: now }
                }
            }
            _ => {
                let at = if stamp > 0.0 && stamp <= now + 1000.0 { stamp } else { now };
                Anchor { reported, playing, position, at }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pause_with_a_stale_report_keeps_the_place() {
        let a = Anchor::next(None, 10.0, 1_000.0, true, 1_000.0);
        let paused = Anchor::next(Some(a), 10.0, 1_000.0, false, 6_000.0);
        assert_eq!((paused.position, paused.at), (15.0, 6_000.0));
    }

    #[test]
    fn resume_does_not_count_the_pause() {
        let a = Anchor::next(None, 15.0, 1_000.0, false, 1_000.0);
        let playing = Anchor::next(Some(a), 15.0, 1_000.0, true, 61_000.0);
        assert_eq!((playing.position, playing.at), (15.0, 61_000.0));
        // and the anchor stays put while nothing changes
        assert_eq!(Anchor::next(Some(playing), 15.0, 1_000.0, true, 70_000.0).at, 61_000.0);
    }

    #[test]
    fn a_fresh_report_wins() {
        let a = Anchor::next(None, 15.0, 1_000.0, true, 1_000.0);
        let seeked = Anchor::next(Some(a), 90.0, 4_000.0, true, 4_100.0);
        assert_eq!((seeked.position, seeked.at), (90.0, 4_000.0));
    }
}

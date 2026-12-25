// Player state on screen. A click changes the picture at once; the player's own report
// confirms it a moment later, or the picture falls back if the player ignored the click.
import { bridge } from "./bridge";
import { getState, setState } from "./store";
import type { MediaState } from "./types";

export type Track = Omit<MediaState, "art">;

/** What a click is expected to change. */
export interface Expectation {
  playing?: boolean;
  position?: number;
  /** skipping: any other track, or this one back at its start */
  skip?: boolean;
}

export const positionAt = (m: Track, now: number) => {
  const p = m.position + (m.playing ? Math.max(0, now - m.updatedAt) / 1000 : 0);
  return m.duration > 0 ? Math.min(p, m.duration) : p;
};

const sameTrack = (a: Track, b: Track) => a.title === b.title && a.artist === b.artist && a.source === b.source;

/** Decides what to show while a click is still unconfirmed. */
export function reconcile(shown: Track, report: Track, expected: Expectation, now: number): { media: Track; confirmed: boolean } {
  if (!sameTrack(shown, report)) return { media: report, confirmed: true };
  const playingOk = expected.playing === undefined || report.playing === expected.playing;
  const positionOk =
    expected.skip ? positionAt(report, now) < 3 : expected.position === undefined || Math.abs(positionAt(report, now) - positionAt(shown, now)) < 2.5;
  if (playingOk && positionOk) return { media: report, confirmed: true };
  return { media: { ...report, playing: shown.playing, position: shown.position, updatedAt: shown.updatedAt }, confirmed: false };
}

const PATIENCE = 1500;
let art: string | null = null;
let latest: Track | null = null;
let expected: Expectation | null = null;
let timer: number | undefined;

const show = (track: Track | null) => setState({ media: track ? { ...track, art } : null });

function settle() {
  window.clearTimeout(timer);
  expected = null;
}

export function receiveArt(next: string | null) {
  art = next;
  const shown = getState().media;
  if (shown) show(shown);
}

export function receiveMedia(report: Track | null) {
  latest = report;
  const shown = getState().media;
  if (!report || !shown || !expected) {
    settle();
    return show(report);
  }
  const { media, confirmed } = reconcile(shown, report, expected, Date.now());
  if (confirmed) settle();
  show(media);
}

export function control(action: "toggle" | "next" | "previous" | "seek", value?: number) {
  void bridge.invoke("media_control", { action, value });
  const shown = getState().media;
  if (!shown) return;
  const now = Date.now();
  const here = { ...shown, updatedAt: now, position: positionAt(shown, now) };
  if (action === "toggle") {
    here.playing = !shown.playing;
    expected = { playing: here.playing };
  } else if (action === "seek") {
    here.position = value ?? 0;
    expected = { position: here.position };
  } else {
    here.position = 0;
    expected = { skip: true };
  }
  show(here);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    expected = null;
    show(latest);
  }, PATIENCE);
}

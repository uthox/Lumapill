import { getState, setState, showToast, type TimerState, type WatchState } from "./store";

export const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;

export const timeLeft = (t: TimerState, now = Date.now()) =>
  t.endAt === null ? t.left : Math.max(0, Math.ceil((t.endAt - now) / 1000));

export const elapsed = (w: WatchState, now = Date.now()) => w.total + (w.startedAt === null ? 0 : now - w.startedAt);

const clamp = (s: number) => Math.min(MAX_SECONDS, Math.max(0, Math.round(s)));

export const timer = {
  set(seconds: number) {
    const duration = clamp(seconds);
    setState({ timer: { duration, left: duration, endAt: null, active: false } });
  },
  add(seconds: number) {
    const t = getState().timer;
    if (!t.active) return timer.set(t.left + seconds);
    const left = clamp(timeLeft(t) + seconds);
    const duration = Math.max(t.duration, left);
    setState({ timer: { duration, left, active: true, endAt: t.endAt === null ? null : Date.now() + left * 1000 } });
  },
  start() {
    const t = getState().timer;
    const left = t.left > 0 ? t.left : t.duration;
    if (left <= 0) return;
    const duration = t.active ? t.duration : left;
    setState({ timer: { duration, left, active: true, endAt: Date.now() + left * 1000 } });
  },
  pause() {
    const t = getState().timer;
    setState({ timer: { ...t, left: timeLeft(t), endAt: null } });
  },
  reset() {
    timer.set(getState().timer.duration);
  },
};

export const stopwatch = {
  start() {
    setState((s) => ({ watch: { ...s.watch, startedAt: Date.now() } }));
  },
  pause() {
    setState((s) => ({ watch: { ...s.watch, total: elapsed(s.watch), startedAt: null } }));
  },
  lap() {
    setState((s) => ({ watch: { ...s.watch, laps: [elapsed(s.watch), ...s.watch.laps].slice(0, 30) } }));
  },
  reset() {
    setState({ watch: { startedAt: null, total: 0, laps: [] } });
  },
};

function beep() {
  try {
    const audio = new AudioContext();
    [0, 0.25, 0.5].forEach((at) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.18, audio.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.18);
      osc.connect(gain).connect(audio.destination);
      osc.start(audio.currentTime + at);
      osc.stop(audio.currentTime + at + 0.2);
    });
    window.setTimeout(() => void audio.close(), 1200);
  } catch {
    // no audio device: the on-screen toast is enough
  }
}

/** Schedules the end of the running timer; nothing ticks while it waits. */
export function watchTimer(t: TimerState): (() => void) | undefined {
  if (t.endAt === null) return;
  const id = window.setTimeout(
    () => {
      timer.reset();
      beep();
      showToast({ kind: "timer" }, 6000);
    },
    Math.max(0, t.endAt - Date.now()),
  );
  return () => window.clearTimeout(id);
}

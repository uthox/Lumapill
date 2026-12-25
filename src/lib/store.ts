import { useSyncExternalStore } from "react";
import { bridge } from "./bridge";
import { DEFAULT_CONFIG } from "./defaults";
import type { ActiveApp, Config, Look, MediaState, SaveResult, SettingsPage, Tab, Toast, ToolPage } from "./types";

export interface TimerState {
  duration: number; // seconds chosen by the user
  endAt: number | null; // ms, while running
  left: number; // seconds, while stopped
  active: boolean; // started and not reset
}

export interface WatchState {
  startedAt: number | null;
  total: number; // ms accumulated before startedAt
  laps: number[];
}

export interface State {
  ready: boolean;
  version: string;
  config: Config;
  media: MediaState | null;
  apps: ActiveApp[];
  hidden: boolean;
  ghost: boolean;
  expanded: boolean;
  tab: Tab;
  toolPage: ToolPage;
  settingsPage: SettingsPage;
  clockMode: "timer" | "stopwatch";
  timer: TimerState;
  watch: WatchState;
  toast: Toast | null;
  shelf: string[];
  failedHotkeys: string[];
  recording: boolean;
  /** > 0 while something (a dialog, a drag, a capture) must keep the hub open */
  holds: number;
}

const CACHE_KEY = "island.config";

function cachedConfig(): Config {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Config;
      return { ...DEFAULT_CONFIG, ...saved, look: { ...DEFAULT_CONFIG.look, ...saved.look } };
    }
  } catch {
    // storage unavailable or corrupted: config.json is the source of truth anyway
  }
  return DEFAULT_CONFIG;
}

function mirror(config: Config) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(config));
  } catch {
    // only a first-paint cache
  }
}

let state: State = {
  ready: false,
  version: "",
  config: cachedConfig(),
  media: null,
  apps: [],
  hidden: false,
  ghost: false,
  expanded: false,
  tab: "player",
  toolPage: "clipboard",
  settingsPage: "general",
  clockMode: "timer",
  timer: { duration: 25 * 60, endAt: null, left: 25 * 60, active: false },
  watch: { startedAt: null, total: 0, laps: [] },
  toast: null,
  shelf: [],
  failedHotkeys: [],
  recording: false,
  holds: 0,
};

const listeners = new Set<() => void>();

export const getState = () => state;

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

// ---- config persistence -------------------------------------------------

let pending: number | undefined;
let revision = 0;

async function persist() {
  window.clearTimeout(pending);
  pending = undefined;
  const sent = revision;
  const result = await bridge.invoke<SaveResult>("save_config", { config: state.config });
  if (result.failedHotkeys) setState({ failedHotkeys: result.failedHotkeys });
  // take Rust's sanitized copy unless the user kept editing meanwhile
  if (sent === revision) {
    setState({ config: result.config });
    mirror(result.config);
  }
}

/** Applies a change on screen at once and writes config.json shortly after. */
export function updateConfig(patch: Partial<Config> | ((c: Config) => Partial<Config>)): void {
  const config = { ...state.config, ...(typeof patch === "function" ? patch(state.config) : patch) };
  revision++;
  setState({ config });
  mirror(config);
  window.clearTimeout(pending);
  pending = window.setTimeout(() => void persist(), 220);
}

export const flushConfig = () => (pending === undefined ? Promise.resolve() : persist());

/** A hand-made change to the look leaves the theme preset. */
export function updateLook(patch: Partial<Look>) {
  updateConfig((c) => ({ look: { ...c.look, ...patch }, theme: "custom" }));
}

/** A config pushed by Rust (drag, tray "reset"). */
export function receiveConfig(incoming: Config) {
  const config =
    pending === undefined
      ? incoming
      : { ...state.config, position: incoming.position, look: incoming.look, theme: incoming.theme };
  setState({ config });
  mirror(config);
}

export function hydrate(config: Config) {
  setState({ config, ready: true });
  mirror(config);
}

export const hold = () => {
  setState((s) => ({ holds: s.holds + 1 }));
  let released = false;
  return () => {
    if (!released) {
      released = true;
      setState((s) => ({ holds: Math.max(0, s.holds - 1) }));
    }
  };
};

let toastTimer: number | undefined;
export function showToast(toast: Toast, ms = 1800) {
  window.clearTimeout(toastTimer);
  setState({ toast });
  toastTimer = window.setTimeout(() => setState({ toast: null }), ms);
}

export const openTab = (tab: Tab) => setState({ expanded: true, tab });

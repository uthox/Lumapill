// Development-only fake backend (never part of the release bundle).
import type { Bridge } from "./bridge";
import { DEFAULT_CONFIG } from "./defaults";
import type { Config, Snapshot } from "./types";

export function mockBridge(): Bridge {
  const handlers = new Map<string, Set<(p: unknown) => void>>();
  const emit = (event: string, payload: unknown) => handlers.get(event)?.forEach((h) => h(payload));
  const params = new URLSearchParams(location.search);
  let config: Config = structuredClone(DEFAULT_CONFIG);
  const art =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff5f8f"/><stop offset="1" stop-color="#4b2bd6"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="150" cy="150" r="70" fill="#fff" fill-opacity=".2"/></svg>',
    );
  let media = params.has("nomedia")
    ? null
    : { title: "Night Drive", artist: "Demo Artist", album: "Preview", source: "Spotify", playing: true, position: 42, duration: 214, updatedAt: Date.now() };
  const apps = (params.get("apps") ?? "").split(",").filter(Boolean).map((id) => ({ id, exe: null }));

  window.addEventListener("mousemove", (e) => emit("cursor", { x: e.clientX, y: e.clientY, inside: true, near: true }));
  Object.assign(window, { __emit: emit });

  return {
    async invoke<T>(command: string, args?: Record<string, unknown>) {
      const answers: Record<string, () => unknown> = {
        get_snapshot: () => ({ config, media, art: media ? art : null, apps, hidden: false, failedHotkeys: [], version: "1.0.0" }) satisfies Snapshot,
        media_control: () => {
          if (!media) return;
          const now = Date.now();
          const at = media.playing ? media.position + (now - media.updatedAt) / 1000 : media.position;
          const action = args!.action;
          const position = action === "seek" ? (args!.value as number) : action === "toggle" ? at : 0;
          media = { ...media, position, updatedAt: now, playing: action === "toggle" ? !media.playing : media.playing };
          setTimeout(() => emit("media", media), 80);
        },
        save_config: () => {
          config = args!.config as Config;
          return { config, failedHotkeys: null };
        },
        reset_appearance: () => ({ ...config, look: DEFAULT_CONFIG.look, position: DEFAULT_CONFIG.position, theme: "custom" }),
        suspend_hotkeys: () => [],
        clipboard_list: () => [
          { id: 3, preview: "https://github.com/Fuwni/dynamic-island-windows", chars: 47 },
          { id: 2, preview: "cargo build --release", chars: 21 },
          { id: 1, preview: "Привет! Это пример текста из буфера обмена.", chars: 43 },
        ],
        get_lyrics: () => ({
          synced: true,
          instrumental: false,
          lines: ["City lights are passing by", "Radio is playing low", "Every corner knows my name", "I keep driving through the night", "Nothing left to say tonight", "Just the engine and the sky"].map((text, i) => ({ time: 30 + i * 8, text })),
        }),
        get_weather: () => ({ place: "Omsk", temperature: -18, feelsLike: -24, code: 71, isDay: true, humidity: 82, wind: 3.4, max: -15, min: -23 }),
        capture: () => "Recognised text appears here.",
      };
      if (command === "set_stats" && args?.on) {
        setTimeout(() => emit("system", { cpu: 23, ram: 58, volume: { level: 0.6, muted: false }, battery: { percent: 84, charging: true } }), 100);
      }
      return answers[command]?.() as T;
    },
    async listen<T>(event: string, handler: (payload: T) => void) {
      const set = handlers.get(event) ?? new Set();
      handlers.set(event, set);
      set.add(handler as (p: unknown) => void);
      return () => void set.delete(handler as (p: unknown) => void);
    },
    fileUrl: (path) => path,
    onFileDrop: async () => () => {},
    dragOut: async () => {},
  };
}

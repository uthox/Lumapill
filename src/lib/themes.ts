import { updateConfig } from "./store";
import type { Look } from "./types";

type ThemeLook = Pick<
  Look,
  "shape" | "radius" | "border" | "borderBrightness" | "accent" | "background" | "colors" | "angle" | "flow" | "opacity" | "musicSync"
>;

const base: ThemeLook = {
  shape: "pill",
  radius: 18,
  border: "glass",
  borderBrightness: 0.8,
  accent: "#8b5cf6",
  background: "gradient",
  colors: ["#12121a", "#1d1d2b"],
  angle: 135,
  flow: false,
  opacity: 0.92,
  musicSync: false,
};

const theme = (id: string, name: string, look: Partial<ThemeLook>) => ({ id, name, look: { ...base, ...look } });

export const THEMES = [
  theme("violet-wave", "Liquid Violet Wave", { shape: "wave", border: "neon", accent: "#e9d5ff", colors: ["#240b4a", "#5b21b6", "#8b3fd9"], flow: true, opacity: 0.95 }),
  theme("golden-gate", "macOS 27 Golden Gate", { shape: "notch", radius: 16, accent: "#ff6a3d", background: "glass", colors: ["#1a0f0c", "#3a1710"], opacity: 0.96, borderBrightness: 0.55 }),
  theme("cyberpunk", "Cyberpunk Synthwave", { shape: "squircle", radius: 12, border: "double", borderBrightness: 1, accent: "#22d3ee", colors: ["#120326", "#3b0a57", "#8a1254"], angle: 100 }),
  theme("aurora", "Aurora Flow", { accent: "#34d399", colors: ["#06231f", "#0f6b63", "#3730a3"], angle: 120, flow: true }),
  theme("music-sync", "Music Sync", { border: "neon", accent: "#f472b6", colors: ["#1b1030", "#46215f"], flow: true, musicSync: true }),
  theme("frost", "visionOS Frost", { shape: "squircle", radius: 20, accent: "#bfe3ff", colors: ["#1f2b3b", "#3d546e", "#587593"], angle: 160, borderBrightness: 1, opacity: 0.9 }),
  theme("stealth", "Stealth Minimal", { border: "none", accent: "#a1a1aa", background: "glass", opacity: 0.97 }),
  theme("sunset", "Sunset Wave", { shape: "wave", accent: "#fb923c", colors: ["#3b0d2e", "#8f2f5b", "#c2620c"], angle: 105, flow: true, opacity: 0.95 }),
];

export function applyTheme(id: string) {
  const found = THEMES.find((t) => t.id === id);
  if (found) updateConfig((c) => ({ theme: id, look: { ...c.look, ...found.look } }));
}

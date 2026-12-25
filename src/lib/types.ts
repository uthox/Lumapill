// Mirrors the Rust structures (serde camelCase).
export type Lang = "en" | "ru";
export type Shape = "pill" | "notch" | "wave" | "squircle";
export type Border = "glass" | "neon" | "double" | "rainbow" | "none";
export type Background = "glass" | "gradient" | "image";

export interface Look {
  shape: Shape;
  width: number;
  height: number;
  radius: number;
  scale: number;
  border: Border;
  borderBrightness: number;
  accent: string;
  background: Background;
  colors: string[];
  angle: number;
  flow: boolean;
  image: string;
  imageDim: number;
  imageBlur: number;
  opacity: number;
  musicSync: boolean;
}

export interface AppRule {
  id: string;
  name: string;
  kind: "timer" | "media" | "app";
  exe: string[];
  titles: string[];
  icon: string;
  color: string;
  enabled: boolean;
}

export interface Position {
  preset: "center" | "left" | "right";
  offsetX: number;
  offsetY: number;
}

export interface Hotkeys {
  toggle: string;
  expand: string;
  playPause: string;
}

export interface Config {
  version: number;
  language: Lang;
  theme: string;
  look: Look;
  apps: AppRule[];
  pinned: string;
  position: Position;
  hotkeys: Hotkeys;
  ghostOnAlt: boolean;
  hideInFullscreen: boolean;
  collapseOnLeave: boolean;
  liveToasts: boolean;
  clipboardHistory: boolean;
  customAvatar: string;
  notes: string;
  weatherCity: string;
}

export interface MediaState {
  title: string;
  artist: string;
  album: string;
  source: string;
  playing: boolean;
  position: number;
  duration: number;
  updatedAt: number;
  art: string | null;
}

export interface ActiveApp {
  id: string;
  exe: string | null;
}

export interface Battery {
  percent: number;
  charging: boolean;
}

export interface Stats {
  cpu: number;
  ram: number;
  volume: { level: number; muted: boolean } | null;
  battery: Battery | null;
}

export type Toast =
  | { kind: "volume"; level: number; muted: boolean }
  | { kind: "battery"; percent: number; charging: boolean }
  | { kind: "timer" }
  | { kind: "text"; text: string };

export interface Cursor {
  x: number;
  y: number;
  inside: boolean;
  near: boolean;
}

export interface Lyrics {
  lines: { time: number; text: string }[];
  synced: boolean;
  instrumental: boolean;
}

export interface Weather {
  place: string;
  temperature: number;
  feelsLike: number;
  code: number;
  isDay: boolean;
  humidity: number;
  wind: number;
  max: number;
  min: number;
}

export interface ClipPreview {
  id: number;
  preview: string;
  chars: number;
}

export interface Snapshot {
  config: Config;
  media: Omit<MediaState, "art"> | null;
  art: string | null;
  apps: ActiveApp[];
  hidden: boolean;
  failedHotkeys: string[];
  version: string;
}

export interface SaveResult {
  config: Config;
  failedHotkeys: string[] | null;
}

export type Tab = "player" | "timer" | "tools" | "settings" | "about";
export type ToolPage = "clipboard" | "notes" | "shelf" | "capture" | "system" | "weather";
export type SettingsPage = "general" | "apps" | "themes" | "design" | "keys";

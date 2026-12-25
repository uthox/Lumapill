import type { Shape } from "./types";

export const NOTCH_EAR = 10;
export const WAVE_DEPTH = 6;

export interface Outline {
  /** closed area */
  area: string;
  /** what gets the rim (the notch has none along the screen edge) */
  edge: string;
}

const n = (v: number) => Math.round(v * 100) / 100;

/** MacBook notch: concave "ears" that flow into the screen edge. `w` includes both ears. */
function notch(w: number, h: number, r: number): Outline {
  const e = Math.min(NOTCH_EAR, h / 3);
  r = Math.min(r, h - e, (w - 2 * e) / 2);
  const edge = `M0 0 A${n(e)} ${n(e)} 0 0 1 ${n(e)} ${n(e)} V${n(h - r)} A${n(r)} ${n(r)} 0 0 0 ${n(e + r)} ${n(h)} H${n(w - e - r)} A${n(r)} ${n(r)} 0 0 0 ${n(w - e)} ${n(h - r)} V${n(e)} A${n(e)} ${n(e)} 0 0 1 ${n(w)} 0`;
  return { area: `${edge} Z`, edge };
}

/** Liquid wave: a capsule whose lower side ripples. */
function wave(w: number, h: number, r: number): Outline {
  r = Math.min(r, (h - WAVE_DEPTH) / 2, w / 2);
  const mid = h - WAVE_DEPTH / 2;
  const span = w - 2 * r;
  const count = Math.max(2, Math.round(span / 46)) * 2;
  const step = span / count;
  let ripple = "";
  for (let i = 0; i < count; i++) {
    const x = w - r - step * i;
    const crest = mid + (i % 2 === 0 ? WAVE_DEPTH : -WAVE_DEPTH) * 0.75;
    ripple += ` C${n(x - step / 3)} ${n(crest)} ${n(x - (step * 2) / 3)} ${n(crest)} ${n(x - step)} ${n(mid)}`;
  }
  const area = `M${n(r)} 0 H${n(w - r)} A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)} V${n(mid - r)} A${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(mid)}${ripple} A${n(r)} ${n(r)} 0 0 1 0 ${n(mid - r)} V${n(r)} A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0 Z`;
  return { area, edge: area };
}

/** Continuous-curvature corners (superellipse look). */
function squircle(w: number, h: number, r: number): Outline {
  const c = Math.min(r * 1.45, h / 2, w / 2);
  const k = c * 0.18;
  const area = `M${n(c)} 0 H${n(w - c)} C${n(w - k)} 0 ${n(w)} ${n(k)} ${n(w)} ${n(c)} V${n(h - c)} C${n(w)} ${n(h - k)} ${n(w - k)} ${n(h)} ${n(w - c)} ${n(h)} H${n(c)} C${n(k)} ${n(h)} 0 ${n(h - k)} 0 ${n(h - c)} V${n(c)} C0 ${n(k)} ${n(k)} 0 ${n(c)} 0 Z`;
  return { area, edge: area };
}

/** `null` means "a plain CSS capsule". */
export function outline(shape: Shape, w: number, h: number, r: number): Outline | null {
  if (shape === "notch") return notch(w, h, r);
  if (shape === "wave") return wave(w, h, r);
  if (shape === "squircle") return squircle(w, h, r);
  return null;
}

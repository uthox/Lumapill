const two = (n: number) => String(n).padStart(2, "0");

export function clock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export function stopwatchText(ms: number) {
  return `${clock(ms / 1000)}.${two(Math.floor((ms % 1000) / 10))}`;
}

export const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

export const prettyKeys = (combo: string) =>
  combo
    .split("+")
    .map((k) => k.replace(/^Key|^Digit/, "").replace("Super", "Win").replace("Arrow", ""))
    .join(" + ");

const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

export function hslToHex(h: number, s: number, l: number) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return toHex(f(0), f(8), f(4));
}

export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, Math.round(l * 100)];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}

export interface Palette {
  accent: string;
  colors: string[];
}

/** "Chameleon": the most vivid hue of the album cover, darkened so white text stays readable. */
export function paletteFromImage(src: string): Promise<Palette | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 24;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return resolve(null);
      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      let best: [number, number, number] = [260, 30, 50];
      let score = -1;
      for (let i = 0; i < data.length; i += 4) {
        const hsl = hexToHsl(toHex(data[i], data[i + 1], data[i + 2]));
        const vivid = hsl[1] * (1 - Math.abs(hsl[2] - 55) / 55);
        if (vivid > score) [best, score] = [hsl, vivid];
      }
      const [h, s] = best;
      const sat = Math.max(35, Math.min(85, s));
      resolve({
        accent: hslToHex(h, sat, 68),
        colors: [hslToHex(h, sat, 12), hslToHex(h, sat, 28), hslToHex((h + 40) % 360, sat, 22)],
      });
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

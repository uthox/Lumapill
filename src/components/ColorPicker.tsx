import { useEffect, useState } from "react";
import { hexToHsl, hslToHex } from "../lib/color";
import { useT } from "../lib/i18n";
import { Slider } from "./ui";

const SWATCHES = ["#0c0c12", "#1f2b3b", "#240b4a", "#6d28d9", "#a855f7", "#3730a3", "#2563eb", "#0ea5e9", "#0f766e", "#16a34a", "#f59e0b", "#ea580c", "#dc2626", "#be185d", "#f472b6", "#e5e7eb"];

/**
 * Built in on purpose: the native colour dialog is a separate window, and a click in it
 * would count as a click outside the island.
 */
export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const t = useT();
  const [hsl, setHsl] = useState(() => hexToHsl(value));
  const [text, setText] = useState(value);
  useEffect(() => {
    setText(value);
    // keep the sliders where they are when the colour came from them (hue survives s = 0)
    setHsl((old) => (hslToHex(...old) === value ? old : hexToHsl(value)));
  }, [value]);

  const slide = (i: number, v: number) => {
    const next: [number, number, number] = [...hsl];
    next[i] = v;
    setHsl(next);
    onChange(hslToHex(...next));
  };

  return (
    <div className="card space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {SWATCHES.map((c) => (
          <button key={c} type="button" aria-label={c} className="swatch" style={{ background: c }} onClick={() => onChange(c)} />
        ))}
        <input
          className="field w-20 !py-0.5 text-[11px]"
          value={text}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
        />
      </div>
      <Slider label={t("hue")} value={hsl[0]} min={0} max={359} onChange={(v) => slide(0, v)} />
      <Slider label={t("saturation")} value={hsl[1]} min={0} max={100} unit="%" onChange={(v) => slide(1, v)} />
      <Slider label={t("lightness")} value={hsl[2]} min={0} max={100} unit="%" onChange={(v) => slide(2, v)} />
    </div>
  );
}

import { useState } from "react";
import { useT, type Key } from "../../lib/i18n";
import { pickImage } from "../../lib/pickImage";
import { updateLook, useStore } from "../../lib/store";
import { applyTheme, THEMES } from "../../lib/themes";
import { fileName } from "../../lib/format";
import type { Background, Border, Shape } from "../../lib/types";
import { ColorPicker } from "../../components/ColorPicker";
import { Button, Segmented, Slider, Toggle } from "../../components/ui";

export function Themes() {
  const current = useStore((s) => s.config.theme);
  return (
    <div className="grid grid-cols-2 gap-2">
      {THEMES.map((theme) => (
        <button key={theme.id} type="button" aria-pressed={current === theme.id} className={`theme-card ${current === theme.id ? "selected" : ""}`} onClick={() => applyTheme(theme.id)}>
          <span
            className="h-5 w-16 shrink-0"
            style={{
              background: theme.look.background === "gradient" ? `linear-gradient(${theme.look.angle}deg, ${theme.look.colors.join(",")})` : "#0c0c12",
              borderRadius: theme.look.shape === "notch" ? "0 0 10px 10px" : theme.look.shape === "squircle" ? 7 : theme.look.shape === "wave" ? "10px 10px 14px 6px" : 99,
              boxShadow:
                theme.look.border === "neon" ? `0 0 8px ${theme.look.accent}, inset 0 0 0 1px ${theme.look.accent}`
                : theme.look.border === "double" ? `inset 0 0 0 1px ${theme.look.accent}, inset 0 0 0 3px #000, inset 0 0 0 4px #fff6`
                : theme.look.border === "none" ? "none" : "inset 0 0 0 1px #fff4",
            }}
          />
          <span className="text-left leading-tight">{theme.name}</span>
        </button>
      ))}
    </div>
  );
}

const SHAPES: { value: Shape; label: string }[] = [
  { value: "pill", label: "Pill" },
  { value: "notch", label: "Notch" },
  { value: "wave", label: "Liquid Wave" },
  { value: "squircle", label: "Squircle" },
];

const BORDERS: { value: Border; label: string }[] = [
  { value: "glass", label: "Glass Rim" },
  { value: "neon", label: "Neon Glow" },
  { value: "double", label: "Double" },
  { value: "rainbow", label: "Rainbow Flow" },
  { value: "none", label: "None" },
];

const percent = (v: number) => `${Math.round(v * 100)}%`;

export function Design() {
  const t = useT();
  const look = useStore((s) => s.config.look);
  const [editing, setEditing] = useState<number | "accent" | null>(null);
  const heading = (key: Key) => <h3 className="heading">{t(key)}</h3>;
  const chooseImage = () => void pickImage("background").then((image) => image && updateLook({ image, background: "image" }));

  return (
    <div className="space-y-2">
      {heading("shape")}
      <Segmented value={look.shape} options={SHAPES} onChange={(shape) => updateLook({ shape })} />
      <Slider label={t("width")} value={look.width} min={130} max={300} unit="px" onChange={(width) => updateLook({ width })} />
      <Slider label={t("height")} value={look.height} min={30} max={52} unit="px" onChange={(height) => updateLook({ height })} />
      <Slider label={t("radius")} value={look.radius} min={6} max={28} unit="px" onChange={(radius) => updateLook({ radius })} />
      <Slider label={t("scale")} value={look.scale} min={0.8} max={1.3} step={0.05} format={percent} onChange={(scale) => updateLook({ scale })} />

      {heading("border")}
      <Segmented value={look.border} options={BORDERS} onChange={(border) => updateLook({ border })} />
      <Slider label={t("brightness")} value={look.borderBrightness} min={0} max={1} step={0.05} format={percent} onChange={(borderBrightness) => updateLook({ borderBrightness })} />

      {heading("background")}
      <Segmented<Background>
        value={look.background}
        options={[{ value: "glass", label: t("glass") }, { value: "gradient", label: t("gradient") }, { value: "image", label: t("image") }]}
        onChange={(background) => updateLook({ background })}
      />
      <Slider label={t("opacity")} value={look.opacity} min={0.55} max={1} step={0.01} format={percent} onChange={(opacity) => updateLook({ opacity })} />

      {look.background === "gradient" && (
        <>
          <div className="row">
            <span>{t("colors")}</span>
            <span className="flex items-center gap-1.5">
              {look.colors.map((c, i) => (
                <button key={i} type="button" aria-label={`${t("colors")} ${i + 1}`} className={`swatch ${editing === i ? "swatch-on" : ""}`} style={{ background: c }} onClick={() => setEditing(editing === i ? null : i)} />
              ))}
              {look.colors.length < 3 ? (
                <button type="button" className="mini" onClick={() => updateLook({ colors: [...look.colors, look.accent] })}>+</button>
              ) : (
                <button type="button" className="mini" onClick={() => { updateLook({ colors: look.colors.slice(0, 2) }); setEditing(null); }}>−</button>
              )}
            </span>
          </div>
          {typeof editing === "number" && look.colors[editing] && (
            <ColorPicker key={editing} value={look.colors[editing]} onChange={(hex) => updateLook({ colors: look.colors.map((c, i) => (i === editing ? hex : c)) })} />
          )}
          <Slider label={t("angle")} value={look.angle} min={0} max={360} unit="°" onChange={(angle) => updateLook({ angle })} />
          <Toggle label={t("flow")} value={look.flow} onChange={(flow) => updateLook({ flow })} />
        </>
      )}

      {look.background === "image" && (
        <>
          <div className="row">
            <span className="min-w-0 truncate text-white/55">{look.image ? fileName(look.image) : t("noImage")}</span>
            <Button small onClick={chooseImage}>{t("chooseImage")}</Button>
          </div>
          <Slider label={t("dim")} value={look.imageDim} min={0} max={0.9} step={0.05} format={percent} onChange={(imageDim) => updateLook({ imageDim })} />
          <Slider label={t("blur")} value={look.imageBlur} min={0} max={20} unit="px" onChange={(imageBlur) => updateLook({ imageBlur })} />
        </>
      )}

      <div className="row">
        <span>{t("accent")}</span>
        <button type="button" aria-label={t("accent")} className={`swatch ${editing === "accent" ? "swatch-on" : ""}`} style={{ background: look.accent }} onClick={() => setEditing(editing === "accent" ? null : "accent")} />
      </div>
      {editing === "accent" && <ColorPicker key="accent" value={look.accent} onChange={(accent) => updateLook({ accent })} />}
      <Toggle label={t("musicSync")} value={look.musicSync} onChange={(musicSync) => updateLook({ musicSync })} />
    </div>
  );
}

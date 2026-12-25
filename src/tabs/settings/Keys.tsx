import { useEffect, useState } from "react";
import { bridge } from "../../lib/bridge";
import { prettyKeys } from "../../lib/format";
import { useT, type Key } from "../../lib/i18n";
import { flushConfig, getState, setState, updateConfig, useStore } from "../../lib/store";
import type { Hotkeys, Position } from "../../lib/types";
import { Segmented, Slider, Toggle } from "../../components/ui";

const MODIFIERS = /^(Control|Alt|Shift|Meta)/;

/** Builds "Ctrl+Alt+KeyQ" from a keyboard event, or null while only modifiers are held. */
function combo(e: KeyboardEvent): string | null {
  if (MODIFIERS.test(e.code) || !e.code) return null;
  const parts = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean) as string[];
  // a bare letter as a global hotkey would swallow typing everywhere
  if (parts.length === 0 && !/^F\d{1,2}$/.test(e.code)) return null;
  return [...parts, e.code].join("+");
}

function Recorder({ field, label }: { field: keyof Hotkeys; label: Key }) {
  const t = useT();
  const value = useStore((s) => s.config.hotkeys[field]);
  const failed = useStore((s) => s.failedHotkeys.includes(field));
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;
    setState({ recording: true });
    void bridge.invoke("suspend_hotkeys", { suspended: true });

    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") return setRecording(false);
      const next = e.code === "Backspace" ? "" : combo(e);
      if (next === null) return;
      const others = getState().config.hotkeys;
      // one combination cannot drive two actions: the older binding is cleared
      const hotkeys = { ...others, [field]: next };
      (Object.keys(hotkeys) as (keyof Hotkeys)[]).forEach((k) => k !== field && next && hotkeys[k] === next && (hotkeys[k] = ""));
      updateConfig({ hotkeys });
      setRecording(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setState({ recording: false });
      void flushConfig()
        .then(() => bridge.invoke<string[]>("suspend_hotkeys", { suspended: false }))
        .then((failedHotkeys) => setState({ failedHotkeys: failedHotkeys ?? [] }));
    };
  }, [recording, field]);

  return (
    <div>
      <div className="row">
        <span>{t(label)}</span>
        <button type="button" className={`hotkey ${recording ? "recording" : ""}`} onClick={() => setRecording(!recording)} onBlur={() => setRecording(false)}>
          {recording ? t("pressKeys") : value ? prettyKeys(value) : t("disabled")}
        </button>
      </div>
      {failed && <p className="text-[11px] text-[#ff9f0a]">{t("hotkeyTaken")}</p>}
    </div>
  );
}

export function Keys() {
  const t = useT();
  const position = useStore((s) => s.config.position);
  const ghost = useStore((s) => s.config.ghostOnAlt);
  const move = (change: Partial<Position>) => updateConfig((c) => ({ position: { ...c.position, ...change } }));

  return (
    <div className="space-y-2">
      <Recorder field="toggle" label="hotkeyToggle" />
      <Recorder field="expand" label="hotkeyExpand" />
      <Recorder field="playPause" label="hotkeyPlay" />
      <p className="text-[11px] text-white/40">{t("hotkeyHint")}</p>

      <h3 className="heading">{t("position")}</h3>
      <Segmented<Position["preset"]>
        value={position.preset}
        onChange={(preset) => move({ preset, offsetX: 0, offsetY: 0 })}
        options={[{ value: "left", label: t("topLeft") }, { value: "center", label: t("topCenter") }, { value: "right", label: t("topRight") }]}
      />
      <Slider label={t("offsetX")} value={position.offsetX} min={-1200} max={1200} unit="px" onChange={(offsetX) => move({ offsetX })} />
      <Slider label={t("offsetY")} value={position.offsetY} min={0} max={900} unit="px" onChange={(offsetY) => move({ offsetY })} />
      <p className="text-[11px] text-white/40">{t("dragHint")}</p>
      <Toggle label={t("ghost")} hint={t("ghostHint")} value={ghost} onChange={(ghostOnAlt) => updateConfig({ ghostOnAlt })} />
    </div>
  );
}

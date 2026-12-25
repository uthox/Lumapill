import { useEffect, useState } from "react";
import { bridge } from "../lib/bridge";
import { brandFor } from "../lib/brands";
import type { AppRule } from "../lib/types";
import { useStore } from "../lib/store";
import { MusicIcon, TimerIcon } from "./icons";

const extracted = new Map<string, string | null>();

/** The running program's own icon, asked from Rust once per path. */
function useProgramIcon(id: string) {
  const exe = useStore((s) => s.apps.find((a) => a.id === id)?.exe ?? "");
  const [url, setUrl] = useState<string | null>(extracted.get(exe) ?? null);
  useEffect(() => {
    if (!exe) return setUrl(null);
    if (extracted.has(exe)) return setUrl(extracted.get(exe)!);
    let alive = true;
    void bridge.invoke<string | null>("app_icon", { id }).then((icon) => {
      extracted.set(exe, icon ?? null);
      if (alive) setUrl(icon ?? null);
    });
    return () => void (alive = false);
  }, [id, exe]);
  return url;
}

/** Order: the user's picture → the official mark → the program's own icon → a letter. */
export function AppIcon({ rule, size = 22 }: { rule: AppRule; size?: number }) {
  const program = useProgramIcon(rule.id);
  // the timer and the player entry have no .exe of their own to recognise
  const brand = rule.kind === "timer" ? null : brandFor(rule);
  if (!rule.icon && brand) {
    return (
      <span className="grid shrink-0 place-items-center" style={{ width: size, height: size, borderRadius: size * 0.26, background: brand.tile }}>
        {brand.image ? (
          <img src={brand.image} width={size * 0.74} height={size * 0.74} alt="" draggable={false} />
        ) : (
          <svg width={size * 0.74} height={size * 0.74} viewBox="0 0 24 24" fill={brand.color} aria-hidden>
            <path d={brand.path} />
          </svg>
        )}
      </span>
    );
  }
  const src = rule.icon ? bridge.fileUrl(rule.icon) : program;
  if (src) return <img src={src} width={size} height={size} alt="" draggable={false} style={{ borderRadius: size * 0.22, objectFit: "contain" }} />;

  return (
    <span
      className="grid shrink-0 place-items-center font-bold text-white"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        fontSize: size * 0.55,
        background: `linear-gradient(160deg, ${rule.color}, color-mix(in srgb, ${rule.color} 55%, #000))`,
        boxShadow: "inset 0 1px 0 rgba(255,255,255,.28)",
      }}
    >
      {rule.kind === "timer" ? (
        <TimerIcon size={size * 0.68} />
      ) : rule.kind === "media" ? (
        <MusicIcon size={size * 0.62} />
      ) : (
        rule.name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

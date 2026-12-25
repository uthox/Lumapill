import { useEffect, useRef } from "react";
import { bridge } from "../lib/bridge";

/**
 * Six bars fed by the real loopback spectrum. Values go straight to `transform`,
 * so 30 updates per second never re-render React.
 */
export function Equalizer({ playing, height = 16, color }: { playing: boolean; height?: number; color: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const bars = root.current;
    if (!bars) return;
    const rest = () => {
      bars.classList.remove("live");
      for (const bar of bars.children) (bar as HTMLElement).style.transform = "";
    };
    if (!playing) return rest();
    let disposed = false;
    let off: (() => void) | undefined;
    void bridge
      .listen<number[]>("spectrum", (levels) => {
        bars.classList.add("live");
        levels.forEach((level, i) => {
          const bar = bars.children[i] as HTMLElement | undefined;
          if (bar) bar.style.transform = `scaleY(${0.18 + level * 0.82})`;
        });
      })
      .then((unlisten) => (disposed ? unlisten() : (off = unlisten)));
    return () => {
      disposed = true;
      off?.();
      rest();
    };
  }, [playing]);

  return (
    <span ref={root} className={`eq ${playing ? "playing" : ""}`} style={{ height, color }} aria-hidden>
      <i /><i /><i /><i /><i /><i />
    </span>
  );
}

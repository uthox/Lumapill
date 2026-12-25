import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useSpring } from "framer-motion";
import { bridge } from "./lib/bridge";
import { paletteFromImage, type Palette } from "./lib/color";
import { SPRING } from "./lib/motion";
import { receiveArt, receiveMedia, type Track } from "./lib/playback";
import { topActivity } from "./lib/priority";
import { NOTCH_EAR, WAVE_DEPTH } from "./lib/shapes";
import { getState, hydrate, receiveConfig, setState, showToast, useStore } from "./lib/store";
import { watchTimer } from "./lib/timer";
import type { ActiveApp, Config, Cursor, Look, Snapshot, Toast } from "./lib/types";
import { Compact, compactWidth, type CompactMode } from "./components/Compact";
import { Hub, HUB_HEIGHT, HUB_WIDTH } from "./components/Hub";
import { Shell } from "./components/Shell";

const EDGE = 8;

/** Subscribes to everything Rust reports and loads the first snapshot. */
function useBackend(onCursor: (c: Cursor) => void) {
  const cursor = useRef(onCursor);
  cursor.current = onCursor;
  useEffect(() => {
    let disposed = false;
    const offs: (() => void)[] = [];
    const add = (p: Promise<() => void>) => void p.then((off) => (disposed ? off() : offs.push(off)));
    const on = <T,>(event: string, handler: (payload: T) => void) => add(bridge.listen(event, handler));

    on<Track | null>("media", receiveMedia);
    on<string | null>("art", receiveArt);
    on<ActiveApp[]>("apps", (apps) => setState({ apps }));
    on<boolean>("hidden", (hidden) => setState(hidden ? { hidden, expanded: getState().holds > 0 && getState().expanded } : { hidden }));
    on<boolean>("ghost", (ghost) => setState({ ghost }));
    on<Toast>("toast", (toast) => showToast(toast));
    on<Config>("config", receiveConfig);
    on<Cursor>("cursor", (c) => cursor.current(c));
    on<null>("outside-click", () => getState().holds === 0 && setState({ expanded: false }));
    on<string>("hotkey", () => setState((s) => ({ expanded: !s.expanded })));
    on<"settings" | "about">("navigate", (tab) => setState({ expanded: true, tab }));
    add(
      bridge.onFileDrop((drop) => {
        if (drop.type === "enter") setState({ expanded: true, tab: "tools", toolPage: "shelf" });
        if (drop.type === "drop" && drop.paths.length) {
          setState((s) => ({ shelf: [...new Set([...drop.paths, ...s.shelf])].slice(0, 40), expanded: true, tab: "tools", toolPage: "shelf" }));
        }
      }),
    );

    void bridge.invoke<Snapshot>("get_snapshot").then((snapshot) => {
      hydrate(snapshot.config);
      const { media, art, apps, hidden, failedHotkeys, version } = snapshot;
      receiveArt(art);
      receiveMedia(media);
      setState({ apps, hidden, failedHotkeys, version });
    });

    return () => {
      disposed = true;
      offs.forEach((off) => off());
    };
  }, []);
}

/** "Music Sync": the look takes its colours from the album cover. */
function useSyncedLook(look: Look, art: string | null | undefined): Look {
  const [palette, setPalette] = useState<Palette | null>(null);
  useEffect(() => {
    let alive = true;
    if (look.musicSync && art) void paletteFromImage(art).then((p) => alive && setPalette(p));
    else setPalette(null);
    return () => void (alive = false);
  }, [look.musicSync, art]);
  return useMemo(() => (palette ? { ...look, ...palette, background: "gradient" } : look), [look, palette]);
}

function useWindowWidth() {
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return width;
}

export default function App() {
  const config = useStore((s) => s.config);
  const media = useStore((s) => s.media);
  const apps = useStore((s) => s.apps);
  const expanded = useStore((s) => s.expanded);
  const hidden = useStore((s) => s.hidden);
  const ghost = useStore((s) => s.ghost && !s.recording);
  const toast = useStore((s) => s.toast);
  const timerState = useStore((s) => s.timer);
  const watch = useStore((s) => s.watch);
  const tab = useStore((s) => s.tab);
  const holds = useStore((s) => s.holds);
  const [hover, setHover] = useState(false);
  const windowWidth = useWindowWidth();

  const look = useSyncedLook(config.look, media?.art);
  const playing = media?.playing ?? false;
  const timerBusy = timerState.active || watch.startedAt !== null || watch.total > 0;

  // ---- what the compact capsule shows: exactly one thing -----------------
  const top = topActivity(config, apps, playing, timerBusy);
  const mode: CompactMode = toast
    ? { kind: "toast", toast }
    : top?.kind === "timer"
      ? { kind: "timer", split: playing }
      : top?.kind === "media"
        ? { kind: "media" }
        : top
          ? { kind: "app", rule: top }
          : { kind: "idle" };

  // ---- geometry ------------------------------------------------------------
  const notch = look.shape === "notch";
  const extra = look.shape === "wave" ? WAVE_DEPTH : 0;
  const scale = expanded ? Math.min(look.scale, 1.06) : look.scale;
  const inner = expanded
    ? { width: HUB_WIDTH, height: HUB_HEIGHT }
    : { width: compactWidth(mode, look.width), height: look.height };
  const ears = notch ? NOTCH_EAR * 2 : 0;
  const width = Math.round(inner.width * scale) + ears;
  const height = Math.round((inner.height + extra) * scale);
  const radius = expanded ? Math.max(24, look.radius + 8) : look.radius * scale;
  const { preset } = config.position;
  const left = preset === "left" ? EDGE : preset === "right" ? windowWidth - EDGE - width : (windowWidth - width) / 2;
  const topGap = notch ? 0 : EDGE;

  // Rust needs the clickable area; everything outside it passes clicks through
  useEffect(() => {
    const rects = hidden ? [] : [{ x: left, y: topGap, w: width, h: height }];
    void bridge.invoke("set_hit_rects", { rects });
  }, [hidden, left, topGap, width, height]);

  // ---- magnetic hover + spotlight -----------------------------------------
  const pullX = useMotionValue(0);
  const pullY = useMotionValue(0);
  const x = useSpring(pullX, { stiffness: 260, damping: 22 });
  const y = useSpring(pullY, { stiffness: 260, damping: 22 });
  const spotlight = useRef<HTMLDivElement>(null);
  const wasInside = useRef(false);

  useBackend((cursor) => {
    const s = getState();
    setHover(cursor.inside);
    if (cursor.inside) wasInside.current = true;
    const dx = cursor.x - (left + width / 2);
    const dy = cursor.y - (topGap + height / 2);
    const magnetic = !s.expanded && cursor.near;
    pullX.set(magnetic ? Math.max(-3, Math.min(3, dx * 0.04)) : 0);
    pullY.set(magnetic && !notch ? Math.max(-2, Math.min(2, dy * 0.1)) : 0);
    if (spotlight.current) {
      spotlight.current.style.transform = `translate3d(${cursor.x - left}px, ${cursor.y - topGap}px, 0)`;
      spotlight.current.style.opacity = cursor.inside ? "1" : "0";
    }
  });

  // ---- collapsing -----------------------------------------------------------
  useEffect(() => {
    if (!expanded) wasInside.current = false;
  }, [expanded]);

  useEffect(() => {
    // only after the cursor has visited: a hub opened by hotkey stays until then
    if (!expanded || hover || holds > 0 || !config.collapseOnLeave || !wasInside.current) return;
    const id = window.setTimeout(() => {
      const focused = document.activeElement;
      const typing = focused instanceof HTMLTextAreaElement || (focused instanceof HTMLInputElement && focused.type !== "range");
      if (!typing) setState({ expanded: false });
    }, 650);
    return () => window.clearTimeout(id);
  }, [expanded, hover, holds, config.collapseOnLeave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !getState().recording && setState({ expanded: false });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => watchTimer(timerState), [timerState]);

  // capture the speaker spectrum only while an equalizer is actually visible
  const equalizer =
    playing && !hidden && (expanded ? tab === "player" : mode.kind === "media" || (mode.kind === "timer" && mode.split));
  useEffect(() => {
    void bridge.invoke("set_spectrum", { on: equalizer });
  }, [equalizer]);

  // at rest every animation is paused
  const awake = !hidden && (hover || expanded || playing || toast !== null || timerState.endAt !== null || watch.startedAt !== null);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.shiftKey && e.button === 0 && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      void bridge.invoke("start_drag");
    }
  };

  return (
    <div className="stage" style={{ justifyContent: preset === "left" ? "flex-start" : preset === "right" ? "flex-end" : "center", paddingTop: topGap, paddingInline: EDGE }}>
      <motion.div
        className="island"
        initial={false}
        animate={{ opacity: hidden ? 0 : ghost ? 0.28 : 1, scale: hidden ? 0.86 : 1, y: hidden ? -26 : 0 }}
        transition={SPRING}
        style={{ transformOrigin: "top center", pointerEvents: hidden ? "none" : "auto" }}
      >
        <motion.div
          style={{ x, y }}
          onPointerDown={onPointerDown}
          onClick={(e) => !expanded && !e.shiftKey && setState({ expanded: true, ...(top?.kind === "timer" ? { tab: "timer" as const } : top?.kind === "media" ? { tab: "player" as const } : {}) })}
          onWheel={(e) => !expanded && e.deltaY > 0 && setState({ expanded: true })}
        >
          <LayoutGroup>
            <Shell look={look} width={width} height={height} radius={radius} awake={awake} spotlight={spotlight}>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={expanded ? "hub" : mode.kind === "app" ? `app-${mode.rule.id}` : mode.kind}
                  layout="position"
                  className="absolute top-0"
                  style={{ left: (width - Math.round(inner.width * scale)) / 2, width: Math.round(inner.width * scale), height: Math.round(inner.height * scale) }}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
                  transition={SPRING}
                >
                  <div className="flex items-center" style={{ width: inner.width, height: inner.height, zoom: scale }}>
                    {expanded ? <Hub accent={look.accent} /> : <Compact mode={mode} accent={look.accent} />}
                  </div>
                </motion.div>
              </AnimatePresence>
            </Shell>
          </LayoutGroup>
        </motion.div>
      </motion.div>
    </div>
  );
}

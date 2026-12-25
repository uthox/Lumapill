import { useCallback, useEffect, useRef, useState } from "react";
import { bridge } from "../lib/bridge";
import { fileName } from "../lib/format";
import { useT, type Key } from "../lib/i18n";
import { getState, hold, setState, updateConfig, useStore } from "../lib/store";
import type { ClipPreview, Stats, ToolPage, Weather } from "../lib/types";
import { CloseIcon, FolderIcon } from "../components/icons";
import { Button, Segmented, Slider } from "../components/ui";

function Clipboard() {
  const t = useT();
  const enabled = useStore((s) => s.config.clipboardHistory);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ClipPreview[]>([]);
  const [copied, setCopied] = useState(0);
  const refresh = useCallback(() => void bridge.invoke<ClipPreview[]>("clipboard_list", { query }).then(setItems), [query]);

  useEffect(() => {
    refresh();
    let off: (() => void) | undefined;
    let disposed = false;
    void bridge.listen("clipboard", refresh).then((u) => (disposed ? u() : (off = u)));
    return () => { disposed = true; off?.(); };
  }, [refresh]);

  const copy = async (id: number) => {
    await bridge.invoke("clipboard_copy", { id });
    setCopied(id);
    window.setTimeout(() => setCopied(0), 1200);
  };

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex gap-2">
        <input className="field flex-1" placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <Button small onClick={() => void bridge.invoke("clipboard_clear").then(refresh)}>{t("clear")}</Button>
      </div>
      <div className="scroll flex-1 space-y-1">
        {items.map((item) => (
          <button key={item.id} type="button" className="list-item" title={t("copy")} onClick={() => void copy(item.id)}>
            <span className="min-w-0 flex-1 truncate text-left">{item.preview}</span>
            <span className="text-[10px] text-white/40">{copied === item.id ? t("copied") : item.chars}</span>
          </button>
        ))}
        {items.length === 0 && <p className="pt-10 text-center text-white/40">{enabled ? t("clipboardEmpty") : t("clipboardOff")}</p>}
      </div>
      <p className="text-center text-[10px] text-white/35">{t("clipboardPrivacy")}</p>
    </div>
  );
}

function Notes() {
  const t = useT();
  const notes = useStore((s) => s.config.notes);
  return (
    <textarea
      className="field scroll h-full w-full resize-none leading-relaxed"
      autoFocus
      maxLength={20000}
      placeholder={t("notesPlaceholder")}
      value={notes}
      onChange={(e) => updateConfig({ notes: e.target.value })}
    />
  );
}

function Shelf() {
  const t = useT();
  const shelf = useStore((s) => s.shelf);
  const press = useRef<{ x: number; y: number; path: string } | null>(null);

  const onMove = (e: React.PointerEvent) => {
    const start = press.current;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
    press.current = null;
    const release = hold();
    void bridge.dragOut(start.path).finally(() => window.setTimeout(release, 500));
  };

  if (shelf.length === 0) {
    return (
      <div className="drop-zone grid h-full place-content-center justify-items-center gap-2 px-10 text-center text-white/45">
        <FolderIcon size={30} />
        {t("shelfEmpty")}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="scroll grid flex-1 grid-cols-4 content-start gap-2" onPointerMove={onMove} onPointerUp={() => (press.current = null)}>
        {shelf.map((path) => (
          <div key={path} className="shelf-item group" title={path} onPointerDown={(e) => e.button === 0 && (press.current = { x: e.clientX, y: e.clientY, path })}>
            <span className="file-badge">{(fileName(path).split(".").length > 1 ? fileName(path).split(".").pop()! : "DIR").slice(0, 4).toUpperCase()}</span>
            <span className="w-full truncate text-center text-[11px]">{fileName(path)}</span>
            <span className="absolute right-1 top-1 hidden gap-1 group-hover:flex" onPointerDown={(e) => e.stopPropagation()}>
              <button type="button" className="mini" title={t("reveal")} onClick={() => void bridge.invoke("reveal_path", { path })}><FolderIcon size={11} /></button>
              <button type="button" className="mini" title={t("remove")} onClick={() => setState({ shelf: getState().shelf.filter((p) => p !== path) })}><CloseIcon size={11} /></button>
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-white/35">{t("shelfHint")}</span>
        <Button small onClick={() => setState({ shelf: [] })}>{t("clear")}</Button>
      </div>
    </div>
  );
}

function Capture() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<Key | null>(null);

  const run = async (ocr: boolean) => {
    setBusy(true);
    setStatus(null);
    const release = hold();
    try {
      const result = await bridge.invoke<string>("capture", { ocr });
      if (!ocr) setStatus("screenshotDone");
      else {
        setText(result);
        setStatus(result ? "copied" : "ocrEmpty");
      }
    } catch (error) {
      if (String(error) !== "cancelled") setStatus("ocrFailed");
    } finally {
      setBusy(false);
      // the hub may have collapsed while the island was hidden for the snip
      setState({ expanded: true, tab: "tools", toolPage: "capture" });
      window.setTimeout(release, 1500);
    }
  };

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex justify-center gap-2">
        <Button disabled={busy} onClick={() => void run(false)}>{t("screenshot")}</Button>
        <Button primary disabled={busy} onClick={() => void run(true)}>{t("ocr")}</Button>
      </div>
      <p className="min-h-4 text-center text-[11px] text-white/55">{busy ? t("capturing") : status ? t(status) : ""}</p>
      <textarea className="field scroll w-full flex-1 resize-none" readOnly value={text} placeholder={t("ocrHint")} />
    </div>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  const points = values.map((v, i) => `${(i / 39) * 200},${48 - (v / 100) * 46}`).join(" ");
  return (
    <svg viewBox="0 0 200 50" className="h-14 w-full" preserveAspectRatio="none" shapeRendering="geometricPrecision" aria-hidden>
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function System() {
  const t = useT();
  const [stats, setStats] = useState<Stats | null>(null);
  const [history, setHistory] = useState<{ cpu: number[]; ram: number[] }>({ cpu: [], ram: [] });

  useEffect(() => {
    void bridge.invoke("set_stats", { on: true });
    let off: (() => void) | undefined;
    let disposed = false;
    void bridge
      .listen<Stats>("system", (s) => {
        setStats(s);
        setHistory((h) => ({ cpu: [...h.cpu, s.cpu].slice(-40), ram: [...h.ram, s.ram].slice(-40) }));
      })
      .then((u) => (disposed ? u() : (off = u)));
    return () => {
      disposed = true;
      off?.();
      void bridge.invoke("set_stats", { on: false });
    };
  }, []);

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {([["cpu", "#38bdf8"], ["ram", "#a78bfa"]] as const).map(([key, color]) => (
          <div key={key} className="card">
            <div className="flex justify-between">
              <span className="text-white/55">{t(key)}</span>
              <span className="font-semibold tabular-nums">{stats ? `${Math.round(stats[key])}%` : "—"}</span>
            </div>
            <Spark values={history[key]} color={color} />
          </div>
        ))}
      </div>
      {stats?.volume && (
        <Slider
          label={stats.volume.muted ? t("muted") : t("volume")}
          value={Math.round(stats.volume.level * 100)}
          min={0}
          max={100}
          unit="%"
          onChange={(v) => {
            setStats({ ...stats, volume: { level: v / 100, muted: false } });
            void bridge.invoke("set_volume", { level: v / 100 });
          }}
        />
      )}
      <div className="row">
        <span>{t("battery")}</span>
        <span className="text-white/65">
          {stats?.battery ? `${stats.battery.percent}% · ${t(stats.battery.charging ? "charging" : "onBattery")}` : t("noBattery")}
        </span>
      </div>
    </div>
  );
}

/** WMO weather codes. */
function describe(code: number, isDay: boolean): [Key, string] {
  if (code === 0) return ["wClear", isDay ? "☀️" : "🌙"];
  if (code <= 2) return ["wCloudy", "⛅"];
  if (code === 3) return ["wOvercast", "☁️"];
  if (code <= 48) return ["wFog", "🌫️"];
  if (code <= 57) return ["wDrizzle", "🌦️"];
  if (code <= 67 || (code >= 80 && code <= 82)) return ["wRain", "🌧️"];
  if (code <= 86) return ["wSnow", "❄️"];
  return ["wStorm", "⛈️"];
}

const weatherCache = new Map<string, { at: number; data: Weather }>();

function WeatherView() {
  const t = useT();
  const city = useStore((s) => s.config.weatherCity);
  const language = useStore((s) => s.config.language);
  const [input, setInput] = useState(city);
  const [data, setData] = useState<Weather | null>(null);
  const [error, setError] = useState<Key | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!city) return;
    const key = `${language}:${city.toLowerCase()}`;
    const hit = weatherCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return setData(hit.data);
    let alive = true;
    bridge
      .invoke<Weather>("get_weather", { city, language })
      .then((w) => {
        weatherCache.set(key, { at: Date.now(), data: w });
        if (alive) setData(w);
      })
      .catch((e) => alive && setError(String(e) === "city-not-found" ? "cityNotFound" : "weatherFailed"));
    return () => void (alive = false);
  }, [city, language]);

  const degrees = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v)}°`;
  const info = data && describe(data.code, data.isDay);

  return (
    <div className="flex h-full flex-col gap-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); updateConfig({ weatherCity: input.trim() }); }}>
        <input className="field flex-1" placeholder={t("city")} value={input} maxLength={60} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="btn btn-small">{t("show")}</button>
      </form>
      {data && info ? (
        <div className="card flex flex-1 items-center justify-around">
          <span className="text-6xl">{info[1]}</span>
          <div>
            <div className="text-4xl font-light">{degrees(data.temperature)}</div>
            <div className="font-semibold">{data.place}</div>
            <div className="text-white/55">{t(info[0])} · {degrees(data.min)} … {degrees(data.max)}</div>
          </div>
          <div className="space-y-1 text-white/65">
            <div>{t("feels")} {degrees(data.feelsLike)}</div>
            <div>{t("humidity")} {Math.round(data.humidity)}%</div>
            <div>{t("wind")} {data.wind.toFixed(1)} {t("ms")}</div>
          </div>
        </div>
      ) : (
        <p className="pt-12 text-center text-white/45">{error ? t(error) : city ? "…" : t("weatherHint")}</p>
      )}
    </div>
  );
}

const PAGES: Record<ToolPage, () => React.ReactNode> = {
  clipboard: () => <Clipboard />,
  notes: () => <Notes />,
  shelf: () => <Shelf />,
  capture: () => <Capture />,
  system: () => <System />,
  weather: () => <WeatherView />,
};

export function ToolsTab() {
  const t = useT();
  const page = useStore((s) => s.toolPage);
  return (
    <div className="flex h-full flex-col gap-2">
      <Segmented
        value={page}
        onChange={(toolPage) => setState({ toolPage })}
        options={(Object.keys(PAGES) as ToolPage[]).map((value) => ({ value, label: t(value) }))}
      />
      <div className="min-h-0 flex-1">{PAGES[page]()}</div>
    </div>
  );
}

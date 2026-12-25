import { useState } from "react";
import { clock, stopwatchText } from "../lib/format";
import { useNow } from "../lib/hooks";
import { useT } from "../lib/i18n";
import { getState, setState, useStore } from "../lib/store";
import { elapsed, stopwatch, timeLeft, timer } from "../lib/timer";
import { DownIcon, UpIcon } from "../components/icons";
import { Button, Segmented } from "../components/ui";

const PRESETS = [1, 5, 15, 25, 45, 60];

/** One of H / M / S: wheel, arrows or typing. */
function Digits({ label, value, unit, max, locked }: { label: string; value: number; unit: number; max: number; locked: boolean }) {
  const [typed, setTyped] = useState<string | null>(null);
  const bump = (by: number) => !locked && timer.set(timeLeft(getTimer()) + by * unit);
  const commit = () => {
    if (typed !== null && typed !== "") {
      timer.set(timeLeft(getTimer()) + (Math.min(max, Number(typed)) - value) * unit);
    }
    setTyped(null);
  };
  return (
    <div className="flex flex-col items-center" onWheel={(e) => { e.stopPropagation(); bump(e.deltaY < 0 ? 1 : -1); }}>
      <button type="button" className="step" aria-label={`${label} +1`} disabled={locked} onClick={() => bump(1)}><UpIcon /></button>
      <input
        className="digits"
        aria-label={label}
        inputMode="numeric"
        readOnly={locked}
        value={typed ?? String(value).padStart(2, "0")}
        onFocus={(e) => { if (!locked) { setTyped(String(value)); e.target.select(); } }}
        onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 2))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { commit(); e.currentTarget.blur(); }
          if (e.key === "ArrowUp") bump(1);
          if (e.key === "ArrowDown") bump(-1);
        }}
      />
      <button type="button" className="step" aria-label={`${label} −1`} disabled={locked} onClick={() => bump(-1)}><DownIcon /></button>
      <span className="text-[10px] uppercase tracking-wide text-white/40">{label}</span>
    </div>
  );
}

const getTimer = () => getState().timer;

function Countdown() {
  const t = useT();
  const state = useStore((s) => s.timer);
  const running = state.endAt !== null;
  const now = useNow(200, running);
  const left = timeLeft(state, now);
  const locked = running;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-center gap-1">
        <Digits label={t("hours")} value={Math.floor(left / 3600)} unit={3600} max={99} locked={locked} />
        <span className="colon">:</span>
        <Digits label={t("minutes")} value={Math.floor((left % 3600) / 60)} unit={60} max={59} locked={locked} />
        <span className="colon">:</span>
        <Digits label={t("seconds")} value={left % 60} unit={1} max={59} locked={locked} />
      </div>
      <div className="bar w-72">
        <i style={{ background: "#ff9f0a", transform: `scaleX(${state.active && state.duration ? left / state.duration : 0})` }} />
      </div>
      <div className="flex gap-1.5">
        <Button small onClick={() => timer.add(60)}>+1 {t("min")}</Button>
        <Button small onClick={() => timer.add(300)}>+5 {t("min")}</Button>
        <span className="mx-1 w-px bg-white/15" />
        {PRESETS.map((m) => (
          <Button key={m} small onClick={() => timer.set(m * 60)}>{m}</Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button primary disabled={left === 0} onClick={running ? timer.pause : timer.start}>
          {running ? t("pause") : state.active ? t("resume") : t("start")}
        </Button>
        <Button disabled={!state.active} onClick={timer.reset}>{t("reset")}</Button>
      </div>
      <div className="text-[11px] text-white/35">{t("timerHint")}</div>
    </div>
  );
}

function Stopwatch() {
  const t = useT();
  const watch = useStore((s) => s.watch);
  const running = watch.startedAt !== null;
  const now = useNow(33, running);
  const value = elapsed(watch, now);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="text-[52px] font-light leading-none tabular-nums">{stopwatchText(value)}</div>
      <div className="flex gap-2">
        <Button primary onClick={running ? stopwatch.pause : stopwatch.start}>
          {running ? t("pause") : value > 0 ? t("resume") : t("start")}
        </Button>
        <Button disabled={!running} onClick={stopwatch.lap}>{t("lap")}</Button>
        <Button disabled={value === 0} onClick={stopwatch.reset}>{t("reset")}</Button>
      </div>
      <div className="scroll h-24 w-64" onWheel={(e) => e.stopPropagation()}>
        {watch.laps.map((lap, i) => (
          <div key={lap} className="flex justify-between border-b border-white/10 py-1 tabular-nums">
            <span className="text-white/45">{t("lap")} {watch.laps.length - i}</span>
            <span>+{clock((lap - (watch.laps[i + 1] ?? 0)) / 1000)}</span>
            <span>{stopwatchText(lap)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TimerTab() {
  const t = useT();
  const mode = useStore((s) => s.clockMode);
  return (
    <div className="flex h-full flex-col items-center gap-2">
      <Segmented
        value={mode}
        onChange={(clockMode) => setState({ clockMode })}
        options={[{ value: "timer", label: t("timer") }, { value: "stopwatch", label: t("stopwatch") }]}
      />
      {mode === "timer" ? <Countdown /> : <Stopwatch />}
    </div>
  );
}

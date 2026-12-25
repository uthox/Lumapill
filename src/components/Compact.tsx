import { motion } from "framer-motion";
import { clock } from "../lib/format";
import { useNow } from "../lib/hooks";
import { useT } from "../lib/i18n";
import { useStore } from "../lib/store";
import { elapsed, timeLeft } from "../lib/timer";
import type { AppRule, Toast } from "../lib/types";
import { AppIcon } from "./AppIcon";
import { Equalizer } from "./Equalizer";
import { BoltIcon, MuteIcon, TimerIcon, VolumeIcon } from "./icons";

export type CompactMode =
  | { kind: "toast"; toast: Toast }
  | { kind: "timer"; split: boolean }
  | { kind: "media" }
  | { kind: "app"; rule: AppRule }
  | { kind: "idle" };

export function compactWidth(mode: CompactMode, base: number) {
  if (mode.kind === "toast") return Math.max(base + 60, 220);
  if (mode.kind === "timer") return mode.split ? Math.max(base + 90, 250) : Math.max(base, 150);
  if (mode.kind === "media") return Math.max(base + 30, 190);
  return base;
}

function ToastView({ toast, accent }: { toast: Toast; accent: string }) {
  const t = useT();
  if (toast.kind === "volume" || toast.kind === "battery") {
    const value = toast.kind === "volume" ? (toast.muted ? 0 : toast.level) : toast.percent / 100;
    return (
      <div className="flex w-full items-center gap-2 px-3">
        {toast.kind === "volume" ? (
          toast.muted ? <MuteIcon /> : <VolumeIcon />
        ) : (
          <span style={{ color: toast.charging ? "#30d158" : "#ff9f0a" }}><BoltIcon /></span>
        )}
        <div className="bar flex-1">
          <i style={{ transform: `scaleX(${value})`, background: toast.kind === "battery" ? (toast.charging ? "#30d158" : "#ff9f0a") : accent }} />
        </div>
        <span className="w-9 text-right tabular-nums">{Math.round(value * 100)}%</span>
      </div>
    );
  }
  return (
    <div className="flex w-full items-center justify-center gap-2 px-3">
      {toast.kind === "timer" && <span className="pulse text-[#ff9f0a]"><TimerIcon /></span>}
      <span className="truncate">{toast.kind === "timer" ? t("timerDone") : toast.text}</span>
    </div>
  );
}

function TimerReadout({ accent }: { accent: string }) {
  const timerState = useStore((s) => s.timer);
  const watch = useStore((s) => s.watch);
  const isTimer = timerState.active;
  const running = isTimer ? timerState.endAt !== null : watch.startedAt !== null;
  const now = useNow(250, running);
  const left = timeLeft(timerState, now);
  const progress = isTimer ? (timerState.duration ? left / timerState.duration : 0) : (elapsed(watch, now) % 60000) / 60000;
  const radius = 8;
  const length = 2 * Math.PI * radius;
  return (
    <span className="flex items-center gap-2">
      <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90" aria-hidden>
        <circle cx="10" cy="10" r={radius} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2.6" />
        <circle
          cx="10" cy="10" r={radius} fill="none" stroke={isTimer ? "#ff9f0a" : accent} strokeWidth="2.6" strokeLinecap="round"
          strokeDasharray={length} strokeDashoffset={length * (1 - progress)}
        />
      </svg>
      <span className={`font-semibold tabular-nums ${running ? "" : "text-white/55"}`} style={{ color: isTimer && running ? "#ffb340" : undefined }}>
        {clock(isTimer ? left : elapsed(watch, now) / 1000)}
      </span>
    </span>
  );
}

function Art({ accent }: { accent: string }) {
  const art = useStore((s) => s.media?.art);
  return art ? (
    <motion.img layoutId="art" src={art} alt="" draggable={false} className="h-6 w-6 rounded-md object-cover" />
  ) : (
    <motion.span layoutId="art" className="h-6 w-6 rounded-md" style={{ background: accent }} />
  );
}

/** Clock shown when nothing is active; it wakes up only once per half minute. */
function Idle() {
  const language = useStore((s) => s.config.language);
  const now = new Date(useNow(20_000, true));
  const locale = language === "ru" ? "ru-RU" : "en-GB";
  return (
    <div className="flex w-full items-center justify-between px-3.5">
      <span className="font-semibold tabular-nums">{now.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}</span>
      <span className="text-[11px] text-white/45">{now.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</span>
    </div>
  );
}

export function Compact({ mode, accent }: { mode: CompactMode; accent: string }) {
  const media = useStore((s) => s.media);
  const playing = media?.playing ?? false;

  if (mode.kind === "toast") return <ToastView toast={mode.toast} accent={accent} />;
  if (mode.kind === "timer") {
    return mode.split ? (
      <div className="flex w-full items-center">
        <div className="flex flex-1 justify-center"><TimerReadout accent={accent} /></div>
        <span className="h-4 w-px bg-white/20" />
        <div className="flex flex-1 items-center justify-center gap-2">
          <Art accent={accent} />
          <Equalizer playing={playing} color={accent} />
        </div>
      </div>
    ) : (
      <div className="flex w-full justify-center"><TimerReadout accent={accent} /></div>
    );
  }
  if (mode.kind === "media" && media) {
    return (
      <div className="flex w-full items-center gap-2 px-2">
        <Art accent={accent} />
        <span className="min-w-0 flex-1 truncate text-center text-[12px] font-medium">{media.title}</span>
        <Equalizer playing={playing} color={accent} />
      </div>
    );
  }
  if (mode.kind === "app") {
    const recorder = mode.rule.id === "obs" || mode.rule.exe.some((e) => e.toLowerCase().startsWith("obs"));
    return (
      <div className="flex w-full items-center gap-2 px-2">
        <motion.span layoutId="app-icon" className="flex"><AppIcon rule={mode.rule} size={23} /></motion.span>
        <span className="min-w-0 flex-1 truncate text-center text-[12px] font-semibold">{mode.rule.name}</span>
        <span className={`mr-1 h-2 w-2 shrink-0 rounded-full ${recorder ? "pulse bg-[#ff453a]" : "bg-[#30d158]"}`} />
      </div>
    );
  }
  return <Idle />;
}

import { motion } from "framer-motion";
import { useT } from "../lib/i18n";
import { SPRING } from "../lib/motion";
import { setState, useStore } from "../lib/store";
import type { Tab, Toast } from "../lib/types";
import { AboutTab } from "../tabs/AboutTab";
import { PlayerTab } from "../tabs/PlayerTab";
import { SettingsTab } from "../tabs/SettingsTab";
import { TimerTab } from "../tabs/TimerTab";
import { ToolsTab } from "../tabs/ToolsTab";
import { CloseIcon, InfoIcon, MusicIcon, SettingsIcon, TimerIcon, ToolsIcon } from "./icons";

export const HUB_WIDTH = 600;
export const HUB_HEIGHT = 340;

const TABS: { id: Tab; icon: (p: { size?: number }) => React.ReactNode }[] = [
  { id: "player", icon: MusicIcon },
  { id: "timer", icon: TimerIcon },
  { id: "tools", icon: ToolsIcon },
  { id: "settings", icon: SettingsIcon },
  { id: "about", icon: InfoIcon },
];

function toastText(toast: Toast, done: string) {
  if (toast.kind === "volume") return `🔊 ${toast.muted ? 0 : Math.round(toast.level * 100)}%`;
  if (toast.kind === "battery") return `${toast.charging ? "⚡" : "🔋"} ${toast.percent}%`;
  return toast.kind === "timer" ? done : toast.text;
}

export function Hub({ accent }: { accent: string }) {
  const t = useT();
  const tab = useStore((s) => s.tab);
  const toast = useStore((s) => s.toast);

  return (
    <div className="flex h-full w-full flex-col px-4 pb-4 pt-2.5">
      <nav
        className="flex items-center gap-1 pb-2"
        onWheel={(e) => e.deltaY < 0 && setState({ expanded: false })}
      >
        {TABS.map(({ id, icon: Icon }) => (
          <button key={id} type="button" className={`tab ${tab === id ? "active" : ""}`} aria-current={tab === id} onClick={() => setState({ tab: id })}>
            {tab === id && <motion.span layoutId="tab-thumb" className="tab-thumb" transition={SPRING} />}
            <span className="relative flex items-center gap-1.5">
              <Icon size={14} />
              {t(id)}
            </span>
          </button>
        ))}
        <span className="min-w-0 flex-1 truncate text-center text-[11px] text-white/70">{toast ? toastText(toast, t("timerDone")) : ""}</span>
        <button type="button" className="mini" aria-label="Close" onClick={() => setState({ expanded: false })}><CloseIcon size={12} /></button>
      </nav>
      <motion.div key={tab} className="min-h-0 flex-1" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
        {tab === "player" && <PlayerTab accent={accent} />}
        {tab === "timer" && <TimerTab />}
        {tab === "tools" && <ToolsTab />}
        {tab === "settings" && <SettingsTab />}
        {tab === "about" && <AboutTab accent={accent} />}
      </motion.div>
    </div>
  );
}

import type { ActiveApp, AppRule, Config } from "./types";

/** The single item the compact capsule shows: the pinned one, otherwise the highest in the list. */
export function topActivity(config: Config, apps: ActiveApp[], musicPlaying: boolean, timerBusy: boolean): AppRule | null {
  const isActive = (r: AppRule) =>
    r.enabled &&
    (r.kind === "timer" ? timerBusy : r.kind === "media" ? musicPlaying : apps.some((a) => a.id === r.id));
  const pinned = config.apps.find((r) => r.id === config.pinned);
  if (pinned && isActive(pinned)) return pinned;
  return config.apps.find(isActive) ?? null;
}

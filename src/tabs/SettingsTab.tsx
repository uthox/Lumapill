import { bridge } from "../lib/bridge";
import { useT } from "../lib/i18n";
import { receiveConfig, setState, updateConfig, useStore, flushConfig } from "../lib/store";
import type { Config, Lang, SettingsPage } from "../lib/types";
import { Button, Segmented, Toggle } from "../components/ui";
import { Apps } from "./settings/Apps";
import { Design, Themes } from "./settings/Design";
import { Keys } from "./settings/Keys";

function General() {
  const t = useT();
  const config = useStore((s) => s.config);
  const reset = async () => {
    await flushConfig();
    receiveConfig(await bridge.invoke<Config>("reset_appearance"));
  };
  return (
    <div className="space-y-2.5">
      <div className="row">
        <span>{t("language")}</span>
        <Segmented<Lang> value={config.language} onChange={(language) => updateConfig({ language })} options={[{ value: "en", label: "English" }, { value: "ru", label: "Русский" }]} />
      </div>
      <Toggle label={t("fullscreen")} value={config.hideInFullscreen} onChange={(hideInFullscreen) => updateConfig({ hideInFullscreen })} />
      <Toggle label={t("leave")} value={config.collapseOnLeave} onChange={(collapseOnLeave) => updateConfig({ collapseOnLeave })} />
      <Toggle label={t("toasts")} value={config.liveToasts} onChange={(liveToasts) => updateConfig({ liveToasts })} />
      <Toggle label={t("history")} value={config.clipboardHistory} onChange={(clipboardHistory) => updateConfig({ clipboardHistory })} />
      <Button small onClick={() => void reset()}>{t("resetAll")}</Button>
    </div>
  );
}

const PAGES: Record<SettingsPage, () => React.ReactNode> = {
  general: () => <General />,
  apps: () => <Apps />,
  themes: () => <Themes />,
  design: () => <Design />,
  keys: () => <Keys />,
};

export function SettingsTab() {
  const t = useT();
  const page = useStore((s) => s.settingsPage);
  return (
    <div className="flex h-full flex-col gap-2">
      <Segmented
        value={page}
        onChange={(settingsPage) => setState({ settingsPage })}
        options={(Object.keys(PAGES) as SettingsPage[]).map((value) => ({ value, label: t(value) }))}
      />
      <div key={page} className="scroll min-h-0 flex-1 pr-1.5">{PAGES[page]()}</div>
    </div>
  );
}

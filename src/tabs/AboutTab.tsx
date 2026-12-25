import avatar from "../assets/author-avatar.png";
import { bridge } from "../lib/bridge";
import { prettyKeys } from "../lib/format";
import { useT } from "../lib/i18n";
import { pickImage } from "../lib/pickImage";
import { updateConfig, useStore } from "../lib/store";
import { Button } from "../components/ui";

/** Shown next to the avatar. */
const AUTHOR = "uthox";

export function AboutTab({ accent }: { accent: string }) {
  const t = useT();
  const custom = useStore((s) => s.config.customAvatar);
  const hotkeys = useStore((s) => s.config.hotkeys);
  const version = useStore((s) => s.version);

  const rows: [string, string][] = [
    [prettyKeys(hotkeys.toggle) || t("disabled"), t("hotkeyToggle")],
    [prettyKeys(hotkeys.expand) || t("disabled"), t("hotkeyExpand")],
    [prettyKeys(hotkeys.playPause) || t("disabled"), t("hotkeyPlay")],
    [t("clickExpand"), t("clickExpandDo")],
    ["Esc", t("escDo")],
    [t("shiftDrag"), t("shiftDragDo")],
    [t("altHold"), t("altHoldDo")],
  ];

  return (
    <div className="grid h-full grid-cols-[180px_1fr] gap-4">
      <div className="flex flex-col items-center gap-2">
        <div className="avatar-ring" style={{ "--accent": accent } as React.CSSProperties}>
          <span className="avatar-glow hue" />
          <img src={custom ? bridge.fileUrl(custom) : avatar} alt={AUTHOR} draggable={false} />
        </div>
        <div className="font-semibold">{t("by")} {AUTHOR}</div>
        <div className="flex gap-1.5">
          <Button small onClick={() => void pickImage("avatar").then((path) => path && updateConfig({ customAvatar: path }))}>{t("uploadAvatar")}</Button>
          {custom && <Button small onClick={() => updateConfig({ customAvatar: "" })}>{t("restoreAvatar")}</Button>}
        </div>
      </div>
      <div className="scroll space-y-2 pr-1.5">
        <div>
          <div className="text-[18px] font-bold">Dynamic Island <span className="font-light text-white/50">macOS 27</span></div>
          <div className="text-white/45">{t("version")} {version}</div>
        </div>
        <p className="text-white/75">{t("aboutText")}</p>
        <div className="card">
          <p className="text-white/65">{t("thanks")}</p>
          <button type="button" className="link" style={{ color: accent }} onClick={() => void bridge.invoke("open_repository")}>
            github.com/Fuwni/dynamic-island-windows
          </button>
          <p className="text-[10px] text-white/35">Atoll · MIT · © 2026 mykolaichechelnytskyi</p>
        </div>
        <h3 className="heading">{t("cheatSheet")}</h3>
        <table className="w-full">
          <tbody>
            {rows.map(([keys, action]) => (
              <tr key={keys + action}>
                <td className="py-0.5 pr-3"><kbd>{keys}</kbd></td>
                <td className="text-white/60">{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[10px] text-white/35">{t("credits")}</p>
      </div>
    </div>
  );
}

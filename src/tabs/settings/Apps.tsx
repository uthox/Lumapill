import { useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { useT } from "../../lib/i18n";
import { pickImage } from "../../lib/pickImage";
import { updateConfig, useStore } from "../../lib/store";
import type { AppRule } from "../../lib/types";
import { AppIcon } from "../../components/AppIcon";
import { CloseIcon, DownIcon, GripIcon, PinIcon, UpIcon } from "../../components/icons";
import { Button } from "../../components/ui";

const list = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);

const patch = (id: string, change: Partial<AppRule>) =>
  updateConfig((c) => ({ apps: c.apps.map((a) => (a.id === id ? { ...a, ...change } : a)) }));

const move = (id: string, by: number) =>
  updateConfig((c) => {
    const apps = [...c.apps];
    const from = apps.findIndex((a) => a.id === id);
    const to = from + by;
    if (to < 0 || to >= apps.length) return {};
    [apps[from], apps[to]] = [apps[to], apps[from]];
    return { apps };
  });

function Fields({ name, exe, titles, onName, onExe, onTitles }: {
  name: string;
  exe: string;
  titles: string;
  onName: (v: string) => void;
  onExe: (v: string) => void;
  onTitles: (v: string) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 gap-1.5">
      <input className="field" placeholder={t("name")} value={name} maxLength={40} onChange={(e) => onName(e.target.value)} />
      <input className="field" placeholder={t("exeName")} value={exe} onChange={(e) => onExe(e.target.value)} />
      <input className="field" placeholder={t("windowTitle")} value={titles} onChange={(e) => onTitles(e.target.value)} />
    </div>
  );
}

function IconButtons({ rule }: { rule: AppRule }) {
  const t = useT();
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-white/55">{t("icon")}</span>
      <Button small onClick={() => void pickImage("icon").then((path) => path && patch(rule.id, { icon: path }))}>{t("upload")}</Button>
      {rule.icon && <Button small onClick={() => patch(rule.id, { icon: "" })}>{t("defaultIcon")}</Button>}
    </div>
  );
}

function Row({ rule }: { rule: AppRule }) {
  const t = useT();
  const pinned = useStore((s) => s.config.pinned === rule.id);
  const controls = useDragControls();
  const [open, setOpen] = useState(false);
  // raw text while typing, so commas and spaces are not swallowed
  const [exe, setExe] = useState(rule.exe.join(", "));
  const [titles, setTitles] = useState(rule.titles.join(", "));

  // the built-in timer entry follows the interface language
  const name = rule.kind === "timer" && rule.name === "Timer" ? t("timer") : rule.name;

  return (
    <Reorder.Item value={rule.id} dragListener={false} dragControls={controls} className="card !p-1.5" as="div">
      <div className="flex items-center gap-2">
        <span className="cursor-grab touch-none text-white/35" onPointerDown={(e) => controls.start(e)}><GripIcon /></span>
        <AppIcon rule={rule} size={22} />
        <span className={`min-w-0 flex-1 truncate ${rule.enabled ? "" : "text-white/35 line-through"}`}>{name}</span>
        <button type="button" className="mini" title={t("up")} onClick={() => move(rule.id, -1)}><UpIcon size={12} /></button>
        <button type="button" className="mini" title={t("down")} onClick={() => move(rule.id, 1)}><DownIcon size={12} /></button>
        <button type="button" className={`mini ${pinned ? "mini-on" : ""}`} title={pinned ? t("pinned") : t("pin")} aria-pressed={pinned} onClick={() => updateConfig({ pinned: pinned ? "" : rule.id })}>
          <PinIcon size={12} />
        </button>
        <button type="button" role="switch" aria-checked={rule.enabled} title={t("enabled")} className={`switch ${rule.enabled ? "on" : ""}`} onClick={() => patch(rule.id, { enabled: !rule.enabled })}><i /></button>
        <Button small onClick={() => setOpen(!open)}>{t("edit")}</Button>
        {rule.kind === "app" && (
          <button type="button" className="mini" title={t("remove")} onClick={() => updateConfig((c) => ({ apps: c.apps.filter((a) => a.id !== rule.id), pinned: c.pinned === rule.id ? "" : c.pinned }))}>
            <CloseIcon size={12} />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 space-y-1.5">
          {rule.kind === "app" && (
            <Fields
              name={rule.name}
              exe={exe}
              titles={titles}
              onName={(name) => patch(rule.id, { name })}
              onExe={(v) => { setExe(v); patch(rule.id, { exe: list(v) }); }}
              onTitles={(v) => { setTitles(v); patch(rule.id, { titles: list(v) }); }}
            />
          )}
          <IconButtons rule={rule} />
        </div>
      )}
    </Reorder.Item>
  );
}

function AddForm({ close }: { close: () => void }) {
  const t = useT();
  const [name, setName] = useState("");
  const [exe, setExe] = useState("");
  const [titles, setTitles] = useState("");
  const [icon, setIcon] = useState("");
  const valid = name.trim() !== "" && (list(exe).length > 0 || list(titles).length > 0);

  const add = () => {
    const rule: AppRule = { id: `custom-${Date.now()}`, name: name.trim(), kind: "app", exe: list(exe), titles: list(titles), icon, color: "#6366f1", enabled: true };
    updateConfig((c) => ({ apps: [...c.apps, rule] }));
    close();
  };

  return (
    <div className="card space-y-1.5">
      <Fields name={name} exe={exe} titles={titles} onName={setName} onExe={setExe} onTitles={setTitles} />
      <div className="flex items-center justify-between">
        <Button small onClick={() => void pickImage("icon").then((path) => path && setIcon(path))}>
          {t("upload")} {t("icon").toLowerCase()} {icon && "✓"}
        </Button>
        <div className="flex gap-1.5">
          <Button small onClick={close}>{t("cancel")}</Button>
          <Button small primary disabled={!valid} onClick={add}>{t("add")}</Button>
        </div>
      </div>
    </div>
  );
}

export function Apps() {
  const t = useT();
  const apps = useStore((s) => s.config.apps);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] text-white/45">{t("appsHint")}</p>
      {adding ? <AddForm close={() => setAdding(false)} /> : <Button small onClick={() => setAdding(true)}>+ {t("addApp")}</Button>}
      <Reorder.Group
        as="div"
        axis="y"
        className="space-y-1.5"
        values={apps.map((a) => a.id)}
        onReorder={(ids: string[]) => updateConfig((c) => ({ apps: ids.map((id) => c.apps.find((a) => a.id === id)!) }))}
      >
        {apps.map((rule) => <Row key={rule.id} rule={rule} />)}
      </Reorder.Group>
    </div>
  );
}

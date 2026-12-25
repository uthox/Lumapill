import { useId } from "react";
import { motion } from "framer-motion";
import { SPRING } from "../lib/motion";

export function Button({ children, onClick, primary, danger, small, disabled, title }: {
  children: React.ReactNode;
  onClick?: () => void;
  primary?: boolean;
  danger?: boolean;
  small?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <motion.button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      className={`btn ${primary ? "btn-primary" : ""} ${danger ? "btn-danger" : ""} ${small ? "btn-small" : ""}`}
    >
      {children}
    </motion.button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.title} aria-label={o.title} onClick={() => onChange(o.value)}>
          {o.value === value && <motion.span layoutId={id} className="segmented-thumb" transition={SPRING} />}
          <span className="relative flex items-center gap-1.5">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={value} className="row" onClick={() => onChange(!value)}>
      <span className="text-left">
        {label}
        {hint && <span className="block text-[11px] text-white/45">{hint}</span>}
      </span>
      <span className={`switch ${value ? "on" : ""}`}><i /></span>
    </button>
  );
}

export function Slider({ label, value, min, max, step = 1, unit = "", format, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="row">
      <span className="w-28 shrink-0">{label}</span>
      <input className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="w-12 shrink-0 text-right tabular-nums text-white/60">{format ? format(value) : `${value}${unit}`}</span>
    </label>
  );
}

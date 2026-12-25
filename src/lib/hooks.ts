import { useEffect, useState } from "react";

/** Re-renders every `ms` while `active`; no timer exists otherwise. */
export function useNow(ms: number, active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms, active]);
  return active ? now : Date.now();
}

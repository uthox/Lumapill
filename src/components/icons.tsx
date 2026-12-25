// Small original line glyphs (24×24).
const base = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
type P = { size?: number };
const icon = (path: React.ReactNode, filled = false) =>
  function Icon({ size = 16 }: P) {
    return (
      <svg {...base} width={size} height={size} fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"} aria-hidden>
        {path}
      </svg>
    );
  };

export const PlayIcon = icon(<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />, true);
export const PauseIcon = icon(<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />, true);
export const NextIcon = icon(<path d="M4 6.5v11a.8.8 0 0 0 1.2.7l8-5.500a.8.8 0 0 0 0-1.400l-8-5.500A.8.8 0 0 0 4 6.5ZM17 5h3v14h-3z" />, true);
export const PrevIcon = icon(<path d="M20 6.5v11a.8.8 0 0 1-1.200.7l-8-5.500a.8.8 0 0 1 0-1.400l8-5.500A.8.8 0 0 1 20 6.500ZM4 5h3v14H4z" />, true);
export const MusicIcon = icon(<><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>);
export const TimerIcon = icon(<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></>);
export const ToolsIcon = icon(<><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></>);
export const SettingsIcon = icon(<><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2.500" /><circle cx="10" cy="17" r="2.500" /></>);
export const InfoIcon = icon(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6 6 18" />);
export const UpIcon = icon(<path d="m6 15 6-6 6 6" />);
export const DownIcon = icon(<path d="m6 9 6 6 6-6" />);
export const GripIcon = icon(<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />);
export const PinIcon = icon(<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6ZM12 15v5" />);
export const FolderIcon = icon(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />);
export const VolumeIcon = icon(<><path d="M4 9v6h4l5 4V5L8 9H4Z" /><path d="M16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11" /></>);
export const MuteIcon = icon(<><path d="M4 9v6h4l5 4V5L8 9H4Z" /><path d="m17 9 5 6M22 9l-5 6" /></>);
export const BoltIcon = icon(<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />, true);

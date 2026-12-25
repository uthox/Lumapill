import { useId } from "react";
import { motion } from "framer-motion";
import { bridge } from "../lib/bridge";
import { SPRING } from "../lib/motion";
import { outline } from "../lib/shapes";
import type { Look } from "../lib/types";

interface Props {
  look: Look;
  width: number;
  height: number;
  radius: number;
  awake: boolean;
  spotlight: React.RefObject<HTMLDivElement>;
  children: React.ReactNode;
}

const RAINBOW = ["#ff5f6d", "#ffc371", "#47e891", "#38bdf8", "#8b5cf6", "#ff5f6d"];

/** Background: glass, gradient (optionally flowing) or the user's picture. */
function Fill({ look, width, height }: { look: Look; width: number; height: number }) {
  if (look.background === "image" && look.image) {
    return (
      <div className="absolute inset-0" style={{ opacity: look.opacity }}>
        <img
          src={bridge.fileUrl(look.image)}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ filter: look.imageBlur ? `blur(${look.imageBlur}px)` : undefined, transform: `scale(${1 + look.imageBlur / 60})` }}
        />
        <div className="absolute inset-0" style={{ background: `rgba(8,8,12,${look.imageDim})` }} />
      </div>
    );
  }
  if (look.background !== "gradient") return null;

  if (!look.flow) {
    return <div className="absolute inset-0" style={{ opacity: look.opacity, background: `linear-gradient(${look.angle}deg, ${look.colors.join(",")})` }} />;
  }
  // a seamless strip twice as wide as needed, moved by transform only (compositor work)
  const loop = [...look.colors, ...look.colors.slice(0, -1).reverse()];
  const side = Math.ceil(Math.hypot(width, height));
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ opacity: look.opacity }}>
      <div className="absolute left-1/2 top-1/2 overflow-hidden" style={{ width: side, height: side, transform: `translate(-50%,-50%) rotate(${look.angle - 90}deg)` }}>
        <div
          className="flow h-full"
          style={{ width: side * 4, background: `linear-gradient(90deg, ${[...loop, ...loop.slice(1)].join(",")})` }}
        />
      </div>
    </div>
  );
}

export function Shell({ look, width, height, radius, awake, spotlight, children }: Props) {
  const id = useId().replace(/:/g, "");
  const path = outline(look.shape, width, height, radius);
  const b = look.borderBrightness;
  const glassFill = `rgba(12,12,18,${look.opacity})`;
  const glassOnly = look.background === "glass" || (look.background === "image" && !look.image);

  const capsuleShadow = [
    "0 10px 26px -12px rgba(0,0,0,.6)",
    look.border === "neon" ? `0 0 ${8 + 10 * b}px ${look.accent}` : "",
  ]
    .filter(Boolean)
    .join(",");

  return (
    <motion.div
      layout
      transition={SPRING}
      className={`shell ${awake ? "awake" : ""}`}
      style={{
        width,
        height,
        borderRadius: path ? 0 : radius,
        boxShadow: path ? "none" : capsuleShadow,
      }}
    >
      {/* the glow has its own layer: a filter on the shell would be redrawn with every equalizer frame */}
      {path && look.border === "neon" && (
        <svg
          className="pointer-events-none absolute inset-0 overflow-visible"
          width="100%"
          height="100%"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          style={{ filter: `drop-shadow(0 0 ${4 + 6 * b}px ${look.accent})` }}
        >
          <path d={path.area} fill={glassOnly ? glassFill : look.colors[look.colors.length - 1]} />
        </svg>
      )}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ borderRadius: path ? 0 : "inherit", clipPath: path ? `path('${path.area}')` : undefined }}
      >
        {glassOnly && !path && <div className="absolute inset-0" style={{ background: glassFill }} />}
        <Fill look={look} width={width} height={height} />
        <div ref={spotlight} className="spotlight" />
      </div>

      {path ? (
        <svg
          className={`pointer-events-none absolute inset-0 overflow-visible ${look.border === "rainbow" ? "hue" : ""}`}
          width="100%"
          height="100%"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          shapeRendering="geometricPrecision"
        >
          <defs>
            <clipPath id={`clip-${id}`}>
              <path d={path.area} />
            </clipPath>
            <linearGradient id={`rainbow-${id}`} x1="0" y1="0" x2="1" y2="0">
              {RAINBOW.map((c, i) => (
                <stop key={i} offset={i / (RAINBOW.length - 1)} stopColor={c} />
              ))}
            </linearGradient>
          </defs>
          {glassOnly && <path d={path.area} fill={glassFill} />}
          {/* stroking a clipped path keeps the whole rim inside the shape */}
          <g clipPath={`url(#clip-${id})`} fill="none" strokeLinejoin="round">
            {look.border === "glass" && <path d={path.edge} stroke="#fff" strokeOpacity={0.23 * b} strokeWidth={2} />}
            {look.border === "neon" && <path d={path.edge} stroke={look.accent} strokeOpacity={0.4 + 0.6 * b} strokeWidth={2.5} />}
            {look.border === "double" && (
              <>
                <path d={path.edge} stroke="#fff" strokeOpacity={0.45 * b} strokeWidth={8} />
                <path d={path.edge} stroke="#09090f" strokeWidth={6} />
                <path d={path.edge} stroke={look.accent} strokeOpacity={0.4 + 0.6 * b} strokeWidth={2.4} />
              </>
            )}
            {look.border === "rainbow" && <path d={path.edge} stroke={`url(#rainbow-${id})`} strokeOpacity={0.3 + 0.7 * b} strokeWidth={3.5} />}
          </g>
          {look.border !== "none" && <path d={path.edge} fill="none" stroke="#000" strokeOpacity={0.45} strokeWidth={0.6} />}
        </svg>
      ) : (
        <>
          {look.border === "rainbow" && <div className="rainbow hue" style={{ opacity: 0.3 + 0.7 * b }} />}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              borderRadius: "inherit",
              boxShadow:
                look.border === "glass"
                  ? `inset 0 0 0 1px rgba(255,255,255,${0.225 * b}), 0 0 0 .5px rgba(0,0,0,.45)`
                  : look.border === "neon"
                    ? `inset 0 0 0 1.25px color-mix(in srgb, ${look.accent} ${40 + 60 * b}%, transparent)`
                    : look.border === "double"
                      ? `inset 0 0 0 1.2px color-mix(in srgb, ${look.accent} ${40 + 60 * b}%, transparent), inset 0 0 0 3px #09090f, inset 0 0 0 4px rgba(255,255,255,${0.45 * b}), 0 0 0 .5px rgba(0,0,0,.45)`
                      : "none",
            }}
          />
        </>
      )}

      {children}
    </motion.div>
  );
}

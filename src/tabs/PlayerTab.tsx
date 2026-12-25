import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { bridge } from "../lib/bridge";
import { clock } from "../lib/format";
import { useNow } from "../lib/hooks";
import { useT } from "../lib/i18n";
import { SPRING } from "../lib/motion";
import { control, positionAt } from "../lib/playback";
import { useStore } from "../lib/store";
import type { Lyrics, MediaState } from "../lib/types";
import { Equalizer } from "../components/Equalizer";
import { MusicIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon } from "../components/icons";
import { Button } from "../components/ui";

/** Browsers report their position late; same correction as Atoll. */
const leadFor = (source: string) => (["Chrome", "Edge", "Firefox", "Opera", "Brave", "Yandex Browser", "Browser"].includes(source) ? 0.5 : 0.05);

// kept while the program runs, so reopening the player shows the text at once
const known = new Map<string, Lyrics>();

function useLyrics(media: MediaState) {
  // the duration often arrives a moment after the title, so wait for the track to settle
  const duration = Math.round(media.duration);
  const key = `${media.artist}\n${media.title}\n${duration}`;
  const [state, setState] = useState<{ key: string; lyrics: Lyrics | null; failed: boolean }>({ key: "", lyrics: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (known.has(key)) return;
    let alive = true;
    setState({ key, lyrics: null, failed: false });
    const id = window.setTimeout(() => {
      bridge
        .invoke<Lyrics>("get_lyrics", { artist: media.artist, title: media.title, duration })
        .then((lyrics) => {
          if (known.size > 40) known.clear();
          known.set(key, lyrics);
          if (alive) setState({ key, lyrics, failed: false });
        })
        .catch(() => alive && setState({ key, lyrics: null, failed: true }));
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [key, attempt]);
  const current = state.key === key ? state : null;
  return {
    lyrics: known.get(key) ?? current?.lyrics ?? null,
    failed: !known.has(key) && (current?.failed ?? false),
    retry: () => setAttempt((a) => a + 1),
  };
}

/** The progress bar ticks five times a second; the lines re-render only when the active one changes. */
const Lines = memo(function Lines({ lyrics, active, accent }: { lyrics: Lyrics; active: number; accent: string }) {
  return lyrics.lines.map((line, i) => (
    <button
      key={i}
      type="button"
      onClick={() => control("seek", line.time)}
      className="block w-full origin-left py-1.5 text-left text-[15px] font-semibold leading-snug transition-[opacity,transform,color] duration-200"
      style={{ color: i === active ? accent : "#fff", opacity: i === active ? 1 : 0.32, transform: i === active ? "scale(1.03)" : "none" }}
    >
      {line.text || "♪"}
    </button>
  ));
});

function LyricsPane({ media, now, accent }: { media: MediaState; now: number; accent: string }) {
  const t = useT();
  const { lyrics, failed, retry } = useLyrics(media);
  const list = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const time = positionAt(media, now) + leadFor(media.source);
  let active = -1;
  if (lyrics?.synced) {
    for (let i = 0; i < lyrics.lines.length && lyrics.lines[i].time <= time; i++) active = i;
  }

  useLayoutEffect(() => {
    const el = list.current?.children[Math.max(0, active)] as HTMLElement | undefined;
    setOffset(el ? el.offsetTop + el.offsetHeight / 2 : 0);
  }, [active, lyrics]);

  const message = failed ? t("lyricsOffline") : !lyrics ? t("lyricsLoading") : lyrics.instrumental ? t("lyricsInstrumental") : lyrics.lines.length === 0 ? t("lyricsNone") : null;
  if (message) {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-2 text-center text-white/45">
        <MusicIcon size={22} />
        <span>{message}</span>
        {failed && <Button small onClick={retry}>{t("retry")}</Button>}
      </div>
    );
  }
  if (!lyrics!.synced) {
    return (
      <div className="scroll h-full space-y-1.5 pr-1 text-white/70">
        {lyrics!.lines.map((l, i) => <p key={i}>{l.text}</p>)}
      </div>
    );
  }
  return (
    <div className="lyrics relative h-full overflow-hidden">
      <motion.div ref={list} className="absolute inset-x-0 top-1/2" animate={{ y: -offset }} transition={SPRING}>
        <Lines lyrics={lyrics!} active={active} accent={accent} />
      </motion.div>
    </div>
  );
}

function Player({ media, accent }: { media: MediaState; accent: string }) {
  const t = useT();
  const now = useNow(200, media.playing);
  const [scrub, setScrub] = useState<number | null>(null);
  const position = scrub ?? positionAt(media, now);
  const progress = media.duration > 0 ? position / media.duration : 0;

  const commit = () => {
    if (scrub === null) return;
    control("seek", scrub);
    setScrub(null);
  };

  return (
    <div className="grid h-full grid-cols-[250px_1fr] gap-5">
      <div className="flex min-w-0 flex-col items-center">
        <div className="relative h-[116px] w-[116px]">
          {media.art && <img src={media.art} alt="" className="absolute inset-0 h-full w-full scale-110 rounded-3xl opacity-70 blur-xl" />}
          {media.art ? (
            <motion.img layoutId="art" src={media.art} alt="" draggable={false} className="relative h-full w-full rounded-2xl object-cover" />
          ) : (
            <motion.div layoutId="art" className="relative grid h-full w-full place-items-center rounded-2xl bg-white/10" style={{ boxShadow: `0 0 28px ${accent}66` }}>
              <MusicIcon size={40} />
            </motion.div>
          )}
        </div>
        <div className="mt-2 w-full truncate text-center text-[14px] font-semibold" title={media.title}>{media.title}</div>
        <div className="w-full truncate text-center text-white/55">{[media.artist, media.source].filter(Boolean).join(" · ")}</div>

        <div className="mt-1.5 flex w-full items-center gap-2 text-[10px] tabular-nums text-white/50">
          <span className="w-8 text-right">{clock(position)}</span>
          <input
            className="range seek"
            type="range"
            aria-label={t("seek")}
            min={0}
            max={Math.max(1, media.duration)}
            step={0.5}
            value={position}
            disabled={media.duration <= 0}
            onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
            style={{ "--fill": `${progress * 100}%` } as React.CSSProperties}
          />
          <span className="w-8">{clock(media.duration)}</span>
        </div>

        <div className="mt-1 flex items-center gap-3">
          <Button title={t("previous")} onClick={() => control("previous")}><PrevIcon size={17} /></Button>
          <Button primary title={media.playing ? t("pause") : t("play")} onClick={() => control("toggle")}>
            {media.playing ? <PauseIcon size={19} /> : <PlayIcon size={19} />}
          </Button>
          <Button title={t("next")} onClick={() => control("next")}><NextIcon size={17} /></Button>
          <Equalizer playing={media.playing} height={22} color={accent} />
        </div>
      </div>
      <LyricsPane media={media} now={now} accent={accent} />
    </div>
  );
}

export function PlayerTab({ accent }: { accent: string }) {
  const t = useT();
  const media = useStore((s) => s.media);
  if (!media) {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-2 text-center">
        <span className="text-white/40"><MusicIcon size={34} /></span>
        <div className="text-[15px] font-semibold">{t("nothingPlaying")}</div>
        <div className="text-white/45">{t("startMusic")}</div>
      </div>
    );
  }
  return <Player media={media} accent={accent} />;
}

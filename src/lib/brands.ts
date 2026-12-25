// Official marks of well-known programs. Sources: Simple Icons (CC0) and LobeHub Icons (MIT),
// see THIRD_PARTY_NOTICES.md. The logos are trademarks of their owners.
import {
  siBlender,
  siClaude,
  siDiscord,
  siFigma,
  siFirefoxbrowser,
  siGithub,
  siGooglechrome,
  siNotion,
  siObsidian,
  siObsstudio,
  siSpotify,
  siSteam,
  siTelegram,
  siVlcmediaplayer,
  siYoutube,
  siZoom,
} from "simple-icons";
import gemini from "../assets/brands/gemini.svg";
import openai from "../assets/brands/openai.svg";

export interface Brand {
  tile: string;
  /** one-colour mark drawn on the tile … */
  path?: string;
  color?: string;
  /** … or a ready picture */
  image?: string;
}

const LIGHT = "#ffffff";

/** Words looked for in the program's id, name and .exe names. */
const BRANDS: [string[], Brand][] = [
  [["obsidian"], { tile: LIGHT, path: siObsidian.path, color: `#${siObsidian.hex}` }],
  [["obs"], { tile: "#302e31", path: siObsstudio.path, color: LIGHT }],
  [["claude"], { tile: `#${siClaude.hex}`, path: siClaude.path, color: LIGHT }],
  [["chatgpt", "openai"], { tile: LIGHT, image: openai }],
  [["gemini"], { tile: LIGHT, image: gemini }],
  [["spotify"], { tile: "#121212", path: siSpotify.path, color: `#${siSpotify.hex}` }],
  [["discord"], { tile: `#${siDiscord.hex}`, path: siDiscord.path, color: LIGHT }],
  [["telegram"], { tile: LIGHT, path: siTelegram.path, color: `#${siTelegram.hex}` }],
  [["steam"], { tile: "#171a21", path: siSteam.path, color: LIGHT }],
  [["figma"], { tile: "#1e1e1e", path: siFigma.path, color: `#${siFigma.hex}` }],
  [["chrome"], { tile: LIGHT, path: siGooglechrome.path, color: `#${siGooglechrome.hex}` }],
  [["firefox"], { tile: "#20123a", path: siFirefoxbrowser.path, color: `#${siFirefoxbrowser.hex}` }],
  [["youtube"], { tile: LIGHT, path: siYoutube.path, color: `#${siYoutube.hex}` }],
  [["notion"], { tile: LIGHT, path: siNotion.path, color: "#000000" }],
  [["vlc"], { tile: LIGHT, path: siVlcmediaplayer.path, color: `#${siVlcmediaplayer.hex}` }],
  [["blender"], { tile: "#232323", path: siBlender.path, color: `#${siBlender.hex}` }],
  [["github"], { tile: LIGHT, path: siGithub.path, color: `#${siGithub.hex}` }],
  [["zoom"], { tile: `#${siZoom.hex}`, path: siZoom.path, color: LIGHT }],
];

/** Whole words only ("obs" must not match "jobs"); digits may follow, as in obs64.exe. */
export function brandFor(rule: { id: string; name: string; exe: string[] }): Brand | null {
  const words = [rule.id, rule.name, ...rule.exe]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  return BRANDS.find(([keys]) => keys.some((k) => words.includes(k)))?.[1] ?? null;
}

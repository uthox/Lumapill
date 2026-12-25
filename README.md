<p align="center">
  <img src="docs/images/banner.png" alt="Dynamic Island for Windows" width="100%">
</p>

<p align="center">
  <b>English</b> · <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4" alt="Windows 10 | 11">
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB" alt="Tauri v2">
  <img src="https://img.shields.io/badge/Rust-backend-DEA584" alt="Rust">
  <img src="https://img.shields.io/badge/React-TypeScript-61DAFB" alt="React + TypeScript">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT">
</p>

A small capsule that lives at the top of your screen and opens into a hub with your music, lyrics, timers and everyday tools.
A ground-up rebuild of [Atoll](https://github.com/Fuwni/dynamic-island-windows) by Fuwni on Rust, Tauri v2 and React.

> **Early release.** The app has not been tested on a real Windows PC yet. The prebuilt binary is cross-compiled and unsigned, so SmartScreen may warn you. Bug reports are welcome.

## Compact island

<img src="docs/images/compact.png" alt="Now playing, timer with music, running app" width="100%">

It shows one thing at a time, chosen by the priority you set.

## Player with synced lyrics

<img src="docs/images/player.png" alt="Player with synced lyrics" width="100%">

## Tools

<img src="docs/images/tools.png" alt="Timer, clipboard, system monitor, weather" width="100%">

Also inside: notes, a file tray, screenshots and on-device text recognition (Windows OCR).

## Themes

<img src="docs/images/themes.png" alt="Six of the eight built-in themes" width="100%">

Eight built-in themes, four shapes (pill, notch, liquid wave, squircle), five border styles, custom colours, images and GIF backgrounds.

## Settings

<img src="docs/images/settings.png" alt="App priority, design, hotkeys, languages" width="100%">

<sub>Screenshots show the real interface filled with demo data, placed on a sample background.</sub>

## Download

1. Get the latest archive from [Releases](../../releases/latest).
2. Unpack it, keeping `dynamic-island.exe` and `WebView2Loader.dll` in the same folder.
3. Run `dynamic-island.exe`. To quit, use the tray icon.

WebView2 Runtime is required (already part of Windows 11).

## Controls

| Action | How |
|---|---|
| Hide / show | `Alt + Q`, or click the tray icon |
| Open the hub | `Alt + E`, click or scroll down on the capsule |
| Play / pause | `Alt + Space` |
| Collapse | move the cursor away, click outside, `Esc` |
| Move | `Shift` + drag |
| Ghost mode | hold `Alt` |

Hotkeys can be changed in Settings. If another program already owns one (PowerToys often takes `Alt + Space`), you will see a warning there.

## Build from source

You need Node.js 22 LTS (or 20.19+), Rust stable (MSVC toolchain), Visual Studio Build Tools with the C++ desktop workload, and WebView2 Runtime.

```powershell
npm install
npm run tauri dev      # development
npm run tauri build    # release build and installer
```

The binary appears in `src-tauri\target\release\`, the installer in `src-tauri\target\release\bundle\nsis\`.
`npm run dev` alone opens the interface in a browser with demo data.
Tests: `cd src-tauri; cargo test`.

## Privacy

- Settings and notes stay in `%APPDATA%\DynamicIsland\`.
- Clipboard history and the file tray are kept in memory only.
- Only the track title and artist (to [LRCLIB](https://lrclib.net), for lyrics) and the city name (to [Open-Meteo](https://open-meteo.com), for weather) are sent online.

## Known limitations

- The desktop behind the transparent window is not blurred; the glass is kept dense so text stays readable.
- The dot next to OBS means OBS is running, not that it is recording.
- Claude, ChatGPT and Gemini in a browser are detected by the window title, which does not always work.
- Frame rate and memory use have not been measured.
- Close the original Atoll before starting: both use the same hotkeys.

## Project layout

```
src/              interface (React + TypeScript)
src-tauri/src/    backend (Rust): media, lyrics, windows, system, clipboard, OCR, tray
docs/images/      pictures for this page
```

## Credits and license

[MIT](LICENSE) © 2026 uthox.
Based on ideas and parts of the logic of [Atoll](https://github.com/Fuwni/dynamic-island-windows) (MIT), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This is an independent project, not affiliated with or endorsed by Apple or Microsoft. Dynamic Island, macOS, visionOS and Liquid Glass are trademarks of Apple Inc. Program logos shown in the app belong to their owners.

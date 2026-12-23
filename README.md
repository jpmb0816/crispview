# CrispView

**Sharper video on any website.** CrispView is a browser extension for Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers. It upscales any `<video>` in real time on your own GPU. Click ✦ in the player and the picture becomes sharper and cleaner. Nothing is uploaded and nothing is tracked.

> **Powered by [Anime4K](https://github.com/bloc97/Anime4K)** by bloc97 (MIT), the open-source neural upscaler, and its WebGPU port [anime4k-webgpu](https://github.com/Anime4KWebBoost/Anime4K-WebGPU). It works best on anime, cartoons and other line art; see [Scope and limitations](#scope-and-limitations).

![Bicubic vs Anime4K](docs/images/compare-anime.png)
<sub>Left: bicubic 2× (what the browser normally does). Right: Anime4K mode A 2×. Source: a 720p JPEG of <a href="https://commons.wikimedia.org/wiki/File:Wikipe-tan_full_length.png">Wikipe-tan</a> by Kasuga (CC BY-SA 3.0).</sub>

## Contents
- [Comparison](#comparison)
- [Features](#features)
- [Install](#install)
- [How to use](#how-to-use)
- [Modes](#modes)
- [Settings](#settings)
- [Scope and limitations](#scope-and-limitations)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [How it works](#how-it-works)
- [Bug reports and contact](#bug-reports-and-contact)
- [Privacy](#privacy)
- [Credits and license](#credits-and-license)

## Comparison
| Bicubic 2× (left) vs Anime4K A 2× (right) |
|---|
| ![](docs/images/compare-ep02.png)<br><sub>Character close-up: [Pepper&Carrot](https://www.peppercarrot.com) ep. 2 by David Revoy, CC BY 4.0</sub> |
| ![](docs/images/compare-ep03.png)<br><sub>Busy market scene: [Pepper&Carrot](https://www.peppercarrot.com) ep. 3 by David Revoy, CC BY 4.0</sub> |
| ![](docs/images/compare-ep04.png)<br><sub>Dark night scene: [Pepper&Carrot](https://www.peppercarrot.com) ep. 4 by David Revoy, CC BY 4.0</sub> |
| ![](docs/images/compare-anime.png)<br><sub>Anime-style cel art: [Wikipe-tan](https://commons.wikimedia.org/wiki/File:Wikipe-tan_full_length.png) by Kasuga, CC BY-SA 3.0 (scaled to 720p and JPEG-compressed to look like a stream)</sub> |
| ![](docs/images/compare-1.png)<br><sub>Painted comic art: [Pepper&Carrot](https://www.peppercarrot.com) ep. 1 by David Revoy, CC BY 4.0</sub> |
| ![](docs/images/compare-2.png)<br><sub>Pepper&Carrot ep. 1 by David Revoy, CC BY 4.0</sub> |

The live split view inside the browser (Alt+Shift+C):

![Split view](docs/images/split-view.png)

Make your own comparison from any video (needs ffmpeg with libplacebo and a Vulkan GPU):
```powershell
.\tools\compare.ps1 -In episode.mkv -At 312 -Out compare.png [-Mode A|B|C] [-Source 720] [-Crop "960:720:800:360"]
```

## Features
- **One click:** a ✦ button is added to the player's control bar (YouTube, Video.js, JW Player, Plyr, Vidstack, Shaka, ArtPlayer, DPlayer, MediaElement, Flowplayer, Clappr). Unknown players and plain `<video controls>` get a small floating toolbar instead.
- **Works everywhere on the page:** players in iframes and web components (open shadow DOM) are found too.
- **Two renderers:** WebGPU (fastest) and a WebGL2 fallback that runs the original Anime4K GLSL shaders.
- **Seven modes:** A, B, C, A+A, B+B, C+A and Fast. You can set a different mode for each video.
- **Split view:** compare the original and Anime4K side by side; the divider follows your mouse.
- **Smart output size:** renders only as large as the video is shown on screen (1× to 2×), or always 2×.
- **Auto-downgrade:** if the video starts dropping frames, it steps down (A+A → A → Fast) and finally turns off.
- **Power aware:** no GPU work in hidden tabs, plus an optional battery saver.
- **Auto-upscale per site,** a badge on the toolbar icon, and an fps readout in the popup.
- **Fullscreen that keeps Anime4K,** including players inside iframes that aren't allowed to go fullscreen.
- **Keyboard shortcuts** that also work in fullscreen.

| Popup: videos | Popup: settings |
|---|---|
| ![](docs/images/popup-videos.png) | ![](docs/images/popup-settings.png) |

## Install
The extension isn't in any extension store yet, so your browser loads it as an "unpacked" extension from a folder on your PC. This works in any Chromium browser that supports **Load unpacked**: Chrome, Edge, Brave, Opera, Vivaldi and others. You can add it to several browsers from the same folder.

Each [release](https://github.com/jpmb0816/crispview/releases/latest) has two downloads:

| File | For |
|---|---|
| `CrispView-Setup-<version>.exe` | Windows installer (recommended). Install, update, repair, uninstall. |
| `crispview-<version>.zip` | The plain extension for a manual "Load unpacked" install (any OS and any Chromium browser, and the store upload). |

**Windows installer:**
1. Run `CrispView-Setup-<version>.exe`. Admin rights aren't needed. The installer isn't code-signed, so if SmartScreen warns you, click **More info → Run anyway**.
2. It installs the extension to `%LOCALAPPDATA%\Programs\CrispView\extension`. On the last page it copies that path to your clipboard and has an **Open extensions page** button, which opens your default browser if it's Chromium-based.
3. On the extensions page (`chrome://extensions`, `edge://extensions`, `brave://extensions`, `opera://extensions`, `vivaldi://extensions`), turn on **Developer mode** and click **Load unpacked**.
4. In the folder picker, click the address bar, paste the path with Ctrl+V, press Enter, then click **Select Folder**.
5. Pin CrispView (puzzle-piece icon → pin). Reload any tab that already has a video open.

Don't move or delete that folder, because the browser loads CrispView from it.

To update or repair, run a newer (or the same) setup .exe. It detects the installed version and offers **Update**, or for the same version **Repair** or **Uninstall**. It always reuses the same folder, so the browser keeps your settings: click ↻ on the CrispView card on the extensions page afterwards.

**Uninstall:** use **Settings → Apps → CrispView (browser extension) → Uninstall**. When it finishes, it explains how to remove CrispView on each browser's extensions page (click **Remove**) and offers to open that page.

**Manual install (any OS):**
1. Download `crispview-<version>.zip` from [Releases](https://github.com/jpmb0816/crispview/releases/latest) and unzip it to a folder you'll keep.
2. Open your browser's extensions page (for example `chrome://extensions`), turn on **Developer mode**, click **Load unpacked** and select that folder.

**From source:**
1. Install [Node.js](https://nodejs.org) 18 or newer.
2. In a terminal:
   ```bash
   git clone https://github.com/jpmb0816/crispview.git
   cd crispview
   npm install
   npm run build
   ```
3. Open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `dist/` folder.
5. Pin the extension (puzzle-piece icon → pin) so you can see the popup and the badge.

**Requirements:** a Chromium browser based on Chrome 121 or newer (Chrome, Edge, Brave, Opera, Vivaldi...), with hardware acceleration on (Settings → System → *Use graphics acceleration when available*). A dedicated GPU is recommended for modes A to C+A; integrated GPUs should use **Fast**.

**Update:** with the installer, see above; with a manual install, unzip the new version over the old folder; from source, run `git pull`, then `npm run build`, then click ↻ on the extension card on the extensions page. Already-open tabs need a reload.

## How to use
1. Play a video on any site.
2. Turn upscaling on in one of three ways:
   - Click **✦** in the player's control bar, or in the floating toolbar at the top-right corner of the video (it appears when you move the mouse).
   - Click the extension icon and use the switch next to the video.
   - Press **Alt+Shift+U**.
3. ✦ turns purple while upscaling. Red means an error; hover over it to see why.

| Shortcut | Action |
|---|---|
| Alt+Shift+U | Toggle Anime4K on the main video (an active one, else a playing one, else the largest) |
| Alt+Shift+M | Switch to the next mode |
| Alt+Shift+C | Toggle the split view (original / Anime4K) |

Change the keys at `chrome://extensions/shortcuts`. The defaults also work as a fallback inside the page when Chrome hasn't assigned them.

**Fullscreen:** with the player's own fullscreen button, Anime4K stays on. For plain videos, use **⛶** in the floating toolbar (or double-click the video): it fullscreens the player box, so the upscaled image and the buttons stay visible.

## Modes
| Mode | Chain (one 2× stage) | Best for |
|---|---|---|
| **A** | Restore CNN VL → Upscale CNN x2 VL | Most 1080p anime; the default |
| **B** | Restore CNN Soft VL → Upscale CNN x2 VL | Blurry or 720p sources |
| **C** | Upscale Denoise CNN x2 VL | Noisy or low-bitrate video |
| **A+A** | A, then Restore CNN M | Sharpest result; heaviest on the GPU |
| **B+B** | B, then Restore CNN Soft M | Softer two-pass result |
| **C+A** | C, then Restore CNN M | Denoise, then restore |
| **Fast** | Restore CNN M → Upscale CNN x2 M | Laptops and integrated GPUs |

All modes start with Anime4K's Clamp Highlights pass, which prevents bright ringing around edges.

## Settings
| Setting | What it does |
|---|---|
| Upscale mode | Global default mode. Each video can override it from the popup. |
| Renderer | **Auto** (WebGPU, falling back to WebGL2), **WebGPU** or **WebGL2**. |
| Output size | **Fit display** renders up to the on-screen size (max 2×). **Always 2×** always renders at twice the resolution. |
| Battery saver | Doesn't upscale while the laptop is unplugged. |
| Auto-downgrade | Steps down or turns off when frames drop. |
| Button in video players | Shows or hides the ✦ button. |
| Auto-upscale on this site | On the Videos tab: starts automatically on this site whenever a video plays. |

## Scope and limitations
**In scope:** any HTML5 `<video>` element on regular websites, in the top page, in iframes, or in open shadow roots, played in a Chromium browser.

**Not supported:**
- **Cross-origin video without CORS.** If a site serves the video file from another domain without CORS headers, the browser won't let any extension read its pixels. ✦ turns red with "Blocked: cross-origin video without CORS". Streams played through Media Source Extensions (blob: URLs, which covers most HLS/DASH players) work fine.
- **DRM-protected video** (Netflix, Disney+, Prime Video, Crunchyroll's Widevine streams and similar). Protected frames can't be read by WebGPU or WebGL, by design.
- **Pages the browser protects:** the Chrome Web Store, `chrome://` pages, and `file://` pages unless you allow file access in the extension's details.
- **Closed shadow roots and canvas-based players.** Videos hidden in closed shadow DOM, or players that draw to their own canvas, aren't detected.
- **Picture-in-Picture** shows the original video, not the upscaled one.
- **Firefox and Safari** aren't supported (Chrome MV3 APIs).

**Things to know:**
- **Performance depends on your GPU.** 1080p → 4K in mode A runs in real time on a mid-range desktop GPU; the measured figure was 24.5 fps for a 24 fps source on an RX 9060 XT. Integrated GPUs should use **Fast** and **Fit display**. The WebGL2 renderer is slower than WebGPU.
- **The output is at most 2×.** Sources already at or above the display size gain little; with *Fit display*, the upscale step is skipped automatically for them.
- **Anime4K is made for anime and line art.** Live-action video can look painterly or over-sharpened.
- **Overlays on top of the video**, such as some subtitle renderers or player gestures, sit above or below our canvas depending on the site. If a site's controls disappear, move the mouse to show them, or report the site.
- **Bare-video fullscreen started by a site's own script:** the upscaled picture still shows, but Chrome sends every click to the video. Use the keyboard shortcuts there.
- **Keyboard shortcuts:** Chrome assigns suggested keys only on first install, and skips keys it already uses. If a shortcut doesn't work, set it at `chrome://extensions/shortcuts`.
- **Fullscreen in automated or remote-controlled browsers** (Playwright, Puppeteer) may only fill the page. This is a limitation of those environments, not of the extension.

## Troubleshooting
| Symptom | Fix |
|---|---|
| No ✦ button | Reload the page (tabs opened before installing don't have the extension yet). Check that "Button in video players" is on. Use the popup switch instead. |
| ✦ is red: "WebGPU is not available" | Turn on hardware acceleration, or set Renderer to **WebGL2**. Check `chrome://gpu`. |
| ✦ is red: "cross-origin video without CORS" | The site doesn't allow it. See [Scope and limitations](#scope-and-limitations). |
| Choppy playback | Use **Fast** mode and **Fit display**, and keep Auto-downgrade on. |
| Space or arrow keys don't work in the player | Click on the video once so the player has keyboard focus. |
| Black or frozen image | Toggle ✦ off and on. The GPU device may have been reset by the driver. |

## Development
```bash
npm install
npm run build      # bundle src/ into dist/
npm run watch      # rebuild on change
npm run package    # dist/ → release/crispview-<version>.zip (store upload) + CrispView-Setup-<version>.exe (Windows installer, needs Inno Setup 6)
```
**Project layout:**
```
src/
  manifest.json
  background.js          shortcuts, toolbar badge
  content/
    index.js             video detection (incl. shadow DOM), messages, settings
    controller.js        one per <video>: overlay canvas, buttons, perf watch, compare
    players.js           player adapters (add a player: one entry in PLAYERS)
    renderer.js          WebGPU renderer (anime4k-webgpu presets) + shared render loop
    webgl.js             WebGL2 renderer: runs the upstream mpv GLSL shaders
    fullscreen.js        fullscreen relay for iframes without fullscreen permission
    content.css          injected styles (all classes prefixed a4k-)
  popup/                 popup UI (ui.js holds reusable components)
  shared/                constants, settings validation, DOM helper, icons
shaders/                 upstream Anime4K GLSL (MIT, bloc97)
tools/
  test-extension.cjs     end-to-end test in real Chrome (npm test)
  open-browser.cjs       opens Chrome with dist/ loaded, for manual testing
  inspect-live.cjs       attaches to that browser and reports videos, buttons and fps
  compare.ps1            makes bicubic vs Anime4K comparison images
  upscale.ps1            offline: upscales a video file with Anime4K via ffmpeg/libplacebo
  zip.mjs                dependency-free zip writer for packaging
test/                    local test pages (plain video, Video.js, web component, iframe)
docs/                    FEATURES.md, STORE.md, PRIVACY.md, images
```

**Testing:** the end-to-end tests drive real Chrome through `playwright-core`, which isn't a dependency; install it anywhere and point `NODE_PATH` at it. Put any test video at `sample/ep2.mp4` (ignored by git), or point `A4K_VIDEO` at one.
```bash
NODE_PATH=/path/to/node_modules npm test -- [url] [--backend=auto|webgpu|webgl] [--mode=A]
# A4K_PORT=<port> and A4K_PROFILE=<dir> override the test server port and the Chrome profile.
```

**Conventions:**
- No `innerHTML`.
- Injected classes are prefixed `a4k-`.
- All messages and settings are validated.
- New players go in `PLAYERS`; new modes go in `MODES` (constants) and `PRESETS` (renderer), plus `CHAINS` in `webgl.js`.

See [docs/FEATURES.md](docs/FEATURES.md) for a detailed description of every feature.

### Offline file upscaling
`tools/upscale.ps1` writes an upscaled copy of a video file. It needs ffmpeg built with libplacebo and a Vulkan GPU; encoding uses AMD AMF (`hevc_amf`).
```powershell
.\tools\upscale.ps1 -In episode.mkv [-Out out.mp4] [-Mode A|B|C] [-Start 60 -Duration 30] [-Qp 20]
```

## How it works
1. The content script finds `<video>` elements and adds the ✦ button.
2. When you turn it on, it places a `<canvas>` exactly over the video. The canvas has `pointer-events: none`, so the player's controls keep working.
3. For each new video frame (`requestVideoFrameCallback`):
   - **WebGPU:** the frame is copied to a texture and run through the [anime4k-webgpu](https://github.com/Anime4KWebBoost/Anime4K-WebGPU) compute pipelines.
   - **WebGL2:** the upstream mpv `.glsl` hook shaders are parsed (`//!HOOK`, `//!BIND`, `//!SAVE`, `//!WHEN` …) and run as fragment passes. Textures are reused by lifetime.
4. The result is drawn into the canvas at the output size. The renderer (about 4 MB, mostly shader weights) is loaded only the first time you turn upscaling on.

## Bug reports and contact
Found a bug? [Open an issue](https://github.com/jpmb0816/crispview/issues/new).

**Site not supported?** If a site has no ✦ button, shows a black or frozen picture, or the popup says the video can't be read, please report it with the site name in the title (for example "Site not supported: example.com"). Each report helps add support for more players.

Please include:
- The site URL (or the player it uses) and what you expected to happen.
- Your browser and its version (`chrome://version`), OS and GPU.
- The mode and settings you used, and the renderer and fps shown in the popup.
- A screenshot or short recording, if it helps.

Questions and feature ideas are welcome as issues too.

## Privacy
Everything runs locally. There are no servers, no analytics and no data collection. Settings are stored with `chrome.storage.sync`. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Credits and license
- [Anime4K](https://github.com/bloc97/Anime4K) by bloc97: the shaders and CNN models (MIT).
- [anime4k-webgpu](https://github.com/Anime4KWebBoost/Anime4K-WebGPU): the WebGPU port (MIT).
- [Lucide](https://lucide.dev) icons (ISC).

This project is released under the [MIT License](LICENSE). Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Sample images: Wikipe-tan by Kasuga (CC BY-SA 3.0) and Pepper&Carrot by David Revoy (CC BY 4.0); the comparison images derived from them are under the same licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

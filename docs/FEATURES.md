# FEATURES

## Offline file upscaler: `tools/upscale.ps1` (added 2026-12-23)
- **What it does:** upscales a video file 2× with Anime4K and writes a new file.
- **How it works:** ffmpeg's `libplacebo` filter runs the upstream Anime4K v4.0 GLSL shaders (in `shaders/`) on the GPU through Vulkan.
- **Encoding:** video is HEVC via AMD AMF (`hevc_amf`) at constant QP. Audio and subtitles are copied unchanged.
- **Modes** (the standard Anime4K HQ chains, one 2× stage):
  - **A:** ClampHighlights → Restore_CNN_VL → Upscale_CNN_x2_VL
  - **B:** ClampHighlights → Restore_CNN_Soft_VL → Upscale_CNN_x2_VL
  - **C:** ClampHighlights → Upscale_Denoise_CNN_x2_VL
- **Usage:** `.\tools\upscale.ps1 -In <file> [-Out <file>] [-Mode A|B|C] [-Start <sec> -Duration <sec>] [-Qp 20]`
- **Requires:** ffmpeg built with libplacebo (checked against `C:\ffmpeg\bin`), a Vulkan GPU, and an AMD GPU for `hevc_amf`.
- **Measured:** 1080p → 4K Mode A runs at about 1.5–1.7× real time on an RX 9060 XT.

## Chrome extension v0.1.0 (added 2026-12-23)
Build with `npm run build`, then load `dist/` in `chrome://extensions` → Developer mode → Load unpacked.

### Video detection (`src/content/index.js`)
- Runs in every frame, including iframes such as embedded players.
- Watches the DOM through a MutationObserver, debounced to 400 ms.
- Ignores videos smaller than `MIN_VIDEO_SIZE` (120 px, in `src/shared/constants.js`).
- Cleans up controllers when their video is removed.

### Player button (`src/content/players.js`, `controller.js`)
- Injects a ✦ toggle into known players. It goes before the fullscreen button and borrows the player's own button classes.
- Known players: YouTube, Video.js, JW Player, Plyr, Vidstack, Shaka, ArtPlayer, DPlayer, MediaElement, Flowplayer, Clappr.
- Fallback for unknown players: finds a "fullscreen"-looking button near the video. It stops climbing the DOM once an ancestor contains another video.
- **Floating toolbar fallback** (2026-12-23): used when no control bar is found (native `controls`, unknown players).
  - Sits in the video's top-right corner (`.a4k-float[data-a4k-ui]`). Shows on mousemove and hides after 2.5 s. Stays visible while in the error state.
  - Holds ✦ and, for native-controls videos, ⛶.
  - If a real control bar appears later, the button moves into it.
- **Fullscreen with native controls** (2026-12-23):
  - Chrome renders a fullscreen `<video>` alone and routes every click to it, so overlay buttons can't work there.
  - We therefore add `controlsList="nofullscreen"` (removed on cleanup). ⛶ and double-click fullscreen the video's parent instead, styled by `.a4k-fs` in `content.css`, with the canvas and toolbar inside.
- **Canvas peek:** on native-controls videos, mouse movement fades the canvas (`.a4k-peek`) so Chrome's built-in controls stay visible.
- **Bare-video fullscreen started by a site script:** the canvas is lifted into the top layer with the Popover API (`syncTopLayer`), so the upscaled image still shows. Buttons can't be clicked in that mode.
- Re-injects the button if the player re-renders its controls. When no player is found, it re-checks at most every 3 s.
- Button states: off, starting (pulsing), on (purple glow), error (red, with the reason in the tooltip).
- **To add a player:** add one entry to `PLAYERS`.

### Renderer (`src/content/renderer.js`)
- Built as a separate ESM chunk (`dist/renderer.js`) and loaded lazily on first enable. It is a web-accessible resource with `use_dynamic_url`.
- Uses the `anime4k-webgpu` presets with our own render loop:
  - Each frame (`requestVideoFrameCallback`) is copied to an `rgba16float` texture.
  - The preset runs its passes, then a blit draws to the overlay `<canvas>`.
- Output is 2× the video size, clamped to the GPU's `maxTextureDimension2D`.
- One GPU device is shared per frame. It resets if the device is lost.
- Errors:
  - Cross-origin video without CORS shows "Blocked: cross-origin video without CORS."
  - Device loss turns upscaling off and shows the error.
- **To add a mode:** add it to `MODES` in `constants.js` and to `PRESETS` in `renderer.js`.

### Overlay (`controller.js` `layout()`)
- The canvas is inserted right after the `<video>`, absolutely positioned over its box.
- Copies the video's object-fit, z-index and transform.
- Re-laid out by a ResizeObserver and on `fullscreenchange`. `pointer-events: none`, so the player's controls stay usable.

### Popup (`src/popup/`)
- **Tabs:** Videos, Settings, About. Arrow keys move between tabs.
- **Videos tab:** lists videos from all frames through `chrome.scripting.executeScript` (`globalThis.__a4kList`).
  - Videos are grouped by frame in collapsible sections. The grouping is skipped when there is a single frame with three or fewer videos.
  - Each row shows the index, resolution, player name (or "No player button"), state and error.
  - Each row has a locate button (scrolls to and outlines the video) and an on/off switch.
- **Live updates:** content scripts send `a4k:changed`, and the popup re-renders when the data changes.
- **Settings tab:** mode (A, B, C, A+A, B+B, C+A) and the player-button toggle, stored in `chrome.storage.sync` and validated by `sanitize()`. Changing the mode restarts active renderers.
- **About tab:** WebGPU status, version and credits.
- **Reusable components** in `ui.js`: Switch, IconButton, Badge, Collapsible, Segmented, Row, EmptyState, Tabs. Icons are Lucide (`src/shared/icons.js`), built with `createElementNS`.

### Live testing tools
- `tools/open-browser.cjs`: opens real Chrome with `dist/` loaded and CDP on :9333, and stays open for manual browsing.
- `tools/inspect-live.cjs [--toggle]`: attaches to that browser.
  - Lists the videos, buttons and canvases in every tab and frame.
  - `--toggle` clicks the button, then logs fps and saves a screenshot.

### Security
- No `innerHTML` anywhere. All page-derived text goes through `textContent`.
- Message handlers check `sender.id === chrome.runtime.id` and validate message types and IDs.
- Settings are sanitized against allowlists.
- Strict extension CSP: `script-src 'self'; object-src 'none'`.
- Permissions: `storage` and `scripting`, plus `<all_urls>` hosts (needed to run on every site).

### Testing (`tools/test-extension.cjs`, `npm test [url]`)
- Serves `test/index.html` (a plain `<video>` and Video.js) with `sample/ep2.mp4`.
- Opens real Chrome with the `.profile/` (or `A4K_PROFILE`) profile. The extension is loaded through CDP `Extensions.loadUnpacked`, because branded Chrome 137+ ignores `--load-extension`.
- Clicks the injected button in any frame and logs state, canvas size and fps. Screenshots go to `test/shots/`.
- **Results on 2026-12-23 (RX 9060 XT):**
  - Local Video.js page: 1080p → 3840×2160 at 24.5 fps.
  - A third-party site with a Vidstack player inside an iframe: the button was injected and it ran at 3840×2160, 24.5 fps.

## v0.2.0 (added 2026-12-23)

### WebGL2 fallback renderer (`src/content/webgl.js`)
- Used when WebGPU is unavailable (Renderer: Auto), or forced in Settings → Renderer.
- Runs the upstream Anime4K mpv GLSL shaders from `shaders/` directly. esbuild bundles them as text into `renderer.js`.
- **How it works:**
  - Parses the `//!DESC/HOOK/BIND/SAVE/WIDTH/HEIGHT/WHEN` directives and maps mpv macros (`X_tex`, `X_texOff`, `X_pos`, `X_pt`, `X_size`) to GLSL ES 3.0.
  - Builds a pass plan for each input size and reuses RGBA16F textures by their lifetime.
- **Chains** (upstream mpv modes at one 2× stage):
  - A: Clamp → Restore_VL → Upscale_VL
  - B: Clamp → Restore_Soft_VL → Upscale_VL
  - C: Clamp → Upscale_Denoise_VL
  - A+A, B+B and C+A add a Restore M pass after the upscale.
- **Requires:** `EXT_color_buffer_float` or `EXT_color_buffer_half_float`.

### Keyboard shortcuts (`src/background.js`, manifest `commands`)
- **Alt+Shift+U:** toggles (Alt+Shift+A is taken by Chrome) the main video. It picks a video that is already upscaling, else a playing one, else the largest, across all frames. Works in every fullscreen mode, including script-started bare-video fullscreen.
- **Alt+Shift+M:** switches to the next mode.
- Change the keys at `chrome://extensions/shortcuts`. Settings links there.

### Shadow DOM videos (`index.js`)
- Scans open shadow roots, watches them with the MutationObserver, and adopts `content.css` into them as a constructed stylesheet.

### Performance readout and auto-downgrade
- Each popup row shows `backend · mode · fps` while upscaling, refreshed every 1.5 s.
- Every 2 s the controller compares `getVideoPlaybackQuality()` dropped frames against total frames. After two checks above 20% drops it steps down: A+A → A, B+B → B, C+A → C. A single-pass mode turns off with an explanation.
- Can be switched off in Settings (Auto-downgrade).

### Auto-upscale on this site
- A switch on the Videos tab. The setting stores the top-level hostname, also for players in iframes (via `location.ancestorOrigins`).
- Upscaling starts when a video plays. If you turn a video off by hand, it stays off.

### Input handling
- Injected buttons never take focus on mouse press, and only Enter and Space are stopped at the button. After a click, focus returns to the player (or a native-controls video), so player shortcuts (Space, arrow keys) keep working.
- On native-controls videos, clicking the video toggles play/pause. The click is ignored on the control bar, and nothing happens if the browser already toggled playback.

### Settings (validated in `settings.js`)
- `backend`: auto, webgpu or webgl.
- `autoDowngrade`: boolean.
- `autoSites`: up to 200 hostnames, each checked against `^[a-z0-9.-]+$`.

### Fullscreen from restricted iframes (`src/content/fullscreen.js`, added 2026-12-23)
- **Problem:** inside an iframe without `allow="fullscreen"`, `requestFullscreen()` is refused, so our ⛶ could only fill the page.
- **Fix:**
  - The frame stretches the player over its own viewport (`.a4k-pfs`) and posts `enter` to its parent.
  - Each parent page stretches the `<iframe>` and passes the request up. The top page calls `requestFullscreen()` on the iframe; the click's user activation reaches ancestor frames.
  - Leaving fullscreen (⛶, Esc, browser) sends `off` back down the chain and removes all classes.
- Page scrollbars are hidden while active (`.a4k-pfs-root`).

## v0.3.0 (added 2026-12-23)

### Fast mode (`F`)
- Restore CNN M → Upscale CNN x2 M: much lighter than the VL presets.
- On WebGPU it is the `ModeFast` class in `renderer.js`, built from anime4k-webgpu's `CNNM` and `CNNx2M`. On WebGL2 the chain is Clamp → `Restore_CNN_M` → `Upscale_CNN_x2_M`.
- Auto-downgrade path: A+A/B+B/C+A → A/B/C → Fast → off.

### Output size (`outputScale`)
- **Fit display** (default): the canvas renders only as large as the video is shown × devicePixelRatio, between 1× and 2× in 0.25 steps. It rebuilds when the player is resized, for example on fullscreen.
- **Always 2×:** the previous behaviour.
- In WebGL2 the upscale passes are skipped automatically (by `//!WHEN`) when the display is less than 1.2× the source size.

### Power
- No GPU work while the tab is hidden (`document.hidden`).
- **Battery saver** setting: upscaling is blocked while unplugged (`navigator.getBattery`, secure pages only). It resumes automatically when charging if it was on before.

### Toolbar badge (`background.js`)
- Shows the number of videos being upscaled in the tab, summed over all frames from the `a4k:changed {active}` messages. Cleared when the page reloads.

### Per-video mode
- Each row on the Videos tab has a mode dropdown: "default" follows the global setting, or pick a mode for that video only.
- Message: `a4k:mode {id, mode}`, validated against `MODES`.

### A/B compare (split view)
- The ⫼ button on a row, or Alt+Shift+C, toggles it for the main video.
- The canvas is clipped (`clip-path: inset`) right of a divider that follows the mouse, with "Original | Anime4K" labels (`.a4k-split`).

### Store packaging
- `npm run package` writes `release/crispview-<version>.zip` using `tools/zip.mjs`, a dependency-free deflate zip writer (GNU tar can't write zip files).
- Releases: tag `v<version>` and attach the zip to a GitHub release (`gh release create`). Unzip and Load unpacked to install without building.
- Listing text and permission justifications: `docs/STORE.md`. Privacy policy: `docs/PRIVACY.md`.

## Windows installer (added 2026-12-23)
`installer/crispview.iss` (Inno Setup 6). `npm run package` compiles it to `release/CrispView-Setup-<version>.exe` when ISCC is found (the default install folders, or the `ISCC` environment variable). Releases ship two assets: the setup .exe (Windows, recommended) and `crispview-<version>.zip` (manual Load unpacked, and the store upload).
- Installs per user, with no admin rights, to `%LOCALAPPDATA%\Programs\CrispView\extension` (`{autopf}`; the directory page is shown only on the first install). Reinstalls reuse the same folder, so the unpacked extension keeps its ID and Chrome keeps the user's settings.
- Detects an existing install from the version in its uninstall key. A newer installer asks to update. The same version offers Yes = Repair, No = Uninstall, Cancel. An older installer offers to install anyway or uninstall. Silent mode (`/VERYSILENT`) skips the prompts.
- Clears `{app}\extension` before copying, so files removed in a new version don't linger. It also cleans up the earlier PowerShell installer's files and registry key.
- Works with any Chromium browser that supports Load unpacked (Chrome, Edge, Brave, Opera, Vivaldi). "Open extensions page" uses the default browser if it is Chromium-based (from the https UserChoice ProgId), otherwise the first one installed, and opens that browser's own extensions URL.
- A custom page after installing explains Developer mode → Load unpacked (or "click reload" after an update or repair). It shows the folder path, copies it to the clipboard, and has Copy path and Open Chrome extensions buttons. 
- Appears in Settings → Apps as "CrispView (browser extension)". After uninstalling, it explains how to remove the extension in `chrome://extensions` and offers to open that page.
- `installer/crispview.ico` is built from `src/icons` (PNG-in-ICO, 16 to 128 px).

## About tab: contact and links (added 2026-12-23, v0.4.0)
- The popup's About tab has a "Contact and links" section with the GitHub repository, "Report a bug or a site" (new issue), and the developer's GitHub profile (jpmb0816). Each opens in a new tab with `chrome.tabs.create`. The links are in `LINKS` in `src/popup/popup.js`.

## Fast popup, lazy backends, error log (added 2026-12-23)
- The popup draws its tabs at once and shows a spinner while it scans the page. The frame scan gives up after 2.5 s; then it shows the top frame only and says the list may be partial. Restricted pages and pages that don't answer show the reason. Scans never overlap, and the live refresh pauses while the popup is hidden.
- Turning a video on loads only what it needs: `renderer.js` (1 KB), then `webgpu.js` (3.3 MB) or `webgl.js` (0.7 MB). Each is its own file loaded with `chrome.runtime.getURL` (a module from a dynamic extension URL can't import relative chunks). While it starts, the popup and the in-player button show the step (Loading renderer, Loading WebGPU shaders, Starting GPU, Compiling shaders).
- Integrated GPUs and APUs: if the high-performance adapter is null, it asks for the default one. A software adapter counts as no WebGPU. The first WebGPU frame runs inside error scopes, so validation or out-of-memory errors fall back to WebGL2 on a fresh canvas (in Auto) instead of showing a black overlay.
- The content script finds videos with a live `getElementsByTagName`. The full walk for shadow roots runs at most every 5 s.
- Logs tab: renderer failures, WebGPU→WebGL2 fallbacks, dropped-frame shutoffs, scan and popup errors. Each shows its time, source and site, and repeats are counted (×n). Copy and Clear buttons. Stored in `chrome.storage.local` (`a4kLog`, newest 60). The background worker is the only writer and validates each entry (`src/shared/log.js`). The About tab checks the GPU only when it opens, and shows the adapter's vendor and architecture.

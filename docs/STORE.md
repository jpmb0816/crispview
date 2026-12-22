# Chrome Web Store listing

## Package
- `npm run package` builds `dist/` and writes `release/crispview-<version>.zip`. Upload that zip.
- Before uploading:
  - Bump `version` in `src/manifest.json`.
  - Make sure no debug code or test flags are in `src/`.

## Listing text
**Name:** CrispView

**Summary (max 132 chars):** Sharper video on any website: real-time GPU upscaling, powered by Anime4K. Runs locally, with no uploads or tracking.

**Description:**
> Make videos look sharper on any site. CrispView runs the open-source Anime4K neural upscaler (by bloc97) on your own GPU, in real time, while the video plays. It works best on anime, cartoons and other line art.
>
> - One click: a ✦ button appears in the video player, or use the popup or Alt+Shift+U.
> - Modes A, B, C, A+A, B+B, C+A and Fast, for clean, blurry, noisy or low-end setups.
> - Uses WebGPU, and falls back to WebGL2 on older systems.
> - Split view (Alt+Shift+C) to compare the original with Anime4K.
> - Auto-upscale per site, auto-downgrade when your GPU can't keep up, and a battery saver.
> - Works with YouTube, Video.js, JW Player, Plyr, Vidstack, Shaka and plain HTML5 video. Players inside iframes and web components are supported too.
>
> Everything runs locally. Nothing is uploaded and nothing is tracked.
>
> Some sites serve video from another domain without CORS; the browser does not allow those videos to be processed.

**Category:** Photos (or Accessibility).

## Permission justifications
- **Host permission `<all_urls>`:** videos can be on any website. The content script finds `<video>` elements and draws the upscaled frames over them. Nothing is sent anywhere.
- **`scripting`:** the popup and keyboard shortcuts list the videos in every frame of the active tab.
- **`storage`:** saves the user's settings.
- **Remote code:** none. All code, including the shaders, is bundled.

## Privacy
- Policy text: `docs/PRIVACY.md`. Host it (for example as a GitHub Pages page) and paste its URL into the listing.
- Data usage form: no data collected.

## Assets to prepare
- Icon: 128×128 (`src/icons/128.png`).
- Screenshots: 1280×800 or 640×400. Suggested shots:
  - a player with ✦ on
  - the split view
  - the popup Videos tab
  - the popup Settings tab
- Promo tile (optional): 440×280.

## Credits / licences
- Anime4K (bloc97): MIT.
- anime4k-webgpu: MIT.
- Lucide icons: ISC.
- The bundles keep their licence notices (`legalComments: 'linked'`).

# Privacy policy: Anime4K Upscale

_Last updated: 2026-12-23_

Anime4K Upscale processes video frames **only on your own device**, using your GPU (WebGPU or WebGL2).

- **No data collection.** The extension does not collect, store, sell or send any personal data, browsing history or video content. It has no analytics and no remote servers.
- **Local settings only.** Your preferences are saved with `chrome.storage.sync`: the upscale mode, renderer, output size, the switches, and the list of sites where you turned on auto-upscale. If you are signed in to Chrome, Chrome may sync these settings between your browsers. The extension's developer never receives them.
- **Why it can access all sites.** Videos can appear on any website, so the extension needs access to every page to find `<video>` elements and draw the upscaled picture over them. It does not read or change page content beyond that.
- **Permissions:**
  - `storage` saves your settings.
  - `scripting` lets the popup and the keyboard shortcuts list the videos on the current tab.

Contact: open an issue on the project's repository.

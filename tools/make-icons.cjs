// Renders src/icons/{16,32,48,128}.png from an SVG (Lucide "sparkles" on gradient). Needs playwright-core + Chrome.
// Usage: NODE_PATH=<dir>/node_modules node tools/make-icons.cjs
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path');
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#a78bfa"/></linearGradient></defs>
<rect width="24" height="24" rx="5.5" fill="url(#g)"/>
<g transform="translate(3.6 3.6) scale(.7)" fill="none" stroke="#fff" stroke-width="${s <= 16 ? 2.6 : 2}" stroke-linecap="round" stroke-linejoin="round">
<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>
<path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></g></svg>`;
(async () => {
  const out = path.join(__dirname, '..', 'src', 'icons');
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage();
  for (const s of [16, 32, 48, 128]) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<style>body{margin:0}</style>${svg(s)}`);
    await p.locator('svg').screenshot({ path: path.join(out, `${s}.png`), omitBackground: true });
  }
  await b.close();
})();

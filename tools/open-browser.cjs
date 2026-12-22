// Opens real Chrome (.profile/) with dist/ loaded for manual testing. CDP on port 9333.
// Chrome is started as a normal, independent process (not launched by Playwright), so real OS
// fullscreen and other window behaviour match an everyday browser. Playwright only connects
// once, to load the extension through CDP (branded Chrome ignores --load-extension).
// Usage: NODE_PATH=<dir>/node_modules node tools/open-browser.cjs [url]
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..');
const PORT = 9333;

const chromePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && fs.existsSync(p));

(async () => {
  if (!chromePath) throw new Error('Chrome not found. Set CHROME_PATH.');
  const profile = process.env.A4K_PROFILE || path.join(root, '.profile');
  spawn(chromePath, [
    `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--enable-unsafe-extension-debugging',
    '--no-first-run', '--no-default-browser-check', process.argv[2] || 'about:blank',
  ], { detached: true, stdio: 'ignore' }).unref();

  let browser = null;
  for (let i = 0; i < 40 && !browser; i++) {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null);
    if (!browser) await new Promise((r) => setTimeout(r, 250));
  }
  if (!browser) throw new Error(`Could not connect to Chrome on port ${PORT}.`);
  const cdp = await browser.newBrowserCDPSession();
  const { id } = await cdp.send('Extensions.loadUnpacked', { path: path.join(root, 'dist') });
  console.log('extension id:', id);
  process.exit(0); // leaves Chrome running
})().catch((e) => { console.error(e.message); process.exit(1); });

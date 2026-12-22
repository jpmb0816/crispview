// Manual/automated test: serves test/index.html + a sample video, opens real Chrome (.profile/)
// with dist/ loaded, then opens the popup as a page targeting the test tab.
// Usage: NODE_PATH=<dir>/node_modules node tools/test-extension.cjs [url] [--keep]
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const VIDEO = process.env.A4K_VIDEO || path.join(root, 'sample', 'ep2.mp4');
const PORT = +process.env.A4K_PORT || 5173;
const shots = path.join(root, 'test', 'shots');
fs.mkdirSync(shots, { recursive: true });

function serve() {
  return http.createServer((req, res) => {
    if (req.url.startsWith('/video.mp4')) {
      const size = fs.statSync(VIDEO).size;
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      const start = m ? +m[1] : 0, end = m && m[2] ? +m[2] : size - 1;
      res.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(m && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
      return fs.createReadStream(VIDEO, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    fs.createReadStream(path.join(root, 'test', req.url.startsWith('/frame') ? 'frame.html' : 'index.html')).pipe(res);
  }).listen(PORT, '127.0.0.1');
}

(async () => {
  const server = serve();
  const ext = path.join(root, 'dist');
  const ctx = await chromium.launchPersistentContext(process.env.A4K_PROFILE || path.join(root, '.profile'), {
    channel: 'chrome', headless: false, viewport: { width: 1280, height: 900 },
    ignoreDefaultArgs: ['--enable-automation', '--disable-extensions', '--disable-component-extensions-with-background-pages'],
    args: ['--disable-blink-features=AutomationControlled', '--enable-unsafe-extension-debugging'],
  });
  // Branded Chrome 137+ ignores --load-extension; load via CDP instead (needs the pipe + flag above).
  const mgr = ctx.pages()[0] || await ctx.newPage();
  const cdp = ctx.browser() ? await ctx.browser().newBrowserCDPSession() : await ctx.newCDPSession(mgr);
  console.log('browser session:', !!ctx.browser());
  const id = await cdp.send('Extensions.loadUnpacked', { path: ext }).then((r) => r.id, (e) => { console.log('loadUnpacked failed:', e.message); return null; });
  console.log('extension id:', id);
  // --backend=auto|webgpu|webgl and --mode=<id> set the stored settings (the profile persists them).
  const arg = (k) => process.argv.find((x) => x.startsWith(`--${k}=`))?.split('=')[1];
  if (id) {
    const setup = await ctx.newPage();
    await setup.goto(`chrome-extension://${id}/popup/popup.html`);
    await setup.evaluate((s) => chrome.storage.sync.set(s), { backend: arg('backend') || 'auto', mode: arg('mode') || 'A' });
    await setup.close();
  }

  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(process.argv[2]?.startsWith('http') ? process.argv[2] : `http://127.0.0.1:${PORT}/`);
  await page.waitForTimeout(process.argv[2]?.startsWith('http') ? 15000 : 4000);
  // Check every frame (players are often in iframes).
  for (const f of page.frames()) await f.evaluate(() => document.querySelectorAll('video').forEach((v) => { v.muted = true; v.play().catch(() => {}); })).catch(() => {});
  await page.waitForTimeout(3000);
  let target = null;
  for (const f of page.frames()) if (!target && await f.locator('[data-a4k]').count().catch(() => 0)) target = f;
  if (target) console.log('button dom:', await target.locator('[data-a4k]').first().evaluate((b) => { const r = b.getBoundingClientRect(); const sib = [...b.parentElement.children].map((c) => c.tagName.toLowerCase() + '.' + String(c.className).split(' ')[0]).join(' | '); return `parent=${b.parentElement.className} rect=${r.x|0},${r.y|0},${r.width|0}x${r.height|0} siblings=${sib}`; }));
  console.log('player button frame:', target ? target.url().slice(0, 60) : 'none');
  await page.screenshot({ path: path.join(shots, 'page-off.png') });
  if (target) {
    await target.locator('video').first().hover().catch(() => {});
    await target.locator('[data-a4k]').first().click({ timeout: 5000 }).catch(async (e) => { console.log('real click failed:', e.message.split('\n')[0]); await target.locator('[data-a4k]').first().dispatchEvent('click'); });
    await page.waitForTimeout(6000);
    console.log('button state:', await target.locator('[data-a4k]').first().getAttribute('title'));
    console.log('canvases:', await target.locator('canvas.a4k-canvas').evaluateAll((c) => c.map((x) => `${x.width}x${x.height}`)));
    console.log('fps:', await target.evaluate(() => new Promise((r) => { const v = [...document.querySelectorAll('video')].find((x) => x.nextElementSibling?.classList.contains('a4k-canvas')); if (!v) return r('n/a'); let n = 0; const t0 = performance.now(); const f = () => (++n, performance.now() - t0 < 2000 ? v.requestVideoFrameCallback(f) : r((n / 2).toFixed(1))); v.requestVideoFrameCallback(f); setTimeout(() => r('paused?'), 4000); })));
    const box = await page.locator('iframe').first().boundingBox().catch(() => null);
    if (box) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height - 30); await page.waitForTimeout(600); }
    await page.screenshot({ path: path.join(shots, 'page-on.png') });
  }

  if (id) {
    const popup = await ctx.newPage();
    await popup.goto(`chrome-extension://${id}/popup/popup.html`);
    const realTab = await popup.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(url))?.id, page.url().slice(0, 40));
    await popup.goto(`chrome-extension://${id}/popup/popup.html?tab=${realTab}`);
    await popup.setViewportSize({ width: 360, height: 520 });
    await popup.waitForTimeout(1500);
    await popup.screenshot({ path: path.join(shots, 'popup-videos.png') });
    console.log('popup:', (await popup.locator('.video-meta').allInnerTexts()).join(' / ').replace(/\n/g, ' '));
    await popup.locator('.tab', { hasText: 'Settings' }).click();
    await popup.screenshot({ path: path.join(shots, 'popup-settings.png') });
  }
  if (!process.argv.includes('--keep')) { await ctx.close(); server.close(); }
})();

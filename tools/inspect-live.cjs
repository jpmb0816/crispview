// Attaches to the browser opened by open-browser.cjs (CDP :9333) and reports/tests videos in open tabs.
// Usage: NODE_PATH=<dir>/node_modules node tools/inspect-live.cjs [--toggle]
const { chromium } = require('playwright-core');
const path = require('path');
const shots = path.join(__dirname, '..', 'test', 'shots');

const probe = () => [...document.querySelectorAll('video')].map((v) => {
  const b = (() => { let n = v.parentElement; for (let i = 0; n && i < 8; i++, n = n.parentElement) { const x = n.querySelector('[data-a4k]'); if (x) return x; } return null; })();
  const c = v.nextElementSibling?.classList.contains('a4k-canvas') ? v.nextElementSibling : null;
  return {
    css: `${v.offsetWidth}x${v.offsetHeight}`, native: `${v.videoWidth}x${v.videoHeight}`, ready: v.readyState, paused: v.paused,
    src: (v.currentSrc || '').slice(0, 50), button: b ? `${b.dataset.state} in ${b.parentElement.className || b.parentElement.tagName}`.slice(0, 90) : null,
    title: b?.title, canvas: c ? `${c.width}x${c.height}` : null,
  };
});

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const pages = browser.contexts().flatMap((c) => c.pages()).filter((p) => /^https?:/.test(p.url()));
  for (const page of pages) {
    console.log(`\n=== ${page.url().slice(0, 100)}`);
    for (const f of page.frames()) {
      const vids = await f.evaluate(probe).catch(() => []);
      if (!vids.length) continue;
      console.log(`  frame ${f.url().slice(0, 80)}`);
      vids.forEach((v) => console.log('   ', JSON.stringify(v)));
      if (process.argv.includes('--toggle')) {
        const btn = f.locator('[data-a4k]').first();
        if (!(await btn.count())) continue;
        await btn.dispatchEvent('click');
        await page.waitForTimeout(6000);
        const after = await f.evaluate(probe);
        after.forEach((v) => console.log('    after:', JSON.stringify(v)));
        console.log('    fps:', await f.evaluate(() => new Promise((r) => {
          const v = [...document.querySelectorAll('video')].find((x) => x.nextElementSibling?.classList.contains('a4k-canvas'));
          if (!v) return r('n/a'); let n = 0; const t0 = performance.now();
          const f = () => (++n, performance.now() - t0 < 2000 ? v.requestVideoFrameCallback(f) : r((n / 2).toFixed(1)));
          v.requestVideoFrameCallback(f); setTimeout(() => r(`${n} frames (paused?)`), 4000);
        })));
        await page.screenshot({ path: path.join(shots, `live-${new URL(page.url()).hostname}.png`) });
      }
    }
  }
  process.exit(0); // detach without closing the user's browser
})();

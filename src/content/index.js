// Content script (all frames): finds videos, manages controllers, answers popup messages.
import { VideoController } from './controller.js';
import cssText from './content.css';
import { initFullscreenRelay } from './fullscreen.js';
import { MSG, MIN_VIDEO_SIZE, MODES, SHORTCUTS } from '../shared/constants.js';
import { getSettings, onSettingsChange } from '../shared/settings.js';
import { logError } from '../shared/log.js';

const controllers = new Map(); // video -> VideoController
let settings = null;

const notify = (() => {
  let t = 0;
  return () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const active = [...controllers.values()].filter((c) => c.state === 'on').length;
      chrome.runtime.sendMessage({ type: MSG.CHANGED, active }).catch(() => {});
    }, 100);
  };
})();

// Top-level site, also from inside embedded player iframes.
const topHost = (() => {
  const o = location.ancestorOrigins;
  try { return o?.length ? new URL(o[o.length - 1]).hostname : location.hostname; } catch { return location.hostname; }
})();
const autoOn = () => settings.autoSites.includes(topHost);

// Web-component players keep <video> in open shadow roots: content.css doesn't reach them,
// and the document MutationObserver doesn't see their changes. Finding shadow roots means walking
// every element, so that deep walk runs at most every 5 s; normal scans only check known roots.
const shadowRoots = new Set();
let sheet = null, lastDeep = -Infinity;
function findShadowRoots(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const sr = n.shadowRoot;
    if (!sr || shadowRoots.has(sr)) continue;
    shadowRoots.add(sr);
    observer.observe(sr, { childList: true, subtree: true });
    findShadowRoots(sr);
  }
}
function* allVideos() {
  yield* document.getElementsByTagName('video');
  if (performance.now() - lastDeep > 5000) { lastDeep = performance.now(); findShadowRoots(document); }
  for (const sr of shadowRoots) {
    if (!sr.host.isConnected) { shadowRoots.delete(sr); continue; }
    yield* sr.querySelectorAll('video');
  }
}
function styleRoot(v) {
  const root = v.getRootNode();
  if (!(root instanceof ShadowRoot)) return;
  if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(cssText); }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

const isCandidate = (v) => v.isConnected && v.offsetWidth >= MIN_VIDEO_SIZE && v.offsetHeight >= MIN_VIDEO_SIZE * 0.5;

function scan() {
  if (!settings) return;
  try { scanNow(); } catch (e) { logError('content', `Scan failed: ${e?.message || e}`); }
}
function scanNow() {
  let changed = false;
  for (const v of allVideos()) {
    if (!controllers.has(v) && isCandidate(v)) {
      styleRoot(v);
      const c = new VideoController(v, { onChange: notify, settings: () => settings });
      c.onToggleRequest = () => c.toggle();
      c.blocked = blocked;
      controllers.set(v, c);
      v.addEventListener('loadedmetadata', notify);
      const auto = () => { if (autoOn() && !c.userOff && !c.blocked && c.state === 'off' && !v.paused) c.enable(); };
      v.addEventListener('playing', auto);
      auto();
      changed = true;
    }
  }
  for (const [v, c] of controllers) {
    if (!v.isConnected) { c.destroy(); controllers.delete(v); changed = true; continue; }
    c.ensureButton(settings.playerButton);
  }
  if (changed) notify();
}

const scheduleScan = (() => {
  let t = 0;
  return () => { if (!t) t = setTimeout(() => { t = 0; scan(); }, 400); };
})();
const observer = new MutationObserver(scheduleScan);

// Battery saver: block upscaling while unplugged (getBattery exists in secure contexts only).
let blocked = '', battery = null;
async function syncBattery() {
  battery ??= await navigator.getBattery?.().catch(() => null);
  if (battery && !battery.onchargingchange) battery.onchargingchange = syncBattery;
  blocked = settings.batterySaver && battery && !battery.charging ? 'Paused: on battery (Battery saver).' : '';
  for (const c of controllers.values()) {
    const was = c.blocked;
    c.blocked = blocked;
    if (blocked && (c.state === 'on' || c.state === 'starting')) { c.wasOn = true; c.disable(blocked); }
    else if (!blocked && was && c.wasOn) { c.wasOn = false; c.blocked = ''; c.enable(); }
    else if (!blocked && was && c.state === 'error') c.disable();
  }
}

const byId = (id) => [...controllers.values()].find((c) => c.id === id);

// Popup reads the list via chrome.scripting.executeScript (same isolated world).
globalThis.__a4kList = () => [...controllers.values()].map((c, i) => ({ ...c.info(), index: i + 1 }));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || typeof msg?.type !== 'string') return;
  const c = typeof msg.id === 'string' ? byId(msg.id) : null;
  if (msg.type === MSG.TOGGLE && c) {
    if (msg.on) c.enable(); else { c.userOff = true; c.disable(); }
    reply({ ok: true });
  } else if (msg.type === MSG.SET_MODE && c && (msg.mode === '' || MODES.some((m) => m.id === msg.mode))) {
    c.setModeOverride(msg.mode);
    reply({ ok: true });
  } else if (msg.type === MSG.COMPARE && c) {
    c.setCompare(!c.compare);
    reply({ ok: true });
  } else if (msg.type === MSG.LOCATE && c) {
    c.locate();
    reply({ ok: true });
  }
});

(async () => {
  settings = await getSettings();
  onSettingsChange((next) => {
    const modeChanged = next.mode !== settings.mode || next.backend !== settings.backend;
    const scaleChanged = next.outputScale !== settings.outputScale;
    const batteryChanged = next.batterySaver !== settings.batterySaver;
    settings = next;
    if (batteryChanged) syncBattery();
    for (const c of controllers.values()) {
      c.ensureButton(settings.playerButton);
      if (modeChanged || scaleChanged) c.restart();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', scheduleScan);
  document.addEventListener('loadedmetadata', scheduleScan, true);
  document.addEventListener('fullscreenchange', () => controllers.forEach((c) => c.onFullscreenChange()));
  initFullscreenRelay();
  // Shortcut fallback: Alt+Shift+<key> reaches the page only when chrome.commands didn't take it.
  addEventListener('keydown', (e) => {
    if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const command = Object.keys(SHORTCUTS).find((k) => e.code === `Key${SHORTCUTS[k]}`);
    if (!command) return;
    e.preventDefault();
    e.stopPropagation();
    chrome.runtime.sendMessage({ type: MSG.COMMAND, command }).catch(() => {});
  }, true);
  await syncBattery();
  scan();
})();

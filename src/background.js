// Service worker: keyboard shortcuts (chrome.commands). Works in any fullscreen mode, since Chrome
// handles the keys itself instead of the page.
import { MSG, MODES, SHORTCUTS } from './shared/constants.js';
import { getSettings, setSettings } from './shared/settings.js';
import { LOG_KEY, LOG_MAX, cleanEntry, readLog } from './shared/log.js';

// Error log writer: serialized so concurrent frames can't overwrite each other's entries.
let logQueue = Promise.resolve();
function appendLog(raw) {
  const entry = cleanEntry(raw);
  if (!entry) return;
  logQueue = logQueue.then(async () => {
    const list = await readLog();
    // Collapse repeats of the same message (e.g. a failing auto-upscale on every video).
    if (list[0]?.message === entry.message && list[0].host === entry.host) list[0] = { ...list[0], t: entry.t, n: (list[0].n || 1) + 1 };
    else list.unshift(entry);
    await chrome.storage.local.set({ [LOG_KEY]: list.slice(0, LOG_MAX) });
  }).catch(() => {});
}
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id === chrome.runtime.id && msg?.type === MSG.LOG) appendLog(msg.entry);
});
self.addEventListener('unhandledrejection', (e) => appendLog({ source: 'background', message: String(e.reason?.message || e.reason) }));

// Every video in every frame of the tab, as listed by the content scripts.
async function listVideos(tabId) {
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => globalThis.__a4kList?.() || [] });
  return results.flatMap((r) => (Array.isArray(r.result) ? r.result.map((v) => ({ ...v, frameId: r.frameId })) : []));
}

// The video the user most likely means: an active one, else a playing one, else the largest.
const pick = (videos) => [...videos].sort((a, b) =>
  (b.state === 'on') - (a.state === 'on') || b.playing - a.playing || b.area - a.area)[0];

async function runCommand(command, tab) {
  if (!tab?.id) return;
  if (command === 'toggle-video') {
    const v = pick(await listVideos(tab.id).catch(() => []));
    if (v) chrome.tabs.sendMessage(tab.id, { type: MSG.TOGGLE, id: v.id, on: v.state !== 'on' && v.state !== 'starting' }, { frameId: v.frameId }).catch(() => {});
  } else if (command === 'compare') {
    const v = pick(await listVideos(tab.id).catch(() => []));
    if (v) chrome.tabs.sendMessage(tab.id, { type: MSG.COMPARE, id: v.id }, { frameId: v.frameId }).catch(() => {});
  } else if (command === 'cycle-mode') {
    const { mode } = await getSettings();
    const i = MODES.findIndex((m) => m.id === mode);
    await setSettings({ mode: MODES[(i + 1) % MODES.length].id });
  }
}
chrome.commands.onCommand.addListener(runCommand);
// In-page fallback (content scripts), for keys chrome.commands didn't assign.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id === chrome.runtime.id && msg?.type === MSG.COMMAND && Object.hasOwn(SHORTCUTS, msg.command)) runCommand(msg.command, sender.tab);
});

// Toolbar badge: number of videos being upscaled in the tab (summed over frames).
const active = new Map(); // tabId -> Map(frameId -> count)
function setBadge(tabId) {
  const n = [...(active.get(tabId)?.values() || [])].reduce((a, b) => a + b, 0);
  chrome.action.setBadgeText({ tabId, text: n ? String(n) : '' }).catch(() => {});
}
chrome.action.setBadgeBackgroundColor({ color: '#7c3aed' });
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== MSG.CHANGED || !sender.tab?.id || !Number.isInteger(msg.active)) return;
  const tabId = sender.tab.id;
  if (!active.has(tabId)) active.set(tabId, new Map());
  active.get(tabId).set(sender.frameId ?? 0, Math.max(0, Math.min(99, msg.active)));
  setBadge(tabId);
});
chrome.tabs.onRemoved.addListener((tabId) => active.delete(tabId));
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === 'loading') { active.delete(tabId); setBadge(tabId); } });

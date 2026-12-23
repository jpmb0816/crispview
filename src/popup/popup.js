import { el, icon, Switch, IconButton, Badge, Collapsible, Segmented, Select, Row, EmptyState, Tabs } from './ui.js';
import { MSG, MODES, BACKENDS, SHORTCUTS } from '../shared/constants.js';
import { getSettings, setSettings } from '../shared/settings.js';

const state = { tabId: null, host: '', frames: [], error: '', settings: null, collapsed: new Set() };
let tabs;

// ---------- data ----------
async function loadVideos() {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: state.tabId, allFrames: true },
      func: () => ({ host: location.host || location.protocol, top: window === window.top, ready: typeof globalThis.__a4kList === 'function', videos: globalThis.__a4kList?.() || [] }),
    });
    state.frames = results.filter((r) => r.result).map((r) => ({ frameId: r.frameId, ...r.result }));
    state.error = '';
  } catch {
    state.frames = [];
    state.error = 'Videos cannot be detected on this page (browser or store pages are restricted).';
  }
}

const send = (frameId, msg) => chrome.tabs.sendMessage(state.tabId, msg, { frameId }).catch(() => refresh(true));

// ---------- views ----------
const STATE_BADGE = { on: ['Upscaling', 'accent'], starting: ['Starting…', 'neutral'], error: ['Error', 'danger'], off: null };

function VideoItem(frameId, v) {
  const res = v.width ? `${v.width}×${v.height}` : 'Loading…';
  const badge = STATE_BADGE[v.state];
  return el('div', { class: `video-item state-${v.state}` }, [
    el('div', { class: 'video-thumb' }, icon(v.playing ? 'video' : 'videoOff', { size: 18 })),
    el('div', { class: 'video-text' }, [
      el('div', { class: 'video-title', text: v.label, attrs: { title: v.label } }),
      el('div', { class: 'video-meta' }, [el('span', { text: `#${v.index}` }), el('span', { text: res }), Badge(v.player || 'Detecting…', v.player === 'Floating button' ? 'warn' : 'neutral'), badge && Badge(...badge), v.backend && Badge(`${v.backend} · ${v.mode} · ${v.fps} fps`)]),
      el('div', { class: 'video-controls' }, [
        Select({ label: 'Mode for this video', value: v.modeOverride || '', onChange: (mode) => send(frameId, { type: MSG.SET_MODE, id: v.id, mode }),
          options: [{ id: '', label: `Mode: default (${MODES.find((m) => m.id === state.settings.mode).label})` }, ...MODES.map((m) => ({ id: m.id, label: `Mode: ${m.label}` }))] }),
        v.state === 'on' && IconButton({ name: 'columns', label: v.compare ? 'Hide the original / Anime4K split' : 'Compare original / Anime4K (split view)', cls: v.compare ? 'active' : '', onClick: () => send(frameId, { type: MSG.COMPARE, id: v.id }) }),
      ]),
      v.notice && el('div', { class: 'video-notice muted small', text: v.notice }),
      v.error && el('div', { class: 'video-error' }, [icon('alert', { size: 13 }), el('span', { text: v.error })]),
    ]),
    IconButton({ name: 'locate', label: 'Show this video on the page', onClick: () => send(frameId, { type: MSG.LOCATE, id: v.id }) }),
    Switch({ checked: v.state === 'on' || v.state === 'starting', label: 'Upscale this video', onChange: (on) => send(frameId, { type: MSG.TOGGLE, id: v.id, on }) }),
  ]);
}

function VideosView() {
  if (state.error) return EmptyState({ iconName: 'alert', title: 'Not available here', text: state.error });
  const frames = state.frames.filter((f) => f.videos.length);
  const total = frames.reduce((n, f) => n + f.videos.length, 0);
  const toolbar = el('div', { class: 'toolbar' }, [
    el('span', { class: 'muted', text: `${total} video${total === 1 ? '' : 's'} detected` }),
    IconButton({ name: 'refresh', label: 'Rescan', onClick: () => refresh(true) }),
  ]);
  const auto = state.host && Row({
    title: 'Auto-upscale on this site', desc: state.host,
    control: Switch({ checked: state.settings.autoSites.includes(state.host), label: 'Auto-upscale on this site', onChange: (on) => {
      const set = new Set(state.settings.autoSites);
      on ? set.add(state.host) : set.delete(state.host);
      save({ autoSites: [...set] });
    } }),
  });
  if (!total) {
    const notReady = state.frames.some((f) => !f.ready);
    return el('div', {}, [toolbar, auto, EmptyState({ iconName: 'videoOff', title: 'No videos found', text: notReady ? 'Reload the page if it was open before the extension was installed.' : 'Start playing a video, then rescan.' })]);
  }
  const single = frames.length === 1;
  return el('div', {}, [toolbar, auto, el('div', { class: 'groups' }, frames.map((f) => {
    const items = f.videos.map((v) => VideoItem(f.frameId, v));
    if (single && f.videos.length <= 3) return el('div', { class: 'list' }, items);
    const key = `${f.frameId}`;
    return Collapsible({
      title: f.top ? `This page · ${f.host}` : `Embedded · ${f.host}`, iconName: 'globe',
      meta: Badge(String(f.videos.length)), open: !state.collapsed.has(key),
      onToggle: (open) => (open ? state.collapsed.delete(key) : state.collapsed.add(key)),
      children: el('div', { class: 'list' }, items),
    });
  }))]);
}

function SettingsView() {
  const s = state.settings;
  const mode = MODES.find((m) => m.id === s.mode);
  return el('div', { class: 'settings' }, [
    el('div', { class: 'section-title', text: 'Upscale mode' }),
    Segmented({ name: 'Upscale mode', options: MODES, value: s.mode, onChange: (mode) => save({ mode }) }),
    el('p', { class: 'muted small', text: mode.desc }),
    el('div', { class: 'section-title', text: 'Renderer' }),
    Segmented({ name: 'Renderer', options: BACKENDS, value: s.backend, onChange: (backend) => save({ backend }) }),
    el('p', { class: 'muted small', text: BACKENDS.find((b) => b.id === s.backend).desc }),
    el('div', { class: 'section-title', text: 'Output size' }),
    Segmented({ name: 'Output size', options: [{ id: 'display', label: 'Fit display' }, { id: '2x', label: 'Always 2×' }], value: s.outputScale, onChange: (outputScale) => save({ outputScale }) }),
    el('p', { class: 'muted small', text: s.outputScale === 'display' ? 'Renders only as large as the video is shown (1×–2×). Saves GPU work for small players.' : 'Always renders at twice the video resolution.' }),
    Row({ title: 'Battery saver', desc: "Don't upscale while the laptop is unplugged.", control: Switch({ checked: s.batterySaver, label: 'Battery saver', onChange: (batterySaver) => save({ batterySaver }) }) }),
    Row({ title: 'Auto-downgrade', desc: 'If frames drop, step down (A+A → A → Fast), then turn off.', control: Switch({ checked: s.autoDowngrade, label: 'Auto-downgrade', onChange: (autoDowngrade) => save({ autoDowngrade }) }) }),
    el('div', { class: 'section-title', text: 'Shortcuts' }),
    Row({ title: state.keys, desc: 'Toggle the main video · next mode · compare split. Also work in fullscreen.', control: IconButton({ name: 'settings', label: 'Change shortcuts', onClick: () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }) }) }),
    el('div', { class: 'section-title', text: 'Player' }),
    Row({ title: 'Button in video players', desc: 'Adds an upscale button to supported players.', control: Switch({ checked: s.playerButton, label: 'Button in video players', onChange: (playerButton) => save({ playerButton }) }) }),
  ]);
}

const REPO = 'https://github.com/jpmb0816/crispview';
const LINKS = [
  ['GitHub repository', 'Source code, releases and the guide.', REPO],
  ['Report a bug or a site', "Open an issue, also for sites that don't work.", `${REPO}/issues/new`],
  ['Developer', 'jpmb0816 on GitHub.', 'https://github.com/jpmb0816'],
];

function AboutView() {
  const gpu = !!navigator.gpu;
  const gl2 = !!document.createElement('canvas').getContext('webgl2');
  return el('div', { class: 'about' }, [
    Row({ title: 'WebGPU', desc: gpu ? 'Available' : 'Not available. Turn on hardware acceleration in your browser settings.', control: Badge(gpu ? 'OK' : 'Missing', gpu ? 'ok' : 'danger') }),
    Row({ title: 'WebGL2 (fallback)', desc: gl2 ? 'Available' : 'Not available.', control: Badge(gl2 ? 'OK' : 'Missing', gl2 ? 'ok' : 'danger') }),
    Row({ title: 'Version', control: el('span', { class: 'muted', text: chrome.runtime.getManifest().version }) }),
    el('h3', { class: 'about-heading', text: 'Contact and links' }),
    ...LINKS.map(([title, desc, url]) => Row({ title, desc, control: IconButton({ name: 'external', label: `Open ${title}`, onClick: () => chrome.tabs.create({ url }) }) })),
    el('p', { class: 'muted small', text: 'Click ✦ in the video player, or use the switches on the Videos tab. Cross-origin videos served without CORS cannot be upscaled by the browser.' }),
    el('p', { class: 'muted small', text: 'Powered by Anime4K by bloc97 (MIT) · anime4k-webgpu by Anime4KWebBoost (MIT) · Icons by Lucide (ISC).' }),
  ]);
}

// ---------- actions ----------
async function save(patch) {
  await setSettings(patch);
  state.settings = await getSettings();
  tabs.rerender();
}

let last = '';
async function refresh(force = false) {
  await loadVideos();
  const snap = JSON.stringify([state.frames, state.error]);
  // Don't re-render under an open <select> (it would close it).
  if ((force || snap !== last) && tabs.current === 'videos' && document.activeElement?.tagName !== 'SELECT') tabs.rerender();
  last = snap;
}

// ---------- boot ----------
(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // ?tab=<id> lets tests open the popup as a normal page targeting another tab.
  const forced = Number.parseInt(new URLSearchParams(location.search).get('tab'), 10);
  state.tabId = Number.isInteger(forced) ? forced : tab?.id;
  try { const u = new URL((await chrome.tabs.get(state.tabId)).url); if (/^https?:$/.test(u.protocol)) state.host = u.hostname; } catch {}
  state.settings = await getSettings();
  const cmds = Object.fromEntries((await chrome.commands.getAll()).map((c) => [c.name, c.shortcut]));
  state.keys = Object.entries(SHORTCUTS).map(([k, key]) => cmds[k] || `Alt+Shift+${key}`).join(' · ');
  await loadVideos();
  last = JSON.stringify([state.frames, state.error]);
  tabs = Tabs({ tabs: [
    { id: 'videos', label: 'Videos', icon: 'video', render: VideosView },
    { id: 'settings', label: 'Settings', icon: 'settings', render: SettingsView },
    { id: 'about', label: 'About', icon: 'info', render: AboutView },
  ] });
  document.getElementById('app').replaceChildren(
    el('header', { class: 'header' }, [el('div', { class: 'logo' }, icon('sparkles', { size: 18 })), el('h1', { text: 'CrispView' })]),
    tabs.root,
  );
  let t = 0;
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id !== chrome.runtime.id || msg?.type !== MSG.CHANGED || sender.tab?.id !== state.tabId) return;
    clearTimeout(t); t = setTimeout(() => refresh(), 150);
  });
  // Live fps readout while something is upscaling.
  setInterval(() => { if (state.frames.some((f) => f.videos.some((v) => v.state === 'on'))) refresh(); }, 1500);
})();

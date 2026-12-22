import { DEFAULT_SETTINGS, MODES, BACKENDS, MAX_AUTO_SITES } from './constants.js';

const HOST = /^[a-z0-9.-]{1,253}$/;

// Validate stored values so a corrupted/foreign value can never reach the renderer.
const sanitize = (raw = {}) => ({
  mode: MODES.some((m) => m.id === raw.mode) ? raw.mode : DEFAULT_SETTINGS.mode,
  playerButton: typeof raw.playerButton === 'boolean' ? raw.playerButton : DEFAULT_SETTINGS.playerButton,
  backend: BACKENDS.some((b) => b.id === raw.backend) ? raw.backend : DEFAULT_SETTINGS.backend,
  autoDowngrade: typeof raw.autoDowngrade === 'boolean' ? raw.autoDowngrade : DEFAULT_SETTINGS.autoDowngrade,
  outputScale: raw.outputScale === '2x' ? '2x' : 'display',
  batterySaver: typeof raw.batterySaver === 'boolean' ? raw.batterySaver : DEFAULT_SETTINGS.batterySaver,
  autoSites: Array.isArray(raw.autoSites) ? [...new Set(raw.autoSites.filter((h) => typeof h === 'string' && HOST.test(h)))].slice(0, MAX_AUTO_SITES) : [],
});

export async function getSettings() {
  return sanitize(await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS)));
}

export async function setSettings(patch) {
  const next = sanitize({ ...(await getSettings()), ...patch });
  return chrome.storage.sync.set(next);
}

export function onSettingsChange(cb) {
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'sync' && Object.keys(changes).some((k) => k in DEFAULT_SETTINGS)) cb(await getSettings());
  });
}

// Error log, kept in chrome.storage.local (newest first, capped). Content scripts and the popup send
// entries to the background worker, which is the only writer (no lost updates between frames).
import { MSG } from './constants.js';

export const LOG_KEY = 'a4kLog';
export const LOG_MAX = 60;
const SOURCES = new Set(['renderer', 'perf', 'content', 'popup', 'background']);

/** Validates an entry; returns a clean copy or null. */
export function cleanEntry(e) {
  if (!e || typeof e.message !== 'string' || !SOURCES.has(e.source)) return null;
  return {
    t: Number.isFinite(e.t) ? e.t : Date.now(),
    source: e.source,
    host: typeof e.host === 'string' ? e.host.slice(0, 120) : '',
    message: e.message.slice(0, 400),
    n: Number.isInteger(e.n) && e.n > 1 ? Math.min(e.n, 9999) : 1,
  };
}

export function logError(source, message, host = location.hostname) {
  const entry = { t: Date.now(), source, host, message: String(message) };
  console.warn(`[CrispView] ${source}: ${entry.message}`);
  chrome.runtime.sendMessage({ type: MSG.LOG, entry }).catch(() => {});
}

export async function readLog() {
  const { [LOG_KEY]: list } = await chrome.storage.local.get(LOG_KEY);
  return Array.isArray(list) ? list.map(cleanEntry).filter(Boolean) : [];
}

export const clearLog = () => chrome.storage.local.remove(LOG_KEY);

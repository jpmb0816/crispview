// Single source of truth for message types, modes and default settings.
export const MSG = Object.freeze({
  TOGGLE: 'a4k:toggle', // popup -> content {id, on}
  LOCATE: 'a4k:locate', // popup -> content {id}
  CHANGED: 'a4k:changed', // content -> popup/background {active} (state changed)
  SET_MODE: 'a4k:mode', // popup -> content {id, mode} per-video override ('' = global)
  COMMAND: 'a4k:command', // content -> background {command} in-page shortcut fallback
  COMPARE: 'a4k:compare', // popup/background -> content {id} toggle split view
  LOG: 'a4k:log', // content/popup -> background {entry} append to the error log
});

// Anime4K presets from anime4k-webgpu. Add a mode here + in content/renderer.js PRESETS.
export const MODES = Object.freeze([
  { id: 'A', label: 'A', desc: 'Restore + upscale. Best for most 1080p anime.' },
  { id: 'B', label: 'B', desc: 'Soft restore + upscale. For blurry or 720p sources.' },
  { id: 'C', label: 'C', desc: 'Denoise + upscale. For noisy or low-bitrate video.' },
  { id: 'AA', label: 'A+A', desc: 'Two-pass A. Sharpest, heaviest on the GPU.' },
  { id: 'BB', label: 'B+B', desc: 'Two-pass B.' },
  { id: 'CA', label: 'C+A', desc: 'Denoise, then restore.' },
  { id: 'F', label: 'Fast', desc: 'Light restore + upscale (M models). For laptops and integrated GPUs.' },
]);

export const BACKENDS = Object.freeze([
  { id: 'auto', label: 'Auto', desc: 'WebGPU when available, otherwise WebGL2.' },
  { id: 'webgpu', label: 'WebGPU', desc: 'Fastest. Needs hardware acceleration.' },
  { id: 'webgl', label: 'WebGL2', desc: 'Runs the upstream Anime4K GLSL shaders. Slower, works almost everywhere.' },
]);

// Two-pass modes fall back to their single-pass base, then to Fast, when frames drop (auto-downgrade).
export const DOWNGRADE = Object.freeze({ AA: 'A', BB: 'B', CA: 'C', A: 'F', B: 'F', C: 'F' });

export const DEFAULT_SETTINGS = Object.freeze({
  mode: 'A',
  playerButton: true, // inject toggle button into recognised video players
  backend: 'auto',
  autoDowngrade: true, // step down / turn off when the video drops frames
  autoSites: [], // top-level hostnames where upscaling starts automatically
  outputScale: 'display', // 'display': render up to the shown size (max 2x); '2x': always 2x
  batterySaver: false, // don't upscale while on battery
});

export const MAX_AUTO_SITES = 200;

// Default shortcuts. chrome.commands only assigns them on a fresh install and skips keys Chrome
// already uses, so content scripts also listen for them (in-page fallback).
export const SHORTCUTS = Object.freeze({ 'toggle-video': 'U', 'cycle-mode': 'M', compare: 'C' }); // Alt+Shift+<key>

export const MIN_VIDEO_SIZE = 120; // css px; smaller videos (thumbnails, ads) are ignored

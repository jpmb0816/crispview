// Known video player adapters. To support a new player, add one entry:
//   root:   selector of the player container (matched with video.closest)
//   anchor: control to insert our button BEFORE (usually the fullscreen button)
//   bar:    fallback control bar to append to when anchor is missing
//   cls:    the player's own button classes so ours inherits its look
export const PLAYERS = [
  { name: 'YouTube', root: '.html5-video-player', anchor: '.ytp-right-controls > :first-child', bar: '.ytp-right-controls', cls: 'ytp-button' },
  { name: 'Video.js', root: '.video-js', anchor: '.vjs-fullscreen-control', bar: '.vjs-control-bar', cls: 'vjs-control vjs-button' },
  { name: 'JW Player', root: '.jwplayer', anchor: '.jw-icon-fullscreen:not(.jw-fullscreen-ima)', bar: '.jw-button-container', cls: 'jw-icon jw-icon-inline jw-button-color jw-reset' },
  { name: 'Plyr', root: '.plyr', anchor: '[data-plyr="fullscreen"]', bar: '.plyr__controls', cls: 'plyr__controls__item plyr__control' },
  { name: 'Vidstack', root: 'media-player, [data-media-player]', anchor: '.vds-fullscreen-button, media-fullscreen-button', bar: '.vds-controls-group:last-child', cls: 'vds-button' },
  { name: 'Shaka', root: '.shaka-video-container, [data-shaka-player-container]', anchor: '.shaka-fullscreen-button', bar: '.shaka-controls-button-panel', cls: 'shaka-tooltip' },
  { name: 'ArtPlayer', root: '.art-video-player', anchor: '.art-control-fullscreen', bar: '.art-controls-right', cls: 'art-control' },
  { name: 'DPlayer', root: '.dplayer', anchor: '.dplayer-full', bar: '.dplayer-icons-right', cls: 'dplayer-icon' },
  { name: 'MediaElement', root: '.mejs__container', anchor: '.mejs__fullscreen-button', bar: '.mejs__controls', cls: 'mejs__button' },
  { name: 'Flowplayer', root: '.flowplayer', anchor: '.fp-fullscreen', bar: '.fp-controls', cls: '' },
  { name: 'Clappr', root: '[data-player]', anchor: '[data-fullscreen]', bar: '.media-control-right-panel', cls: 'media-control-button media-control-icon' },
];

const FULLSCREEN_RE = /full\s*-?screen|vollbild|plein\s*écran|pantalla completa/i;

// Generic fallback: a button near the video that looks like "fullscreen".
function findGeneric(video) {
  let node = video.parentElement;
  for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
    if (node.querySelectorAll('video').length > 1) return null; // climbed past this video's own player
    for (const b of node.querySelectorAll('button:not([data-a4k]), [role="button"]:not([data-a4k])')) {
      const hint = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.className?.baseVal ?? b.className}`;
      if (FULLSCREEN_RE.test(hint) && b.offsetParent) return { name: 'Custom player', anchor: b, bar: b.parentElement, cls: '' };
    }
  }
  return null;
}

/** Returns {name, anchor?, bar, cls} for where to inject a button, or null. */
export function findPlayer(video) {
  for (const p of PLAYERS) {
    const root = video.closest(p.root);
    if (!root) continue;
    const anchor = root.querySelector(p.anchor);
    const bar = anchor?.parentElement || root.querySelector(p.bar);
    if (bar) return { name: p.name, anchor, bar, cls: p.cls };
  }
  return findGeneric(video);
}

// Real fullscreen from inside iframes that lack allow="fullscreen": the frame asks its parent
// (relayed up to the top page) to fullscreen the <iframe> element itself. The click's user
// activation propagates to ancestor frames, so the top page may request it. Inside each frame on
// the way, the element is stretched over its viewport with .a4k-pfs.
const KEY = '__a4kFs';
let inner = null; // the iframe in this document that leads to the fullscreen player
let onExit = null; // leaf: called when the ancestor chain leaves fullscreen

const post = (win, cmd) => win.postMessage({ [KEY]: cmd }, '*');

export const canFullscreenHere = () => document.fullscreenEnabled;

// Leaf frame: stretch `host` over this frame and ask ancestors to go fullscreen.
export function enterViaParent(host, exitCb) {
  host.classList.add('a4k-pfs');
  document.documentElement.classList.add('a4k-pfs-root');
  onExit = () => { host.classList.remove('a4k-pfs'); document.documentElement.classList.remove('a4k-pfs-root'); exitCb(); };
  post(parent, 'enter');
}

export function exitViaParent() {
  post(parent, 'exit');
  const cb = onExit; onExit = null; cb?.();
}

function leave() {
  inner?.classList.remove('a4k-pfs');
  document.documentElement.classList.remove('a4k-pfs-root');
  if (inner?.contentWindow) post(inner.contentWindow, 'off');
  inner = null;
}

export function initFullscreenRelay() {
  addEventListener('message', (e) => {
    const cmd = e.data?.[KEY];
    if (cmd === 'off') { // ancestor left fullscreen: pass it down
      if (e.source !== parent) return;
      leave();
      const cb = onExit; onExit = null; cb?.();
      return;
    }
    if (cmd !== 'enter' && cmd !== 'exit') return;
    const frame = [...document.querySelectorAll('iframe')].find((f) => f.contentWindow === e.source);
    if (!frame) return;
    if (cmd === 'exit') {
      if (window === top) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); leave(); }
      else post(parent, 'exit');
      return;
    }
    // Only right after a real user gesture (activation propagates up from the clicked frame), so an
    // embedded frame such as an ad can't stretch itself over the page on its own.
    if (!navigator.userActivation?.isActive) return;
    inner = frame;
    frame.classList.add('a4k-pfs');
    document.documentElement.classList.add('a4k-pfs-root');
    if (document.fullscreenEnabled) frame.requestFullscreen().catch(() => window !== top && post(parent, 'enter'));
    else if (window !== top) post(parent, 'enter');
  });
  // Esc / browser exit: the top page leaves fullscreen, tell the chain below.
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && inner) leave(); });
}

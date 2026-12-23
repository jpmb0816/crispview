// One VideoController per <video>: owns the overlay canvas, renderer and injected player button.
import { findPlayer } from './players.js';
import { el } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { DOWNGRADE } from '../shared/constants.js';
import { logError } from '../shared/log.js';
import { canFullscreenHere, enterViaParent, exitViaParent } from './fullscreen.js';

// Renderer is loaded only when the user turns upscaling on; it then loads just the backend it uses.
let rendererModule = null;
const loadRenderer = () => (rendererModule ??= import(chrome.runtime.getURL('renderer.js')).catch((e) => { rendererModule = null; throw e; }));

export const STATE = Object.freeze({ OFF: 'off', STARTING: 'starting', ON: 'on', ERROR: 'error' });

const friendlyError = (e) =>
  e?.name === 'SecurityError' ? 'Blocked: cross-origin video without CORS.' : String(e?.message || e).slice(0, 160);

export class VideoController {
  constructor(video, { onChange, settings }) {
    this.cfg = settings; // () => current settings
    this.mode = '';
    this.modeOverride = ''; // per-video mode set in the popup ('' = global setting)
    this.compare = false; // A/B split view
    this.notice = '';
    this.video = video;
    this.id = crypto.randomUUID();
    this.state = STATE.OFF;
    this.error = '';
    this.player = null;
    this.onChange = onChange;
    this.canvas = null;
    this.renderer = null;
    this.button = null;
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(video);
    this.hideTimer = 0;
  }

  info() {
    const v = this.video;
    return {
      id: this.id,
      state: this.state,
      error: this.error,
      player: this.player?.name || '',
      width: v.videoWidth, height: v.videoHeight,
      label: (v.getAttribute('aria-label') || v.title || document.title || location.hostname).slice(0, 120),
      playing: !v.paused && !v.ended,
      area: v.offsetWidth * v.offsetHeight,
      mode: this.renderer ? this.mode : '',
      modeOverride: this.modeOverride,
      compare: this.compare,
      backend: this.renderer?.backend || '',
      fps: this.renderer?.stats().fps ?? 0,
      notice: this.notice,
      stage: this.state === STATE.STARTING ? this.stage || 'Loading…' : '',
    };
  }

  setState(state, error = '') {
    this.state = state;
    this.error = error;
    this.syncButton();
    this.onChange();
  }

  async enable(mode = this.modeOverride || this.cfg().mode) {
    if (this.blocked) return this.setState(STATE.ERROR, this.blocked);
    if (this.state === STATE.ON || this.state === STATE.STARTING) return;
    this.mode = mode;
    this.setState(STATE.STARTING);
    this.newCanvas();
    if (this.video.controls) this.attachHover();
    const stage = (text) => { this.stage = text; this.syncButton(); this.onChange(); };
    try {
      stage('Loading renderer…');
      const { startRenderer } = await loadRenderer();
      if (this.state !== STATE.STARTING) return;
      const r = await startRenderer({
        video: this.video, canvas: this.canvas, mode, backend: this.cfg().backend, target: () => this.targetSize(),
        onStage: stage, newCanvas: () => this.newCanvas(),
        onError: (e) => { this.fail(e, 'runtime'); },
      });
      if (this.state !== STATE.STARTING) return r.stop(); // disabled while starting
      this.renderer = r;
      if (r.fallback) { this.notice = 'WebGPU failed, using WebGL2. See Logs.'; logError('renderer', `WebGPU fell back to WebGL2: ${r.fallback}`); }
      this.stage = '';
      this.setState(STATE.ON);
      this.watchPerf();
    } catch (e) {
      this.fail(e, 'start');
    }
  }

  // Fresh overlay canvas (a canvas can't switch context type, e.g. WebGPU -> WebGL2).
  newCanvas() {
    this.canvas?.remove();
    this.canvas = el('canvas', { class: 'a4k-canvas', attrs: { 'aria-hidden': 'true' } });
    this.video.after(this.canvas);
    this.layout();
    return this.canvas;
  }

  fail(e, phase) {
    const msg = friendlyError(e);
    logError('renderer', `${phase} (${this.mode}, ${this.renderer?.backend || this.cfg().backend}): ${e?.name && e.name !== 'Error' ? `${e.name}: ` : ''}${String(e?.message || e).slice(0, 300)}`);
    this.disable(msg);
  }

  disable(error = '') {
    this.split?.remove();
    this.split = null;
    clearInterval(this.perfTimer);
    this.renderer?.stop();
    this.renderer = null;
    this.canvas?.remove();
    this.canvas = null; // a canvas cannot switch back from a webgpu context reliably; make a fresh one next time
    this.stage = '';
    this.setState(error ? STATE.ERROR : STATE.OFF, error);
  }

  toggle(mode) {
    if (this.state === STATE.ON || this.state === STATE.STARTING) { this.userOff = true; this.notice = ''; this.disable(); } else this.enable(mode);
  }

  // Auto-downgrade: if the video keeps dropping frames while we render, step A+A -> A etc., then turn off.
  watchPerf() {
    let last = this.video.getVideoPlaybackQuality(), strikes = 0;
    this.perfTimer = setInterval(() => {
      const q = this.video.getVideoPlaybackQuality();
      const total = q.totalVideoFrames - last.totalVideoFrames, dropped = q.droppedVideoFrames - last.droppedVideoFrames;
      last = q;
      if (this.video.paused || total < 10) return;
      strikes = dropped / total > 0.2 ? strikes + 1 : 0;
      this.onChange(); // refresh fps readout
      if (strikes < 2 || !this.cfg().autoDowngrade) return;
      const next = DOWNGRADE[this.mode];
      this.disable();
      if (next) { this.notice = `Frames were dropping: switched to mode ${next}.`; this.enable(next); }
      else { logError('perf', `Turned off on ${location.hostname}: too many dropped frames.`); this.disable('Turned off: the GPU could not keep up (dropped frames).'); }
    }, 2000);
  }

  targetSize() {
    if (this.cfg().outputScale === '2x') return null;
    const r = devicePixelRatio || 1;
    return [this.video.offsetWidth * r, this.video.offsetHeight * r];
  }

  setModeOverride(mode) {
    this.modeOverride = mode;
    this.notice = '';
    if (this.state === STATE.ON) this.restart();
    else this.onChange();
  }

  // A/B compare: the canvas is clipped to the right of a divider that follows the mouse,
  // so the original video shows on the left.
  setCompare(on) {
    this.compare = on;
    if (on) this.attachHover();
    this.syncCompare();
    this.onChange();
  }

  syncCompare() {
    const c = this.canvas;
    if (!c) return;
    if (!this.compare) { c.style.clipPath = ''; this.split?.remove(); this.split = null; return; }
    const x = Math.round((this.splitX ?? 0.5) * 1000) / 10;
    c.style.clipPath = `inset(0 0 0 ${x}%)`;
    if (!this.split) {
      this.split = el('div', { class: 'a4k-split', attrs: { 'data-a4k-ui': '', 'aria-hidden': 'true' } }, [
        el('span', { text: 'Original' }), el('span', { text: 'Anime4K' }),
      ]);
      c.after(this.split);
    }
    const v = this.video;
    Object.assign(this.split.style, { left: `${v.offsetLeft + v.offsetWidth * (x / 100)}px`, top: `${v.offsetTop}px`, height: `${v.offsetHeight}px` });
  }

  async restart(mode) {
    if (this.state !== STATE.ON) return;
    this.disable();
    await this.enable(mode);
  }


  // Keep the canvas exactly over the video's box.
  layout() {
    const { video: v, canvas: c } = this;
    if (this.syncTopLayer()) return; // top-layer canvas is positioned by CSS (.a4k-top)
    if (this.floatUi) {
      Object.assign(this.floatUi.style, { left: `${v.offsetLeft + v.offsetWidth - this.floatUi.offsetWidth - 8}px`, top: `${v.offsetTop + 8}px` });
    }
    if (!c) return;
    const cs = getComputedStyle(v);
    Object.assign(c.style, {
      left: `${v.offsetLeft}px`, top: `${v.offsetTop}px`,
      width: `${v.offsetWidth}px`, height: `${v.offsetHeight}px`,
      objectFit: cs.objectFit === 'fill' ? 'fill' : cs.objectFit || 'contain',
      zIndex: cs.zIndex === 'auto' ? '' : cs.zIndex,
      transform: cs.transform === 'none' ? '' : cs.transform,
    });
    this.syncCompare();
  }

  // Ensure our button lives in the player's control bar (players often re-render controls).
  ensureButton(show) {
    if (!show) return this.removeButton();
    if (this.button?.isConnected && !this.player?.floating) return;
    if (Date.now() < (this.nextProbe || 0)) return; // throttle probing
    this.nextProbe = Date.now() + 3000;
    const found = findPlayer(this.video);
    if (this.button?.isConnected) {
      if (!found) return; // keep floating button
      this.removeButton(); // a real control bar appeared: move into it
    }
    // No control bar found (native controls / unknown player): floating toolbar over the video's corner.
    this.player = found || { name: 'Floating button', floating: true, cls: '' };
    const { anchor, bar, cls } = this.player;
    this.button = this.makeButton(`a4k-btn ${cls}`.trim(), 'sparkles', () => this.onToggleRequest());
    if (this.player.floating) this.mountFloating();
    else anchor?.parentElement === bar ? bar.insertBefore(this.button, anchor) : bar.append(this.button);
    this.syncButton();
  }

  makeButton(cls, iconName, onClick) {
    const stop = (e) => e.stopPropagation();
    // Mouse clicks must not move focus to our button: players read Space/arrows from their own
    // focused element, and a focused button would swallow Space. preventDefault on press keeps focus.
    const press = (e) => { e.preventDefault(); stop(e); };
    return el('button', {
      class: cls,
      attrs: { type: 'button', 'data-a4k': '' },
      on: {
        pointerdown: press, mousedown: press, dblclick: stop,
        keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') stop(e); }, // only our own activation keys
        click: (e) => { e.preventDefault(); stop(e); onClick(); if (e.detail) this.focusPlayer(); },
      },
    }, icon(iconName, { size: 22 }));
  }

  // Give keyboard focus back to the player (or a native-controls video) so its shortcuts keep working.
  focusPlayer() {
    const a = document.activeElement;
    if (a && a !== document.body && !a.closest?.('[data-a4k-ui], [data-a4k]')) return;
    const v = this.video;
    const target = v.parentElement?.closest('[tabindex]:not([tabindex="-1"])') || (v.controls ? v : null);
    target?.focus({ preventScroll: true });
  }

  mountFloating() {
    const v = this.video;
    const items = [this.button];
    // Native controls: Chrome would fullscreen the bare <video>, where nothing of ours can be clicked.
    // Replace its fullscreen with ours (fullscreens the parent, keeping canvas + toolbar inside).
    if (v.controls && v.parentElement) {
      if (!v.controlsList.contains('nofullscreen')) { v.controlsList.add('nofullscreen'); this.addedNoFs = true; }
      this.fsButton = this.makeButton('a4k-btn', 'maximize', () => this.toggleFullscreen());
      this.fsButton.setAttribute('aria-label', 'Fullscreen');
      this.fsButton.title = 'Fullscreen (keeps Anime4K)';
      items.push(this.fsButton);
      this.onDblClick = (e) => { e.preventDefault(); this.toggleFullscreen(); };
      v.addEventListener('dblclick', this.onDblClick);
      // Click to play/pause, like most players. Only if the browser didn't already toggle it,
      // and not on the native control bar (bottom 56 px).
      this.onClick = (e) => {
        if (e.detail > 1 || e.offsetY > v.clientHeight - 56) return;
        const was = v.paused;
        setTimeout(() => { if (v.paused === was) (was ? v.play().catch(() => {}) : v.pause()); }, 0);
      };
      v.addEventListener('click', this.onClick);
    }
    this.floatUi = el('div', { class: 'a4k-float', attrs: { 'data-a4k-ui': '' } }, items);
    (this.canvas || v).after(this.floatUi);
    this.attachHover();
    this.layout();
  }

  toggleFullscreen() {
    const host = this.video.parentElement;
    if (!host) return;
    if (this.relayFs) { exitViaParent(); return; }
    if (document.fullscreenElement === host) { document.exitFullscreen().catch(() => {}); return; }
    // In an iframe without fullscreen permission, let the parent pages fullscreen the frame instead.
    const viaParent = () => {
      if (window === top) return;
      this.relayFs = true;
      host.classList.add('a4k-fs');
      this.syncFsIcon(true);
      enterViaParent(host, () => { this.relayFs = false; host.classList.remove('a4k-fs'); this.syncFsIcon(false); this.layout(); });
      this.layout();
    };
    if (canFullscreenHere()) host.requestFullscreen().catch(viaParent);
    else viaParent();
  }

  syncFsIcon(on) { this.fsButton?.replaceChildren(icon(on ? 'minimize' : 'maximize', { size: 22 })); }


  removeButton() {
    this.button?.remove();
    this.floatUi?.remove();
    this.button = this.floatUi = this.fsButton = null;
    if (this.onDblClick) this.video.removeEventListener('dblclick', this.onDblClick);
    if (this.onClick) this.video.removeEventListener('click', this.onClick);
    this.onDblClick = this.onClick = null;
    if (this.addedNoFs) { this.video.controlsList.remove('nofullscreen'); this.addedNoFs = false; }
  }

  syncButton() {
    const b = this.button;
    if (!b) return;
    const label = { on: 'CrispView: on (click to turn off)', starting: `CrispView: ${this.stage || 'starting…'}`, error: `CrispView: ${this.error}`, off: 'CrispView: off (click to upscale)' }[this.state];
    b.dataset.state = this.state;
    b.setAttribute('aria-pressed', String(this.state === STATE.ON));
    b.setAttribute('aria-label', label);
    b.title = label;
  }

  // If a site script fullscreens the bare <video>, only the video is rendered. Fullscreen can't be
  // re-requested without a new gesture, so lift the canvas into the top layer with the Popover API
  // (drawn above the video). Chrome routes all clicks to a fullscreen video, so no buttons there.
  syncTopLayer() {
    const native = document.fullscreenElement === this.video;
    for (const n of [this.canvas]) {
      if (!n) continue;
      if (native && !n.matches(':popover-open')) {
        n.setAttribute('popover', 'manual');
        n.classList.add('a4k-top');
        n.showPopover();
      } else if (!native && n.hasAttribute('popover')) {
        if (n.matches(':popover-open')) n.hidePopover();
        n.removeAttribute('popover');
        n.classList.remove('a4k-top');
      }
    }
    return native;
  }

  onFullscreenChange() {
    // Re-open our popovers after the fullscreen element joined the top layer so they stack above it
    // (a ResizeObserver tick may have opened them before the video was promoted).
    requestAnimationFrame(() => {
      if (this.canvas?.matches(':popover-open')) this.canvas.hidePopover();
      const host = this.video.parentElement;
      host?.classList.toggle('a4k-fs', !!host && document.fullscreenElement === host);
      if (!this.relayFs) this.syncFsIcon(document.fullscreenElement === host);
      this.layout();
    });
  }

  // Mouse activity shows the floating button and, for native-controls videos, fades the canvas
  // so the browser's own controls (drawn inside the video) stay visible and usable.
  attachHover() {
    if (this.unhover) return;
    const host = this.video.parentElement;
    if (!host) return;
    const show = (e) => {
      if (this.compare && e) {
        const r = this.video.getBoundingClientRect();
        this.splitX = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        this.syncCompare();
      }
      this.floatUi?.classList.add('a4k-visible');
      if (this.video.controls) this.canvas?.classList.add('a4k-peek');
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(() => {
        this.floatUi?.classList.remove('a4k-visible');
        this.canvas?.classList.remove('a4k-peek');
      }, 2500);
    };
    host.addEventListener('mousemove', show);
    this.unhover = () => { host.removeEventListener('mousemove', show); clearTimeout(this.hideTimer); this.unhover = null; };
  }

  locate() {
    this.video.scrollIntoView({ block: 'center', behavior: 'smooth' });
    this.video.classList.add('a4k-locate');
    setTimeout(() => this.video.classList.remove('a4k-locate'), 1600);
  }

  destroy() {
    this.disable();
    this.removeButton();
    this.unhover?.();
    this.ro.disconnect();
  }
}

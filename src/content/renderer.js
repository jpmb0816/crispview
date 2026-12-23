// Anime4K renderer core. Backends are separate files loaded on demand: webgpu.js (anime4k-webgpu)
// or webgl.js (upstream GLSL), so only the one in use is downloaded and parsed.
export { outputSize } from './size.js';

// Non-literal path: esbuild keeps these as separate files (dist/webgpu.js, dist/webgl.js).
const load = (file) => import(chrome.runtime.getURL(file));

/**
 * Starts rendering `video` into `canvas`. backend: 'auto' | 'webgpu' | 'webgl'.
 * Returns {stop(), backend, stats()}. Calls onError(err) once on failure (cross-origin video, device lost).
 */
export async function startRenderer({ video, canvas, mode, backend = 'auto', target = () => null, onError, onStage = () => {}, newCanvas }) {
  let impl, used = 'WebGPU', gpuError = null;
  if (backend !== 'webgl') {
    try {
      onStage('Loading WebGPU shaders…');
      const { startWebGPU } = await load('webgpu.js');
      onStage('Starting GPU…');
      impl = await startWebGPU({ video, canvas, mode, target });
      await impl.check();
    } catch (e) {
      if (backend === 'webgpu' || e?.name === 'SecurityError') throw e;
      gpuError = e; impl = null;
    }
  }
  if (!impl) {
    onStage('Loading WebGL2 shaders…');
    const { startWebGL } = await load('webgl.js');
    onStage('Compiling shaders…');
    // A canvas that had a WebGPU context can't get a WebGL one: the caller gives a fresh canvas.
    if (gpuError && newCanvas) canvas = newCanvas();
    impl = startWebGL({ video, canvas, mode, target }); used = 'WebGL2';
  }

  let alive = true, handle = 0, frames = 0, fps = 0, t0 = performance.now(), cost = 0;
  const useVfc = 'requestVideoFrameCallback' in video;
  const schedule = () => { handle = useVfc ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick); };
  const stop = () => {
    if (!alive) return;
    alive = false;
    useVfc ? video.cancelVideoFrameCallback(handle) : cancelAnimationFrame(handle);
    impl.stop();
  };
  function tick() {
    if (!alive) return;
    if (document.hidden) { schedule(); return; } // hidden tab: skip the GPU work
    const t = performance.now();
    try { impl.draw(); } catch (e) { stop(); onError?.(e); return; }
    cost = cost * 0.9 + (performance.now() - t) * 0.1;
    frames++;
    if (t - t0 >= 1000) { fps = (frames * 1000) / (t - t0); frames = 0; t0 = t; }
    schedule();
  }

  try { impl.draw(); } catch (e) { stop(); throw e; } // tainted (cross-origin) video throws here
  schedule();
  impl.lost((e) => { if (alive) { stop(); onError?.(e); } });
  return { stop, canvas, fallback: gpuError ? String(gpuError.message || gpuError) : '', backend: used, stats: () => ({ fps: video.paused ? 0 : Math.round(fps * 10) / 10, cpuMs: Math.round(cost * 10) / 10 }) };
}

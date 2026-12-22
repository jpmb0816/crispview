// Anime4K renderer: WebGPU (anime4k-webgpu presets) with a WebGL2 fallback (webgl.js).
import { ModeA, ModeB, ModeC, ModeAA, ModeBB, ModeCA, CNNM, CNNx2M } from 'anime4k-webgpu';

// Fast: restore + upscale with the M-size CNNs (much lighter than the VL presets).
class ModeFast {
  constructor({ device, inputTexture }) {
    this.restore = new CNNM({ device, inputTexture });
    this.upscale = new CNNx2M({ device, inputTexture: this.restore.getOutputTexture() });
  }
  pass(encoder) { this.restore.pass(encoder); this.upscale.pass(encoder); }
  getOutputTexture() { return this.upscale.getOutputTexture(); }
}
import { startWebGL } from './webgl.js';

const PRESETS = { A: ModeA, B: ModeB, C: ModeC, AA: ModeAA, BB: ModeBB, CA: ModeCA, F: ModeFast };

// Output size: 2x, or (display mode) only as large as the video is shown, between 1x and 2x.
export function outputSize(w, h, max, display) {
  let s = 2;
  if (display) s = Math.min(2, Math.max(1, Math.ceil(Math.min(display[0] / w, display[1] / h) * 4) / 4));
  s = Math.min(s, max / w, max / h);
  return [Math.floor(w * s), Math.floor(h * s)];
}

const BLIT_WGSL = `
@group(0) @binding(0) var s: sampler;
@group(0) @binding(1) var t: texture_2d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: V; o.p = vec4f(xy * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(xy.x, 1.0 - xy.y); return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f { return vec4f(textureSample(t, s, v.uv).rgb, 1.0); }`;

let gpu = null; // shared {device, blit, sampler, format} per frame/document

async function getGpu() {
  if (gpu) return gpu;
  gpu = (async () => {
    if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('No WebGPU adapter found.');
    const device = await adapter.requestDevice();
    device.lost.then(() => { gpu = null; });
    const format = navigator.gpu.getPreferredCanvasFormat();
    const module = device.createShaderModule({ code: BLIT_WGSL });
    const blit = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } });
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    return { device, blit, sampler, format };
  })();
  try { return await gpu; } catch (e) { gpu = null; throw e; }
}

// WebGPU backend: returns {draw, stop, lost(cb)}.
async function startWebGPU({ video, canvas, mode, target }) {
  const { device, blit, sampler, format } = await getGpu();
  const ctx = canvas.getContext('webgpu');
  if (!ctx) throw new Error('Could not create a WebGPU canvas.');
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const Preset = PRESETS[mode] || ModeA;
  const max = device.limits.maxTextureDimension2D;
  let res = null, alive = true;

  const build = (w, h, [tw, th]) => {
    res?.input.destroy();
    canvas.width = tw; canvas.height = th;
    const input = device.createTexture({ size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    const pipe = new Preset({ device, inputTexture: input, nativeDimensions: { width: w, height: h }, targetDimensions: { width: tw, height: th } });
    const bind = device.createBindGroup({ layout: blit.getBindGroupLayout(0), entries: [{ binding: 0, resource: sampler }, { binding: 1, resource: pipe.getOutputTexture().createView() }] });
    res = { w, h, tw, th, input, pipe, bind };
  };

  const draw = () => {
    const { videoWidth: w, videoHeight: h } = video;
    if (!w || !h || video.readyState < 2) return;
    const out = outputSize(w, h, max, target());
    if (w !== res?.w || h !== res?.h || out[0] !== res.tw || out[1] !== res.th) build(w, h, out);
    device.queue.copyExternalImageToTexture({ source: video }, { texture: res.input }, [w, h]);
    const enc = device.createCommandEncoder();
    res.pipe.pass(enc);
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    pass.setPipeline(blit); pass.setBindGroup(0, res.bind); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]);
  };
  const stop = () => { if (!alive) return; alive = false; res?.input.destroy(); ctx.unconfigure(); };
  const lost = (cb) => device.lost.then((info) => { if (alive) cb(new Error(`GPU device lost: ${info.message}`)); });
  return { draw, stop, lost };
}

/**
 * Starts rendering `video` into `canvas`. backend: 'auto' | 'webgpu' | 'webgl'.
 * Returns {stop(), backend, stats()}. Calls onError(err) once on failure (cross-origin video, device lost).
 */
export async function startRenderer({ video, canvas, mode, backend = 'auto', target = () => null, onError }) {
  let impl, used = 'WebGPU';
  if (backend !== 'webgl') {
    try { impl = await startWebGPU({ video, canvas, mode, target }); } catch (e) { if (backend === 'webgpu') throw e; }
  }
  if (!impl) { impl = startWebGL({ video, canvas, mode, target }); used = 'WebGL2'; }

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
  return { stop, backend: used, stats: () => ({ fps: video.paused ? 0 : Math.round(fps * 10) / 10, cpuMs: Math.round(cost * 10) / 10 }) };
}

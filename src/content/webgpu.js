import { outputSize } from './size.js';
// WebGPU backend (anime4k-webgpu presets). Loaded lazily by renderer.js, only when WebGPU is used.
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

const PRESETS = { A: ModeA, B: ModeB, C: ModeC, AA: ModeAA, BB: ModeBB, CA: ModeCA, F: ModeFast };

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
    // APU / integrated-only machines may return null for 'high-performance': retry with the default.
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }) || await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter found (is hardware acceleration on?).');
    if (adapter.info?.isFallbackAdapter) throw new Error('WebGPU only has a software adapter (too slow).');
    const device = await adapter.requestDevice();
    device.lost.then(() => { gpu = null; });
    device.addEventListener('uncapturederror', (e) => { gpu?.onError?.(e.error); });
    const format = navigator.gpu.getPreferredCanvasFormat();
    const module = device.createShaderModule({ code: BLIT_WGSL });
    const blit = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } });
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    return { device, blit, sampler, format };
  })();
  try { return await gpu; } catch (e) { gpu = null; throw e; }
}

// WebGPU backend: returns {draw, stop, lost(cb)}.
export async function startWebGPU({ video, canvas, mode, target }) {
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
  // Validation errors don't throw: check the first frame (pipeline creation + draw) explicitly, so an
  // unsupported GPU fails here and 'auto' can fall back to WebGL2 instead of showing a black canvas.
  const check = async () => {
    device.pushErrorScope('validation'); device.pushErrorScope('out-of-memory');
    let thrown = null;
    try { draw(); } catch (e) { thrown = e; }
    const errs = [await device.popErrorScope(), await device.popErrorScope()].filter(Boolean);
    if (thrown) throw thrown;
    if (errs.length) { stop(); throw new Error(`WebGPU error: ${errs[0].message.slice(0, 140)}`); }
  };
  return { draw, stop, lost, check };
}


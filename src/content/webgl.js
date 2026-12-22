// WebGL2 fallback: runs the upstream Anime4K mpv GLSL shaders (shaders/*.glsl, MIT) directly.
// Parses mpv "//!" hook directives, builds a pass plan per video size, renders into the canvas.
import clamp from '../../shaders/Anime4K_Clamp_Highlights.glsl';
import restoreVL from '../../shaders/Anime4K_Restore_CNN_VL.glsl';
import restoreSoftVL from '../../shaders/Anime4K_Restore_CNN_Soft_VL.glsl';
import restoreM from '../../shaders/Anime4K_Restore_CNN_M.glsl';
import restoreSoftM from '../../shaders/Anime4K_Restore_CNN_Soft_M.glsl';
import upVL from '../../shaders/Anime4K_Upscale_CNN_x2_VL.glsl';
import upM from '../../shaders/Anime4K_Upscale_CNN_x2_M.glsl';
import upDenoiseVL from '../../shaders/Anime4K_Upscale_Denoise_CNN_x2_VL.glsl';

// Upstream mpv chains, trimmed to one 2x stage (later stages are skipped by //!WHEN at 2x anyway).
const CHAINS = {
  A: [clamp, restoreVL, upVL],
  B: [clamp, restoreSoftVL, upVL],
  C: [clamp, upDenoiseVL],
  AA: [clamp, restoreVL, upVL, restoreM],
  BB: [clamp, restoreSoftVL, upVL, restoreSoftM],
  CA: [clamp, upDenoiseVL, restoreM],
  F: [clamp, restoreM, upM],
};

const parsed = new Map(); // source -> passes
function parse(src) {
  if (parsed.has(src)) return parsed.get(src);
  const passes = [];
  for (const block of src.split(/^(?=\/\/!DESC)/m)) {
    if (!block.startsWith('//!DESC')) continue;
    const p = { binds: [], save: '', w: '', h: '', when: '', hook: 'MAIN', code: '' };
    const code = [];
    for (const line of block.split('\n')) {
      const m = /^\/\/!(\w+)\s*(.*)$/.exec(line.trim());
      if (!m) { code.push(line); continue; }
      const [, k, v] = m;
      if (k === 'BIND') p.binds.push(v.trim());
      else if (k === 'SAVE') p.save = v.trim();
      else if (k === 'WIDTH') p.w = v;
      else if (k === 'HEIGHT') p.h = v;
      else if (k === 'WHEN') p.when = v;
      else if (k === 'HOOK') p.hook = v.trim();
    }
    p.code = code.join('\n');
    passes.push(p);
  }
  parsed.set(src, passes);
  return passes;
}

// mpv RPN expressions: "conv2d_tf.w 2 *", "OUTPUT.w MAIN.w / 1.2 >".
function rpn(expr, sizes) {
  const st = [];
  for (const t of expr.trim().split(/\s+/)) {
    const m = /^(\w+)\.(w|h|width|height)$/.exec(t);
    if (m) { const s = sizes[m[1]]; if (!s) throw new Error(`Unknown texture ${m[1]}`); st.push(m[2][0] === 'w' ? s[0] : s[1]); continue; }
    if (/^-?[\d.]+$/.test(t)) { st.push(Number(t)); continue; }
    if (t === '!') { st.push(st.pop() ? 0 : 1); continue; }
    const b = st.pop(), a = st.pop();
    st.push({ '+': a + b, '-': a - b, '*': a * b, '/': a / b, '>': +(a > b), '<': +(a < b), '=': +(a === b) }[t]);
  }
  return st.pop();
}

const VS = `#version 300 es
out vec2 v_pos;
void main() {
  vec2 xy = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_pos = xy; gl_Position = vec4(xy * 2.0 - 1.0, 0.0, 1.0);
}`;

function fragment(names, code) {
  const defs = names.map((n) => `uniform sampler2D ${n}_raw; uniform vec2 ${n}_size;
#define ${n}_pos v_pos
#define ${n}_pt (1.0 / ${n}_size)
#define ${n}_tex(p) texture(${n}_raw, p)
#define ${n}_texOff(o) ${n}_tex(v_pos + ${n}_pt * (o))
#define ${n}_mul 1.0`).join('\n');
  return `#version 300 es
precision highp float;
precision highp int;
in vec2 v_pos;
out vec4 a4k_out;
${defs}
${code}
void main() { a4k_out = hook(); }`;
}

// Final blit: texture space has y=0 at the image top; the canvas framebuffer has y=0 at the bottom.
const BLIT = `#version 300 es
precision highp float;
in vec2 v_pos; out vec4 o; uniform sampler2D t;
void main() { o = vec4(texture(t, vec2(v_pos.x, 1.0 - v_pos.y)).rgb, 1.0); }`;

function compile(gl, fs) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(s)?.slice(0, 200)}`);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Shader link failed: ${gl.getProgramInfoLog(prog)?.slice(0, 200)}`);
  return prog;
}

import { outputSize } from './renderer.js';

export function startWebGL({ video, canvas, mode, target }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Neither WebGPU nor WebGL2 is available.');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('WebGL2 float render targets are not supported.');
  const passes = (CHAINS[mode] || CHAINS.A).flatMap(parse);
  // Hook order as in mpv: all MAIN hooks, then PREKERNEL (the clamp pass) on the result.
  const ordered = [...passes.filter((p) => p.hook !== 'PREKERNEL'), ...passes.filter((p) => p.hook === 'PREKERNEL')];
  const programs = new Map(); // pass -> {prog, loc}
  const textures = []; // all owned textures
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const fbo = gl.createFramebuffer();
  const blit = compile(gl, BLIT);
  let plan = null, alive = true;

  const makeTex = (w, h, float) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (float) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    textures.push(t);
    return t;
  };

  const program = (p) => {
    let e = programs.get(p);
    if (e) return e;
    const names = [...new Set(['HOOKED', 'MAIN', 'NATIVE', ...p.binds])];
    const prog = compile(gl, fragment(names, p.code));
    e = { prog, names, loc: names.map((n) => [gl.getUniformLocation(prog, `${n}_raw`), gl.getUniformLocation(prog, `${n}_size`)]) };
    programs.set(p, e);
    return e;
  };

  // Simulate the hook chain once per input size: resolve sizes/WHEN, then reuse textures by lifetime.
  const build = (w, h, out) => {
    for (const t of textures) gl.deleteTexture(t);
    textures.length = 0;
    canvas.width = out[0]; canvas.height = out[1];
    const vals = [{ size: [w, h] }]; // value 0 = video input
    const cur = { MAIN: 0, NATIVE: 0 };
    const steps = [];
    for (const p of ordered) {
      const sizes = { OUTPUT: out };
      for (const [n, id] of Object.entries(cur)) sizes[n] = vals[id].size;
      sizes.HOOKED = sizes.MAIN;
      if (p.when && !rpn(p.when, sizes)) continue;
      const size = [p.w ? Math.round(rpn(p.w, sizes)) : sizes.MAIN[0], p.h ? Math.round(rpn(p.h, sizes)) : sizes.MAIN[1]];
      const e = program(p);
      const inputs = e.names.map((n) => cur[n === 'HOOKED' ? 'MAIN' : n] ?? cur.MAIN);
      vals.push({ size });
      cur[p.save || 'MAIN'] = vals.length - 1;
      steps.push({ e, inputs, out: vals.length - 1 });
    }
    const last = new Array(vals.length).fill(-1);
    steps.forEach((s, i) => s.inputs.forEach((v) => { last[v] = i; }));
    last[cur.MAIN] = Infinity;
    const free = [], texOf = [makeTex(w, h, false)];
    steps.forEach((s, i) => {
      const [sw, sh] = vals[s.out].size;
      const k = free.findIndex((f) => f.w === sw && f.h === sh);
      texOf[s.out] = k >= 0 ? free.splice(k, 1)[0].t : makeTex(sw, sh, true);
      for (const v of new Set(s.inputs)) if (last[v] === i && v !== 0) free.push({ t: texOf[v], w: vals[v].size[0], h: vals[v].size[1] });
    });
    plan = { w, h, steps, vals, texOf, final: cur.MAIN, out };
  };

  const draw = () => {
    const { videoWidth: w, videoHeight: h } = video;
    if (!w || !h || video.readyState < 2) return;
    const o = outputSize(w, h, max, target());
    if (w !== plan?.w || h !== plan?.h || o[0] !== plan.out[0] || o[1] !== plan.out[1]) build(w, h, o);
    const { steps, vals, texOf, final, out } = plan;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texOf[0]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, video); // throws SecurityError if tainted
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    for (const { e, inputs, out: o } of steps) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texOf[o], 0);
      gl.viewport(0, 0, vals[o].size[0], vals[o].size[1]);
      gl.useProgram(e.prog);
      inputs.forEach((v, u) => {
        const [sl, zl] = e.loc[u];
        if (!sl && !zl) return;
        gl.activeTexture(gl.TEXTURE0 + u);
        gl.bindTexture(gl.TEXTURE_2D, texOf[v]);
        gl.uniform1i(sl, u);
        gl.uniform2f(zl, vals[v].size[0], vals[v].size[1]);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, out[0], out[1]);
    gl.useProgram(blit);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texOf[final]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const stop = () => {
    if (!alive) return;
    alive = false;
    for (const t of textures) gl.deleteTexture(t);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  return { draw, stop, lost: (cb) => canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (alive) cb(new Error('WebGL context lost.')); }) };
}

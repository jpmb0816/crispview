// Build: bundles src/ into dist/ (load dist/ as unpacked extension). `node build.mjs [--watch] [--zip]`
import * as esbuild from 'esbuild';
import { cpSync, rmSync, mkdirSync } from 'node:fs';

const watch = process.argv.includes('--watch');
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/popup', { recursive: true });
for (const [from, to] of [['src/manifest.json', 'dist/manifest.json'], ['src/icons', 'dist/icons'], ['src/content/content.css', 'dist/content.css'], ['src/popup/popup.html', 'dist/popup/popup.html'], ['src/popup/popup.css', 'dist/popup/popup.css']]) {
  cpSync(from, to, { recursive: true });
}
const options = {
  entryPoints: { content: 'src/content/index.js', 'popup/popup': 'src/popup/popup.js', background: 'src/background.js' },
  outdir: 'dist', bundle: true, format: 'iife', target: 'chrome121', minify: !watch, legalComments: 'linked', logLevel: 'info', loader: { '.glsl': 'text', '.css': 'text' },
};
// Renderer core + one self-contained file per backend (loaded lazily via chrome.runtime.getURL: modules
// served from a dynamic extension URL can't import relative chunks).
const rendererOptions = { ...options, entryPoints: { renderer: 'src/content/renderer.js', webgpu: 'src/content/webgpu.js', webgl: 'src/content/webgl.js' }, format: 'esm' };
if (watch) for (const o of [options, rendererOptions]) await (await esbuild.context(o)).watch();
else await Promise.all([esbuild.build(options), esbuild.build(rendererOptions)]);

// --zip: Chrome Web Store upload package (dist/ contents at the zip root) and the Windows .exe installer.
if (process.argv.includes('--zip')) {
  const { readFileSync } = await import('node:fs');
  const { zipDir } = await import('./tools/zip.mjs');
  const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
  mkdirSync('release', { recursive: true });
  const out = `release/crispview-${version}.zip`;
  zipDir('dist', out);
  console.log(`packaged ${out}`);
  // Windows installer (Inno Setup 6): release/CrispView-Setup-<version>.exe. Set ISCC if it isn't in a default folder.
  const { existsSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const iscc = [process.env.ISCC, `${process.env.LOCALAPPDATA}/Programs/Inno Setup 6/ISCC.exe`,
    `${process.env['ProgramFiles(x86)']}/Inno Setup 6/ISCC.exe`, `${process.env.ProgramFiles}/Inno Setup 6/ISCC.exe`].find((p) => p && existsSync(p));
  if (!iscc) console.warn('Inno Setup 6 not found: skipped the .exe installer (install it or set ISCC).');
  else {
    execFileSync(iscc, ['/Q', `/DAppVersion=${version}`, `/DSrcDir=${resolve('dist')}`, `/O${resolve('release')}`, 'installer/crispview.iss'], { stdio: 'inherit' });
    console.log(`packaged release/CrispView-Setup-${version}.exe`);
  }
}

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
const rendererOptions = { ...options, entryPoints: { renderer: 'src/content/renderer.js' }, format: 'esm' };
if (watch) for (const o of [options, rendererOptions]) await (await esbuild.context(o)).watch();
else await Promise.all([esbuild.build(options), esbuild.build(rendererOptions)]);

// --zip: Chrome Web Store upload package (dist/ contents at the zip root) and the Windows installer package.
if (process.argv.includes('--zip')) {
  const { readFileSync } = await import('node:fs');
  const { zipDir } = await import('./tools/zip.mjs');
  const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
  mkdirSync('release', { recursive: true });
  const out = `release/crispview-${version}.zip`;
  zipDir('dist', out);
  console.log(`packaged ${out}`);
  // Windows installer package: installer scripts at the root, the built extension in extension/.
  const stage = 'release/setup';
  rmSync(stage, { recursive: true, force: true });
  cpSync('installer', stage, { recursive: true });
  cpSync('dist', `${stage}/extension`, { recursive: true });
  const setup = `release/CrispView-Setup-${version}.zip`;
  zipDir(stage, setup);
  rmSync(stage, { recursive: true, force: true });
  console.log(`packaged ${setup}`);
}

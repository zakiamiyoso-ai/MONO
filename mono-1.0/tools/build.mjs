// Build: bundles the View/State/Data modules with esbuild into dist/ (modular app + one self-contained preview file).
// esbuild is a build-time tool only; the runtime has no dependencies. Set ESBUILD to its path if not on PATH.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = process.env.ESBUILD || join(root, 'node_modules/.bin/esbuild');
const mode = process.env.MONO_MODE || 'synthetic';
if (!['synthetic', 'dev'].includes(mode)) throw new Error('Production output is gated pending Apps Script, iPhone and parity validation');
const dev = mode === 'dev';
const dist = join(root, process.env.MONO_OUT || (dev ? 'dist-dev' : 'dist')); rmSync(dist, { recursive: true, force: true }); mkdirSync(join(dist, 'app'), { recursive: true });
const js = execFileSync(esbuild, [join(root, 'src/view/main.js'), '--bundle', '--format=iife', '--target=es2020', '--minify', '--legal-comments=none', '--conditions=' + (dev ? 'mono-dev' : 'synthetic'), '--define:__MONO_GAS_DEV__=' + dev], { maxBuffer: 1 << 26 }).toString();
let css = ['fonts.css', 'tokens.css', 'app.css'].map(f => readFileSync(join(root, 'src/view', f), 'utf8')).join('\n');
// No-JS / pre-JS fallback: System theme follows the OS (JS resolves data-theme explicitly once running).
{ const m = css.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/); if (m) css += `\n@media (prefers-color-scheme: dark){:root:not([data-theme]){${m[1]}}}\n`; }
// Fonts: Figtree (OFL) is always bundled. Lufga is commercial and lives outside the packaged source (assets/restricted-fonts/lufga, see docs/FONT_LICENSING.md);
// if its files are absent the matching @font-face rules are dropped and the stack falls back to Figtree. Output: 'with Lufga' or 'open fonts'.
const fontDirs = [join(root, 'src/view/fonts'), ...(process.env.MONO_OPEN_FONTS ? [] : [join(root, 'assets/restricted-fonts/lufga')])]; const findFont = f => fontDirs.map(d => join(d, f)).find(existsSync);
css = css.replace(/@font-face\s*\{[^}]*url\('fonts\/([^']+)'\)[^}]*\}/g, (m, f) => (findFont(f) ? m : ''));
const usesLufga = /font-family:\s*'Lufga'/.test(css);
const cssModular = css;
css = css.replace(/url\('fonts\/([^']+)'\)/g, (m, f) => `url(data:font/woff2;base64,${readFileSync(findFont(f)).toString('base64')})`);
const template = readFileSync(join(root, 'src/index.html'), 'utf8');
const tpl = dev ? template.replace('1.0 synthetic', '1.0 DEV')
  .replace('<title>MONO 1.0</title>', '<title>MONO 1.0 DEV</title>')
  .replace('<div id="app">', '<div id="app" data-mono-dev-scope="MONO_DEV_SCOPE_100">') : template;
// single-file preview: icons inlined as data URIs, no network requests of any kind
const svg = readFileSync(join(root, 'icons/mono-icon.svg'));
const png = readFileSync(join(root, 'icons/mono-icon-180.png'));
// function replacers: a string replacement would interpret "$'" and "$&" sequences inside the bundle
let single = tpl.replace('<!--CSS-->', () => `<style>${css}</style>`).replace('<!--JS-->', () => `<script>${js.replace(/<\/script>/g, '<\\/script>')}</script>`)
  .replace('href="icons/mono-icon-180.png"', `href="data:image/png;base64,${png.toString('base64')}"`).replace('href="icons/mono-icon.svg"', `href="data:image/svg+xml;base64,${svg.toString('base64')}"`);
if (dev) {
  if (/Reset synthetic data|lab-fault|Scenario Lab|window\.MONO\s*=/.test(js)) throw new Error('Synthetic content remains in the Apps Script bundle');
  writeFileSync(join(dist, 'Index.html'), single);
  console.log('built dist-dev/Index.html for the isolated Apps Script project');
  process.exit(0);
}
writeFileSync(join(dist, 'mono-preview.html'), single);
// modular copy: separate files + manifest
writeFileSync(join(dist, 'app/mono.js'), js); writeFileSync(join(dist, 'app/mono.css'), cssModular); cpSync(join(root, 'src/view/fonts'), join(dist, 'app/fonts'), { recursive: true }); if (usesLufga) cpSync(join(root, 'assets/restricted-fonts/lufga'), join(dist, 'app/fonts'), { recursive: true });
writeFileSync(join(dist, 'app/index.html'), tpl.replace('<!--CSS-->', () => '<link rel="stylesheet" href="mono.css">').replace('<!--JS-->', () => '<script src="mono.js"></script>'));
cpSync(join(root, 'icons'), join(dist, 'app/icons'), { recursive: true });
writeFileSync(join(dist, 'app/manifest.webmanifest'), JSON.stringify({ name: 'MONO 1.0 (synthetic)', short_name: 'MONO', display: 'standalone', background_color: '#f4f6ef', theme_color: '#f4f6ef', start_url: './index.html', icons: [{ src: 'icons/mono-icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icons/mono-icon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 2));
console.log(`fonts: ${usesLufga ? 'WITH Lufga (restricted, do not redistribute)' : 'open fonts only (Figtree)'}`);
console.log(`built dist/mono-preview.html (${(single.length / 1024).toFixed(0)} KB), dist/app/`);

// Measured WCAG 2.x contrast for every text/graphic token pair, light and dark. Fails the build below the threshold.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const css = fs.readFileSync(new URL('../src/view/tokens.css', import.meta.url), 'utf8');
const block = re => { const m = css.match(re); const o = {}; for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,8})\b/g)) o[k] = v; return o; };
const light = block(/:root\s*\{([\s\S]*?)\n\}/); const dark = { ...light, ...block(/\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/) };
const lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const lum = h => { const [r, g, b] = rgb(h).map(lin); return .2126 * r + .7152 * g + .0722 * b; };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const TEXT = [ // [fg, bg, label]
  ['ink', 'bg'], ['ink', 'surface'], ['ink-2', 'surface'], ['muted', 'surface'], ['muted', 'bg'], ['muted', 'surface-2'],
  ['lime-ink', 'lime'], ['hero-ink', 'hero-a'], ['hero-ink', 'hero-b'], ['income', 'surface'], ['expense', 'surface'], ['forest', 'surface'], ['forest', 'surface-2'],
  ['on-forest', 'forest'], ['warn-ink', 'warn-bg'], ['bad-ink', 'bad-bg'], ['ok-ink', 'ok-bg'], ['info-ink', 'info-bg'], ['neutral-ink', 'neutral-bg'],
  ...['bca', 'mandiri', 'jago', 'gopay', 'bibit', 'blu', 'jenius', 'other'].map(b => [`brand-${b}-fg`, `brand-${b}-bg`]),
  ...['bca', 'mandiri', 'jago', 'gopay', 'bibit', 'blu', 'jenius', 'other'].flatMap(b => [[`wl-${b}-ink`, `wl-${b}-1`], [`wl-${b}-ink`, `wl-${b}-2`]]),
  ...['bca','mandiri','jago','gopay','bibit','other'].map(b => [`bm-${b}`, 'surface']), ['duo-ink', 'duo-1'], ['duo-ink', 'duo-2'], ['duo-ink', 'duo-3'], ['dock-ink', 'dock'], ['dock-on', 'dock'],
];
const GRAPHIC = [['bar', 'surface'], ['over', 'surface'], ['budget', 'surface'], ['pace', 'surface'], ['focus', 'surface'], ['focus', 'bg'], ['brick', 'surface'], ['cur-line', 'surface'], ['prev-line', 'surface'], ['budget-line', 'surface'], ['line-strong', 'surface'], ...[1, 2, 3, 4, 5, 6, 7].map(i => [`chart-${i}`, 'surface'])];
for (const [name, t] of [['light', light], ['dark', dark]]) {
  test(`contrast (${name}): all text pairs ≥ 4.5:1`, () => {
    const fails = []; for (const [f, b] of TEXT) { if (!t[f] || !t[b]) { fails.push(`${f}/${b} missing`); continue; } const r = ratio(t[f], t[b]); if (r < 4.5) fails.push(`${f} on ${b}: ${r.toFixed(2)}`); }
    assert.deepEqual(fails, []);
  });
  test(`contrast (${name}): graphics and focus ring ≥ 3:1`, () => {
    const fails = []; for (const [f, b] of GRAPHIC) { if (!t[f] || !t[b]) { fails.push(`${f}/${b} missing`); continue; } const r = ratio(t[f], t[b]); if (r < 3) fails.push(`${f} on ${b}: ${r.toFixed(2)}`); }
    assert.deepEqual(fails, []);
  });
}
test('contrast report (informational)', () => { const rows = TEXT.map(([f, b]) => `${f}/${b}: L ${light[f] && ratio(light[f], light[b]).toFixed(2)} D ${dark[f] && ratio(dark[f], dark[b]).toFixed(2)}`); fs.writeFileSync(new URL('../docs/contrast-report.txt', import.meta.url), rows.join('\n') + '\n'); assert.ok(rows.length); });

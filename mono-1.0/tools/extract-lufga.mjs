// Extracts the Lufga faces from the OWNER'S OWN prototype HTML into assets/restricted-fonts/lufga/ (git-ignored, never packaged).
// Usage: node tools/extract-lufga.mjs path/to/MONO_prototype.html
// Lufga is a commercial typeface. Use this only with a copy you are licensed to use; see docs/FONT_LICENSING.md.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'); const src = process.argv[2];
if (!src) { console.error('usage: node tools/extract-lufga.mjs <prototype.html>'); process.exit(2); }
const html = readFileSync(src, 'utf8'); const out = join(root, 'assets/restricted-fonts/lufga'); mkdirSync(out, { recursive: true });
const NAME = { '300': 'Light', '400': 'Regular', '500': 'Medium', '600': 'SemiBold' }; let n = 0;
for (const m of html.matchAll(/@font-face\s*\{[^}]*\}/g)) {
  const t = m[0]; if (!/font-family:\s*['"]?Lufga/i.test(t)) continue; const b64 = t.match(/base64,([A-Za-z0-9+/=]+)/)?.[1]; const w = t.match(/font-weight:\s*(\d+)/)?.[1]; const italic = /font-style:\s*italic/i.test(t);
  if (!b64 || !w) continue; const file = italic ? 'Lufga-Italic.woff2' : `Lufga-${NAME[w] || w}.woff2`; writeFileSync(join(out, file), Buffer.from(b64, 'base64')); n++; console.log('wrote', file);
}
console.log(n ? `extracted ${n} faces` : 'no Lufga faces found'); process.exit(n ? 0 : 1);

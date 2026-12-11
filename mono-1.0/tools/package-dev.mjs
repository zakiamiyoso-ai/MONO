import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const app = fileURLToPath(new URL('../', import.meta.url));
const repo = fileURLToPath(new URL('../../', import.meta.url));
const dist = join(app, 'dist-dev');
const out = join(dist, 'MONO-1.0-Apps-Script-DEV');
mkdirSync(out, { recursive: true });
const revision = process.env.MONO_BUILD_REVISION || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo }).toString().trim();
if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error('Set the source commit used to build this package');
const replaceOnce = (text, needle, next) => {
  if (text.split(needle).length !== 2) throw new Error('Cannot uniquely locate the DEV guard insertion point');
  return text.replace(needle, () => next);
};
let code = readFileSync(join(repo, 'Code.gs.reference.txt'), 'utf8');
code = replaceOnce(code, 'const ss = SpreadsheetApp.getActiveSpreadsheet();', 'const ss = monoDevActiveSpreadsheet_();');
const oldDb = `function monoDb_() {
  const id = PropertiesService.getScriptProperties().getProperty(MONO_DB_KEY);
  if (!id) throw new Error('Run initializeDatabase first.');
  return SpreadsheetApp.openById(id);
}`;
code = replaceOnce(code, oldDb, `function monoDb_() {
  if (monoDevWorkbook_) return monoDevWorkbook_;
  const record = monoDevBinding_();
  const id = PropertiesService.getScriptProperties().getProperty(MONO_DB_KEY);
  if (id !== record.id) throw new Error('DEV database is not initialized or the ID does not match.');
  monoDevWorkbook_ = monoDevCheckWorkbook_(SpreadsheetApp.openById(record.id), record);
  return monoDevWorkbook_;
}`);
const web = readFileSync(join(repo, 'WebApp.gs.txt'), 'utf8');
const start = web.indexOf('function doGet() {');
const end = web.indexOf('\nlet monoConnectionCache082_', start);
if (start < 0 || end < 0) throw new Error('Locate doGet for the tested backend revision');
const devGet = `function doGet() {
  const db = monoDb_();
  if (PropertiesService.getScriptProperties().getProperty('MONO_DEV_SEEDED') !== MONO_DEV_SEED_REVISION) {
    throw new Error('Run initializeMonoDev in the DEV editor first.');
  }
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    'MONO-1-DEV:' + ScriptApp.getScriptId() + ':' + db.getId());
  const scope = digest.map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
  const html = HtmlService.createHtmlOutputFromFile('Index').getContent();
  if (!html.includes('MONO_DEV_SCOPE_100')) throw new Error('Use the 1.0 DEV Index.html.');
  return HtmlService.createHtmlOutput(html.replace('MONO_DEV_SCOPE_100', scope))
    .setTitle(MONO_DEV_NAME).addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}
`;
writeFileSync(join(out, 'Code.gs'), code);
writeFileSync(join(out, 'WebApp.gs'), web.slice(0, start) + devGet + web.slice(end));
writeFileSync(join(out, 'DevSetup.gs'), replaceOnce(readFileSync(join(app, 'dev/DevSetup.gs'), 'utf8'), 'MONO_DEV_BUILD_REVISION', revision));
copyFileSync(join(dist, 'Index.html'), join(out, 'Index.html'));
for (const file of ['appsscript.json', 'START-HERE.md']) copyFileSync(join(app, 'dev', file), join(out, file));
copyFileSync(join(app, 'LICENSES/Figtree-OFL.txt'), join(out, 'Figtree-OFL.txt'));
for (const name of ['MONO_1_DEV_RELEASE.md', 'MONO_1_DEV_PARITY.md']) {
  copyFileSync(join(repo, 'docs', name), join(out, name));
}
const included = ['Code.gs', 'WebApp.gs', 'DevSetup.gs', 'Index.html', 'appsscript.json', 'START-HERE.md',
  'Figtree-OFL.txt', 'MONO_1_DEV_RELEASE.md', 'MONO_1_DEV_PARITY.md'];
const hashes = included.map(name => createHash('sha256').update(readFileSync(join(out, name))).digest('hex') + '  ' + name);
writeFileSync(join(out, 'SHA256SUMS.txt'), hashes.join('\n') + '\n');
console.log(out);

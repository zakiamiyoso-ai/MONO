// View-layer checks that need no browser: pure renderers must read state, never invent status text, and keep display rules.
import test from 'node:test'; import assert from 'node:assert/strict';
import { layoutFrom, defaultLayout, syncChip, HOME_WIDGETS } from '../src/view/screens.js';
import { txRow, statusChip } from '../src/view/dom.js';
import { summarize } from '../src/state/syncModel.js';
import { monthly } from '../src/view/charts.js';
import { makeWorld, draft, ready } from './helpers.js';

test('Customize Home layout: unknown ids dropped, new widgets appended, order and hidden state kept', () => {
  const l = layoutFrom({ home: [{ id: 'recent', hidden: true }, { id: 'bogus' }, { id: 'quick' }] });
  assert.equal(l[0].id, 'recent'); assert.equal(l[0].hidden, true); assert.ok(!l.some(x => x.id === 'bogus'));
  assert.equal(l.length, HOME_WIDGETS.length);
  assert.deepEqual(layoutFrom({}).map(x => x.id), defaultLayout().map(x => x.id));
});
test('transaction row metadata order is Bank • Category • Tagging', () => {
  const t = { id: 'x', name: 'Sample', type: 'EXPENSE', idr: 1000, status: 'ACTIVE', row: { category: 'coffee' }, account: { name: 'Sample Main', brand: 'BCA' }, to: null, category: 'Coffee', tags: ['Office'], pending: null };
  const h = txRow(t); const a = h.indexOf('Sample Main'), c = h.indexOf('Coffee'), g = h.indexOf('Office');
  assert.ok(a > 0 && a < c && c < g);
});
test('the sync chip never says "processing" and never claims synced while work is unresolved', async () => {
  const w = await ready(makeWorld()); await w.cmd.createTransaction(draft());
  const st = w.app.get(); const chip = syncChip(st.summary, w.clock.now(), st.checkpoint.value.verifiedAt084);
  assert.ok(!/process/i.test(chip)); assert.ok(!/Synced/.test(chip)); assert.match(chip, /1 saved on this device/);
  for (const m of ['monoSync082', 'monoSyncRecovery086']) w.backend.addFault({ method: m, point: 'after-commit', effect: 'lose', times: 1 });
  const p = w.cmd.syncNow(); await w.clock.advance(50000);
  const mid = w.app.get().summary; assert.equal(mid.level, 'warn'); assert.ok(!/process/i.test(mid.title + mid.detail)); assert.ok(!/Synced/.test(syncChip(mid, w.clock.now(), null)));
  await w.clock.advance(400000); await p;
  const s2 = w.app.get().summary; assert.equal(s2.level, 'warn'); assert.match(s2.title, /uncertain/); assert.ok(!/process/i.test(s2.title + s2.detail));
});
test('refresh with nothing to send is "Refreshing", never "Syncing 0 changes"', () => {
  const s = summarize({ ops: [], active: { kind: 'refresh', opIds: [], soft: false }, health: 'ok', checkpoint: { status: 'ok', verified: true }, now: 0, lastVerifiedAt: 0 });
  assert.equal(s.title, 'Refreshing');
});
test('missing data is not drawn as zero in the monthly chart', () => {
  const h = monthly([{ period: '2026-01', amount: null, budget: null, missing: true }, { period: '2026-02', amount: 0, budget: null, missing: false }], 1);
  assert.match(h, /hatch/); assert.match(h, /zero-tick/);
});
test('status chips come from the status object only', () => assert.equal(statusChip(null), ''));

import { toDraftPayload, newDraft } from '../src/view/form.js';
import { photoOf, coverStyle, setCovers } from '../src/view/covers.js';
import { donut } from '../src/view/charts.js';
import { cells } from '../src/view/motion.js';

test('foreign-currency draft uses the project default rate when the rate field was left unchanged', () => {
  const live = { projects: [{ id: 'trip', currency: 'JPY', fxDefault: 108 }] };
  const d = { ...newDraft({ wallets: [] }, '2026-12-11', {}), project: 'trip', foreignText: '1000', fx: '', type: 'EXPENSE', date: '2026-12-11', account: 'bca', category: 'x' };
  const out = toDraftPayload(d, live); assert.equal(out.idr, 108000); assert.deepEqual(out.foreign, { currency: 'JPY', amount: 1000, fx: 108 });
  assert.equal(toDraftPayload({ ...d, fx: '110' }, live).idr, 110000, 'a typed rate wins over the default');
});
test('cover photos: only image data/https URLs are rendered; anything else is ignored', () => {
  assert.equal(photoOf({ coverPhoto: 'javascript:alert(1)' }), ''); assert.equal(photoOf({ coverPhoto: 'data:text/html;base64,AAAA' }), ''); assert.equal(photoOf({ coverPhoto: "https://x.test/a.jpg')" }), '');
  assert.ok(photoOf({ coverPhoto: 'data:image/png;base64,iVBORw0KGgo=' })); assert.ok(photoOf({ coverPhoto: 'https://example.com/a.jpg' }));
  setCovers({}); assert.match(coverStyle({ id: 'p1', name: 'X', coverPhoto: 'https://example.com/a.jpg' }), /example\.com/); assert.match(coverStyle({ id: 'p2', name: 'Y' }), /linear-gradient/, 'no photo: typography fallback');
});
test('donut: segment lengths cover the ring exactly once and legend mirrors the segments', () => {
  const g = [{ id: 'a', name: 'A', amount: 600, pct: 60 }, { id: 'b', name: 'B', amount: 300, pct: 30 }, { id: 'c', name: 'C', amount: 100, pct: 10 }];
  const r = donut(g, 1000); assert.equal(r.segs.length, 3); assert.equal((r.html.match(/class="dseg"/g) || []).length, 3); assert.equal((r.html.match(/legend-row/g) || []).length, 3);
  assert.equal(Math.round(r.segs.reduce((s, x) => s + x.pct, 0)), 100); assert.match(r.html, /data-total="1000"/);
});
test('stable digit cells wrap every digit and nothing else, and escape markup', () => {
  assert.equal(cells('Rp 12,5'), 'Rp <span class="dc">1</span><span class="dc">2</span>,<span class="dc">5</span>'); assert.equal(cells('<&>'), '&lt;&amp;>');
});

test('Home net allocation equals the savings detail even when cash flow differs', async () => {
  const { home, layoutFrom } = await import('../src/view/screens.js');
  const selectors = await import('../src/state/selectors.js');
  const { rp } = await import('../src/view/dom.js');
  const w = await ready(makeWorld()); const st = w.app.get(); const live = st.proj.live;
  const today = live.today; const period = selectors.currentPeriodOf(today);
  const rows = live.transactions; const headline = selectors.home(live, rows, period, today);
  const detail = selectors.allocation(live, rows, period);
  assert.notEqual(headline.income - headline.expense, detail.net);
  const html = home({ home: headline, ui: { period }, currentPeriod: period, periodOpts: [period],
    live, rows, today, state: st, ops: st.ops, layout: layoutFrom({}) });
  const netCard = html.split('Net allocated')[1]?.split('</button>')[0];
  assert.ok(netCard?.includes(rp(detail.net)));
});

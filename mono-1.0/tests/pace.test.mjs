import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, ready } from './helpers.js';
import { periodSummary } from '../src/shared/ledger.js';
import * as sel from '../src/state/selectors.js';
const proj = w => w.app.get().proj.live;

test('spending pace: budget, remaining and per-day allowance are exact arithmetic; fixed commitments are never flagged', async () => {
  const live = proj(await ready(makeWorld())); const p = sel.spendingPace(live, live.transactions, '2026-12');
  assert.equal(p.available, true); assert.equal(p.daysLeft, p.days - p.elapsed); assert.equal(p.remaining, p.budget - p.spent);
  if (p.remaining > 0) assert.equal(p.perDay, Math.floor(p.remaining / p.daysLeft)); else assert.equal(p.perDay, null, 'no allowance once the budget is used');
  assert.ok(Math.abs(p.elapsedPct - (p.elapsed / p.days) * 100) < 1e-9);
  assert.equal(p.avgDaily, Math.round(periodSummary(live, live.transactions, '2026-12').expense / p.elapsed));
  for (const i of p.items) { assert.equal(i.remaining, i.budget - i.spent); if (i.fixed) assert.equal(i.state, 'fixed'); }
  const lv = { ...live, budgets: [...live.budgets, { category: 'utilities', period: 'DEFAULT', mode: 'amount', value: 1000000 }] }; const q = sel.spendingPace(lv, lv.transactions, '2026-12');
  const u = q.items.find(i => i.id === 'utilities'); assert.ok(u && u.fixed && u.state === 'fixed', 'a category that carries a bill is a fixed commitment and is never flagged');
});
test('spending pace: past and missing periods are not paced', async () => {
  const live = proj(await ready(makeWorld()));
  const past = sel.spendingPace(live, live.transactions, '2026-11'); assert.equal(past.active, false); assert.equal(past.perDay, null); assert.equal(past.state, 'none');
  assert.equal(sel.spendingPace(live, live.transactions, '2026-01').available, false);
});
test('financial pulse: at most four deterministic lines, empty for past periods', async () => {
  const live = proj(await ready(makeWorld())); const f = sel.financialPulse(live, live.transactions, '2026-12');
  assert.ok(f.items.length <= 4); for (const i of f.items) assert.ok(i.text && !/\b(great|should|try)\b/i.test(i.text), 'no motivational copy');
  assert.deepEqual(sel.financialPulse(live, live.transactions, '2026-11').items, []);
  assert.equal(sel.dueDateOf('2026-12', 28), '2026-11-28'); assert.equal(sel.dueDateOf('2026-12', 15), '2026-12-15');
});
test('smart entry: suggestions come from confirmed rows only and never include pending ones', async () => {
  const live = proj(await ready(makeWorld())); const r = live.transactions.find(x => x.type === 'EXPENSE' && x.name && !x.project && !x._pending);
  const s = sel.suggestEntry(live, live.transactions, r.name.toUpperCase()); assert.ok(s); assert.equal(s.name, r.name);
  assert.equal(sel.suggestEntry(live, live.transactions, 'zzzz-no-such'), null); assert.equal(sel.suggestEntry(live, live.transactions, 'a'), null);
  const pend = { ...r, id: 'p1', name: 'Pending only name', _pending: 'q1' }; assert.equal(sel.suggestEntry(live, [...live.transactions, pend], 'Pending only name'), null);
});
test('cash flow: net = income − spending; transfers, card settlement, savings and investing are excluded and shown apart', async () => {
  const live = proj(await ready(makeWorld())); const cf = sel.cashFlow(live, live.transactions, '2026-12', 6);
  assert.equal(cf.list.length, 6); const sm = periodSummary(live, live.transactions, '2026-12');
  assert.equal(cf.sel.income, sm.income); assert.equal(cf.sel.spending, sm.expense); assert.equal(cf.sel.net, sm.income - sm.expense);
  assert.equal(cf.sel.cashSpending + cf.sel.cardSpend, cf.sel.spending, 'card charges are not double counted with card payments');
  assert.ok(cf.sel.transfers > 0 && cf.sel.net !== cf.sel.net + cf.sel.transfers);
  const m = cf.list.filter(x => x.missing); assert.ok(m.length === 0 || m.every(x => x.income === undefined), 'missing periods carry no figures, not zeros');
  const old = sel.cashFlow(live, live.transactions, '2026-03', 6, '2026-03'); assert.ok(old.list.some(x => x.missing), 'months before the data start are missing'); assert.equal(old.diff === null || old.prev !== null, true);
});

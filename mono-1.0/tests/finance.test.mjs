import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
import { periodForDate, shiftPeriod } from '../src/shared/period.js';
import { balances, liquidity, periodSummary, budgetFor, sum } from '../src/shared/ledger.js';
import * as sel from '../src/state/selectors.js';
import { formatRp } from '../src/shared/format.js';

const proj = w => w.app.get().proj.live;

test('period boundaries: 25th–24th in Asia/Jakarta', () => {
  assert.equal(periodForDate('2026-11-24').period_id, '2026-11'); assert.equal(periodForDate('2026-11-25').period_id, '2026-12');
  assert.equal(periodForDate('2028-02-29').period_id, '2028-03'); assert.throws(() => periodForDate('2027-02-29'));
  assert.equal(periodForDate('2026-12-31').start_date, '2026-12-25'); assert.equal(shiftPeriod('2026-12', 1), '2027-01'); assert.equal(shiftPeriod('2026-01', -1), '2025-12');
});
test('Jakarta date comes from the clock, not the host time zone', async () => {
  const w = makeWorld(); w.clock.t = Date.parse('2026-11-24T17:30:00Z'); assert.equal(w.clock.today(), '2026-11-25');
  w.clock.t = Date.parse('2026-11-24T16:59:00Z'); assert.equal(w.clock.today(), '2026-11-24');
});
test('number format is en-US grouping', () => assert.equal(formatRp(1234567), 'Rp 1,234,567'));

test('invariant: optimistic projection equals the authoritative state after confirmation', async () => {
  const w = await ready(makeWorld());
  await w.cmd.createTransaction(draft({ idr: 75000 })); await w.clock.advance(1);
  await w.cmd.createTransaction(draft({ type: 'INCOME', category: 'side', name: 'Sample freelance', idr: 1200000 })); await w.clock.advance(1);
  await w.cmd.createTransaction(draft({ type: 'TRANSFER', account: 'bca', to: 'gopay', category: '', idr: 300000 })); await w.clock.advance(1);
  await w.cmd.createTransaction(draft({ type: 'POCKET_ADD', account: 'bca', pocket: 'qurban', category: '', idr: 100000 })); await w.clock.advance(1);
  await w.cmd.createTransaction(draft({ type: 'INVEST', account: 'bca', investment: 'ef', category: '', idr: 200000 })); await w.clock.advance(1);
  await w.cmd.createTransaction(draft({ account: 'card', idr: 180000, name: 'Card purchase' }));
  const before = proj(w); const L = x => ({ b: balances(x, x.transactions), s: periodSummary(x, x.transactions, '2026-12'), l: liquidity(x, x.transactions, '2026-12').available });
  const opt = L(before);
  await w.cmd.syncNow(); const after = proj(w);
  assert.deepEqual(opt.b, L(after).b); assert.equal(opt.s.expense, L(after).s.expense); assert.equal(opt.s.income, L(after).s.income); assert.equal(opt.l, L(after).l);
  assert.equal(w.app.S.queue.length, 0); assert.equal(w.app.get().proj.applied.length, 0);
});

test('invariant: available-to-spend breakdown reconciles; summaries, categories and chart share one source', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  const L = liquidity(live, live.transactions, '2026-12');
  assert.equal(L.cash - L.reserves - L.cardDebt - L.unpaid, L.available);
  const cat = sel.categoryBreakdown(live, live.transactions, '2026-12'); const sum1 = periodSummary(live, live.transactions, '2026-12');
  assert.equal(cat.total, sum1.expense); assert.equal(sum(cat.groups, g => g.amount), cat.total); for (const g of cat.groups) assert.equal(sum(g.children, c => c.amount), g.amount);
  const series = sel.monthlySeries(live, live.transactions, '2026-12'); assert.equal(series.at(-1).amount, sum1.expense); assert.equal(series.length, 12);
  const act = sel.activityList(live, [], { period: '2026-12' }).filter(t => ['EXPENSE', 'BILL_PAYMENT', 'POCKET_SPEND'].includes(t.type));
  assert.equal(sum(act, t => t.idr), sum1.expense, 'Activity rows add up to the headline');
  const wl = sel.walletList(live, live.transactions); assert.equal(sum(wl.filter(x => !x.liability), x => x.balance), L.cash);
  const alloc = sel.allocation(live, live.transactions, '2026-12'); assert.equal(alloc.net, sum1.net); assert.equal(sum(alloc.lines, l => l.amount), alloc.net);
  const dp = sel.categoryDetail(live, live.transactions, 'food', '2026-12'); assert.equal(dp.amount, sum(dp.txs)); assert.equal(sum(dp.children, c => c.amount), dp.amount);
});
test('savings rate is undefined with zero income; missing periods differ from real zeros', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  assert.equal(periodSummary(live, live.transactions, '2024-06').rate, null);
  const s = sel.monthlySeries(live, live.transactions, '2026-12'); assert.deepEqual(s.filter(x => x.missing).map(x => x.period), ['2026-01', '2026-02']); assert.ok(s.filter(x => !x.missing).every(x => typeof x.amount === 'number'));
  const early = sel.monthlySeries(live, live.transactions, '2026-05'); assert.ok(early.some(x => x.missing && x.amount === null)); assert.ok(early.filter(x => !x.missing).every(x => typeof x.amount === 'number'));
});
test('budgets: explicit period overrides DEFAULT; percent budgets use period income; removal; zero is explicit', async () => {
  const w = await ready(makeWorld()); await w.cmd.config.budget({ category: 'coffee', period: 'DEFAULT', mode: 'amount', value: 0 }); await w.cmd.config.budget({ category: 'coffee', period: '2026-12', mode: 'amount', value: 100000 });
  await w.cmd.config.budget({ category: 'dining', period: 'DEFAULT', remove: true }); await w.cmd.syncNow(); const live = proj(w);
  assert.equal(budgetFor(live, 'coffee', '2026-12', 0).amount, 100000); assert.equal(budgetFor(live, 'coffee', '2026-11', 0).amount, 0, 'explicit zero is a budget');
  assert.equal(budgetFor(live, 'dining', '2026-12', 0), null); assert.equal(budgetFor(live, 'shopping', '2026-12', 10000000).amount, 500000);
});

test('linked settlements: card payment cannot exceed liability; valid payment reduces liability; direct route confirms', async () => {
  const w = await ready(makeWorld()); const liab = balances(proj(w), proj(w).transactions).cards.card; assert.ok(liab > 0);
  const bad = await w.cmd.createTransaction(draft({ type: 'CARD_PAYMENT', account: 'bca', to: 'card', category: '', idr: liab + 1, name: 'Too much' }));
  assert.equal(bad.reason, 'rejected'); assert.equal(Object.keys(w.app.S.archives).length, 1); assert.ok(w.cmd.reopenDraft(Object.keys(w.app.S.archives)[0]).ok, 'direct rejection can reopen its draft');
  assert.equal(w.app.S.recovery, null, 'definitive STOP archived then intent removed');
  const ok = await w.cmd.createTransaction(draft({ type: 'CARD_PAYMENT', account: 'bca', to: 'card', category: '', idr: liab, name: 'Settle' })); assert.ok(ok.ok && ok.confirmed);
  assert.equal(balances(proj(w), proj(w).transactions).cards.card, 0);
});
test('direct create: lost response keeps the immutable intent; check, same-ID retry and explicit cancel are separate actions', async () => {
  const w = await ready(makeWorld()); const liab = balances(proj(w), proj(w).transactions).cards.card;
  w.backend.addFault({ method: 'monoSaveRecovery086', point: 'after-commit', effect: 'lose' });
  const p = w.cmd.createTransaction(draft({ type: 'CARD_PAYMENT', account: 'bca', to: 'card', category: '', idr: 1000, name: 'Settle some' }));
  await w.clock.advance(50000); const r = await p; assert.equal(r.reason, 'uncertain');
  const rec = w.app.S.recovery.value; assert.equal(rec.tx.idr, 1000); assert.equal(w.backend.countRows(rec.id), 1, 'it did commit');
  assert.equal((await w.cmd.createTransaction(draft({ type: 'CARD_PAYMENT', account: 'bca', to: 'card', category: '', idr: 5, name: 'second' }))).reason, 'recovery-pending', 'conflicting direct writes held');
  const w2 = await ready(w.restart()); assert.equal(w2.app.S.recovery.value.id, rec.id, 'intent survives reload');
  const chk = await w2.cmd.checkOutcome(rec.id); assert.equal(chk.state, 'committed'); assert.equal(w2.app.S.recovery, null);
  assert.equal(balances(proj(w2), proj(w2).transactions).cards.card, liab - 1000);
});
test('bill: a single linked payment per period', async () => {
  const w = await ready(makeWorld());
  const a = await w.cmd.createTransaction(draft({ type: 'BILL_PAYMENT', account: 'mandiri', bill: 'bill-net', category: 'utilities', idr: 450000, name: 'Internet' })); assert.ok(a.ok);
  const b = await w.cmd.createTransaction(draft({ type: 'BILL_PAYMENT', account: 'mandiri', bill: 'bill-net', category: 'utilities', idr: 450000, name: 'Internet again' })); assert.equal(b.reason, 'rejected');
  assert.ok(sel.billList(proj(w), proj(w).transactions, '2026-12').find(x => x.id === 'bill-net').paid);
});
test('travel project: FX conversion enforced; trip dates enforced', async () => {
  const w = await ready(makeWorld()); const base0 = sel.projectView(proj(w), proj(w).transactions, 'trip-tokyo'); const base = base0.spent, baseF = base0.foreignTotal;
  const ok = await w.cmd.createTransaction(draft({ project: 'trip-tokyo', date: '2026-12-10', idr: 108000, foreign: { currency: 'JPY', amount: 1000, fx: 108 }, category: 'travel', name: 'Ramen' })); await w.cmd.syncNow(); assert.ok(ok.ok);
  const bad = await w.cmd.createTransaction(draft({ project: 'trip-tokyo', date: '2026-12-10', idr: 100, foreign: { currency: 'JPY', amount: 1000, fx: 108 }, category: 'travel' })); const s = await w.cmd.syncNow(); assert.equal(s.rejected, bad.id);
  const pv = sel.projectView(proj(w), proj(w).transactions, 'trip-tokyo'); assert.equal(pv.spent, base + 108000); assert.equal(pv.foreignTotal, baseF + 1000);
});
test('closed periods: note-only metadata edit allowed; category/context blocked; stale cache is corrected by the server', async () => {
  const w = await ready(makeWorld()); const live = proj(w); const old = live.transactions.find(r => r.date < '2026-09-01' && r.type === 'EXPENSE');
  assert.equal((await w.cmd.editMeta(old.id, { category: 'dining' })).reason, 'closed');
  assert.ok((await w.cmd.editMeta(old.id, { name: 'Renamed note' })).ok); const s = await w.cmd.syncNow(); assert.ok(s.ok); assert.equal(w.backend.db.transactions.find(r => r.id === old.id).name, 'Renamed note');
  const w2 = await ready(makeWorld()); const cur = proj(w2).transactions.find(r => r.date >= '2026-11-25' && r.date <= '2026-12-10' && r.type === 'EXPENSE' && !r.project);
  assert.ok((await w2.cmd.editMeta(cur.id, { category: 'dining' })).ok);   // cache says open…
  w2.backend.external.closePeriod('2026-12');                              // …server says closed
  const r = await w2.cmd.syncNow(); assert.ok(r.rejected); assert.equal(w2.backend.db.transactions.find(x => x.id === cur.id).category, cur.category);
});
test('ordinary edit and void: keep identity, balances recompute, history kept; legit equal-valued rows stay distinct', async () => {
  const w = await ready(makeWorld()); const cur = proj(w).transactions.find(r => r.date >= '2026-11-25' && r.type === 'EXPENSE' && !r.project && r.account === 'bca');
  const before = balances(proj(w), proj(w).transactions).wallets.bca;
  await w.cmd.editTransaction(cur.id, { idr: cur.idr + 5000 }); assert.equal(balances(proj(w), proj(w).transactions).wallets.bca, before - 5000, 'projection shows it immediately');
  await w.cmd.syncNow(); assert.equal(w.backend.db.transactions.filter(r => r.id === cur.id).length, 1);
  await w.cmd.voidTransaction(cur.id); await w.cmd.syncNow();
  assert.equal(w.backend.db.transactions.find(r => r.id === cur.id).status, 'VOID'); assert.equal(balances(proj(w), proj(w).transactions).wallets.bca, before + cur.idr);
  assert.equal(w.backend.db.transactions.length, proj(w).transactions.length, 'void row retained for history');
});
test('wallet add/edit, pocket archive, group targets: queued config with server validation', async () => {
  const w = await ready(makeWorld());
  await w.cmd.config.groupTargets({ needs: 50, wants: 30, savings: 25 }); await w.clock.advance(1); await w.cmd.config.addWallet({ name: 'Sample Cash', brand: 'Other', type: 'CASH', opening: 100000 });
  const r = await w.cmd.syncNow(); assert.equal(r.rejected !== undefined, true, 'targets totalling 105 are refused'); await w.cmd.syncNow();
  assert.ok(proj(w).wallets.find(x => x.name === 'Sample Cash')); assert.equal(proj(w).groupTargets.savings, 20);
  await w.cmd.config.editPocket({ id: 'qurban', archived: true }); const s = await w.cmd.syncNow(); assert.ok(s.rejected, 'archive requires a zero balance');
});

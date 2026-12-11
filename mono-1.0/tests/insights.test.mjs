import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, ready } from './helpers.js';
import { periodSummary } from '../src/shared/ledger.js';
import * as sel from '../src/state/selectors.js';
const proj = w => w.app.get().proj.live;

test('daily series reconciles with the period summary and stops at today', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  for (const mode of ['expense', 'income']) {
    const s = sel.dailySeries(live, live.transactions, '2026-12', mode); const sm = periodSummary(live, live.transactions, '2026-12');
    assert.equal(s.total, mode === 'income' ? sm.income : sm.expense, mode);
    assert.equal(s.days, 30); assert.equal(s.elapsed, 17); assert.equal(s.todayIdx, 16);
    assert.ok(s.points.slice(0, 17).every(p => typeof p.cum === 'number')); assert.ok(s.points.slice(17).every(p => p.cum === null && p.future), 'future days are null, never zero');
    for (let i = 1; i < 17; i++) assert.ok(s.points[i].cum >= s.points[i - 1].cum, 'cumulative is monotonic');
  }
});
test('previous period aligns by elapsed day; pct is null when previous is zero/unavailable', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  const cur = sel.dailySeries(live, live.transactions, '2026-12', 'expense'); const prev = sel.dailySeries(live, live.transactions, '2026-11', 'expense', false);
  assert.equal(cur.points[5].prev, prev.points[5].cum); assert.equal(cur.hasPrev, true);
  const c = sel.dayCompare(cur, 5); assert.equal(c.diff, c.cum - c.prev); assert.ok(Math.abs(c.pct - (c.diff / c.prev) * 100) < 1e-9);
  const first = sel.dailySeries(live, live.transactions, '2026-03', 'expense'); assert.equal(first.hasPrev, false, 'no data before the first period'); assert.equal(sel.dayCompare(first, 3).pct, null);
  assert.equal(sel.dayCompare(cur, 25), null, 'a future day has no comparison');
});
test('historical periods have no future shading; missing is distinct from zero; period lengths follow the 25th-24th cycle', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  const past = sel.dailySeries(live, live.transactions, '2026-10', 'expense'); assert.equal(past.active, false); assert.ok(past.points.every(p => !p.future && typeof p.cum === 'number'));
  const miss = sel.dailySeries(live, live.transactions, '2026-01', 'expense'); assert.equal(miss.missing, true); assert.equal(miss.total, null); assert.ok(miss.points.every(p => p.cum === null));
  assert.equal(sel.dailySeries(live, live.transactions, '2028-03', 'expense', false).days, 29, 'leap February is inside the 25 Feb - 24 Mar period');
  assert.equal(sel.dailySeries(live, live.transactions, '2027-03', 'expense', false).days, 28);
});
test('income mode counts only INCOME rows; category series supports both modes', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  const inc = sel.incomeByCategory(live, live.transactions, '2026-12'); assert.equal(inc.total, periodSummary(live, live.transactions, '2026-12').income);
  const ms = sel.monthlySeries(live, live.transactions, '2026-12', 'salary', 'income'); assert.equal(ms.length, 12); assert.ok(ms.filter(m => !m.missing).every(m => m.amount === 8500000));
  assert.ok(ms.find(m => m.period === '2026-01').missing); assert.equal(ms.at(-1).future, false);
  const d = sel.categoryDetail(live, live.transactions, 'salary', '2026-12', 'income'); assert.equal(d.amount, 8500000); assert.equal(d.budget, null);
});
test('calendar view marks future, no-data and intensity', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  const c = sel.calendarView(live, live.transactions, '2026-12'); assert.equal(c.days.length, 30); assert.ok(c.days.slice(17).every(d => d.future)); assert.ok(c.days.some(d => d.level === 4));
  assert.ok(sel.calendarView(live, live.transactions, '2026-01').days.every(d => d.nodata));
});
test('Trip Mode picks the active, else the next upcoming, else a recent completed project; states are date-derived', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  assert.equal(sel.featuredProject(live, '2026-12-11').id, 'trip-tokyo');
  assert.equal(sel.featuredProject(live, '2026-12-20').id, 'trip-hokkaido', 'after Tokyo ends the upcoming trip is discoverable');
  assert.equal(sel.featuredProject({ ...live, projects: live.projects.filter(p => p.id === 'trip-bali') }, '2026-10-20').id, 'trip-bali');
  const t = sel.tripState(live, live.transactions, 'trip-tokyo'); assert.equal(t.state, 'during'); assert.equal(t.day, 4); assert.equal(t.days, 11);
  assert.equal(t.spent, t.rows.reduce((a, r) => a + r.idr, 0)); assert.equal(t.foreign.currency, 'JPY'); assert.deepEqual(t.foreign.rates, [108]);
  const h = sel.tripState(live, live.transactions, 'trip-hokkaido'); assert.equal(h.state, 'before'); assert.equal(h.daysToGo, 63); assert.equal(h.preSpent, 7700000);
  const b = sel.tripState(live, live.transactions, 'trip-bali'); assert.equal(b.state, 'after'); assert.equal(b.spent, 3780000); assert.equal(b.over, false);
});
test('investment journey: recorded points only, capital steps with contributions, gain is not annualised', async () => {
  const w = await ready(makeWorld()); const live = proj(w); const j = sel.investmentJourney(live, live.transactions, 'ef');
  assert.ok(j.vals.length >= 3); assert.equal(j.capital, j.contribs.at(-1).cum); assert.ok(j.contribs.every((c, i) => i === 0 || c.cum > j.contribs[i - 1].cum));
  assert.ok(j.vals.every(v => v.diff === v.value - v.capital)); assert.equal(j.value, j.vals.at(-1).value + j.afterLast); assert.ok(!('annualised' in j) && !('irr' in j));
  assert.ok(j.vals.at(-1).at <= live.today);
});
test('activity filters by context and project without mixing personal and project records', async () => {
  const w = await ready(makeWorld()); const live = proj(w);
  const all = sel.activityList(live, [], { period: '2026-12' }).length;
  const personal = sel.activityList(live, [], { period: '2026-12', project: '__none' }); const trip = sel.activityList(live, [], { period: '2026-12', project: 'trip-tokyo' });
  assert.ok(personal.every(t => !t.row.project) && trip.every(t => t.row.project === 'trip-tokyo') && trip.length === 11);
  assert.equal(personal.length + sel.activityList(live, [], { period: '2026-12', project: 'trip-hokkaido' }).length + trip.length, all);
  assert.ok(sel.activityList(live, [], { context: 'family' }).every(t => t.row.contexts.includes('family')));
});

test('monthly chart only uses a default budget for the actual current period', () => {
  const live = { today: '2026-12-05', categories: [{ id: 'food', type: 'EXPENSE' }],
    budgets: [{ category: 'food', period: 'DEFAULT', value: 9000 }, { category: 'food', period: '2026-10', value: 5000 }] };
  const rows = [{ id: 'r', date: '2026-09-25', type: 'EXPENSE', category: 'food', idr: 1000 }];
  const series = sel.monthlySeries(live, rows, '2026-12', 'food');
  assert.equal(series.find(x => x.period === '2026-10').budget, 5000);
  assert.equal(series.find(x => x.period === '2026-11').budget, null);
  assert.equal(series.find(x => x.period === '2026-12').budget, 9000);
});

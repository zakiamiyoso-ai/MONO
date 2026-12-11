// State layer · read-only selectors over the projection. Every number the View shows comes from here, so summaries,
// charts, histories and breakdowns reconcile by construction (they all sum the same effective rows).
import { balances, liquidity, periodRows, periodSummary, budgetFor, sum, active } from '../shared/ledger.js';
import { SPENDING_TYPES } from '../shared/effects.js';
import { shiftPeriod, periodDayInfo } from '../shared/period.js';

export const catName = (live, id) => live.categories.find(c => c.id === id)?.name || '';
export const catPath = (live, id) => { const c = live.categories.find(x => x.id === id); if (!c) return ''; const par = c.parent ? live.categories.find(x => x.id === c.parent) : null; return par ? `${par.name} / ${c.name}` : c.name; };
export const walletOf = (live, id) => live.wallets.find(w => w.id === id);
export const ctxName = (live, id) => live.contexts.find(c => c.id === id)?.name || id;
const topOf = (live, id) => { const c = live.categories.find(x => x.id === id); return c && c.parent ? live.categories.find(x => x.id === c.parent) || c : c; };

export function walletList(live, rows) {
  const b = balances(live, rows);
  return live.wallets.filter(w => !w.archived).map(w => ({ ...w, balance: w.type === 'CARD' ? b.cards[w.id] || 0 : b.wallets[w.id] || 0, liability: w.type === 'CARD' }));
}

export function home(live, rows, period, today) {
  const s = periodSummary(live, rows, period);
  const current = shiftPeriod(live.currentPeriod || period, 0);
  const liq = liquidity(live, rows, today ? currentPeriodOf(today) : period);
  return { ...s, liquidity: liq, day: periodDayInfo(period, today || live.today) };
}
export const currentPeriodOf = iso => { const [y, m, d] = iso.split('-').map(Number); const end = new Date(Date.UTC(y, m - 1 + (d >= 25 ? 1 : 0), 24)); return end.toISOString().slice(0, 7); };

// Row presentation: "Bank • Category • Tagging" order is preserved by the view from these fields.
export function txView(live, row, opsByPending) {
  const acct = walletOf(live, row.account); const to = row.to ? walletOf(live, row.to) : null;
  const op = row._pending ? opsByPending.get(row._pending) : null;
  return { id: row.id, row, name: row.name || (row.type === 'TRANSFER' ? 'Transfer' : row.type), date: row.date, type: row.type, idr: row.idr, status: row.status || 'ACTIVE', account: acct, to, category: catPath(live, row.category), tags: (row.contexts || []).map(c => ctxName(live, c)), pending: op ? op.status : null, pendingId: row._pending || null };
}
export function activityList(live, ops, { period, account, type, category, query, limit, context, project } = {}) {
  const map = new Map(ops.filter(o => o.source === 'queue').map(o => [o.id, o]));
  let rows = live.transactions.filter(r => (r.status || 'ACTIVE') === 'ACTIVE' || r._pending);
  if (period) rows = periodRows(rows, period).concat(rows.filter(r => r._pending && !periodRows([r], period).length && false));
  if (account) rows = rows.filter(r => r.account === account || r.to === account);
  if (type) rows = rows.filter(r => r.type === type);
  if (category) rows = rows.filter(r => r.category === category || live.categories.find(c => c.id === r.category)?.parent === category);
  if (context) rows = rows.filter(r => (r.contexts || []).includes(context));
  if (project) rows = project === '__none' ? rows.filter(r => !r.project) : rows.filter(r => r.project === project);
  if (query) { const q = query.toLowerCase(); rows = rows.filter(r => `${r.name} ${catName(live, r.category)}`.toLowerCase().includes(q)); }
  rows = [...rows].sort((a, b) => (a.date === b.date ? b.recordedAt - a.recordedAt : a.date < b.date ? 1 : -1));
  if (limit) rows = rows.slice(0, limit);
  return rows.map(r => txView(live, r, map));
}

export function categoryBreakdown(live, rows, period) {
  const sp = periodSummary(live, rows, period).expenseRows;
  const total = sum(sp);
  const groups = new Map();
  for (const r of sp) {
    const top = topOf(live, r.category); const key = top ? top.id : 'uncategorized';
    const g = groups.get(key) || { id: key, name: top ? top.name : 'Uncategorized', amount: 0, children: new Map() };
    g.amount += r.idr;
    const sub = live.categories.find(c => c.id === r.category);
    const ck = sub ? sub.id : 'uncategorized'; const c = g.children.get(ck) || { id: ck, name: sub ? sub.name : 'Uncategorized', amount: 0, count: 0 };
    c.amount += r.idr; c.count += 1; g.children.set(ck, c); groups.set(key, g);
  }
  const list = [...groups.values()].map(g => ({ ...g, children: [...g.children.values()].sort((a, b) => b.amount - a.amount), pct: total ? (g.amount / total) * 100 : 0 })).sort((a, b) => b.amount - a.amount);
  return { total, groups: list };
}

// 12 financial periods ending at `endPeriod`. null = missing (no data exists for that period), 0 = a real zero.
// Recurring defaults carry no historical effective date in Sheets.
function chartBudget(live, category, period, income) {
  if (period !== periodOfDate(live.today) && !live.budgets.some(b => b.category === category && b.period === period)) return null;
  return budgetFor(live, category, period, income);
}
export function monthlySeries(live, rows, endPeriod, categoryId, mode = 'expense') {
  const all = active(rows); const first = all.reduce((m, r) => (m === null || r.date < m ? r.date : m), null);
  const firstPeriod = first ? periodOfDate(first) : null;
  const out = [];
  for (let i = 11; i >= 0; i--) {
    const period = shiftPeriod(endPeriod, -i);
    const future = period > periodOfDate(live.today); const missing = !firstPeriod || period < firstPeriod || future;
    const s = periodSummary(live, rows, period);
    let amount = mode === 'income' ? s.income : s.expense; let budget = null;
    if (mode === 'income') {
      if (categoryId) { const ids = new Set([categoryId, ...live.categories.filter(c => c.parent === categoryId).map(c => c.id)]); amount = sum(periodRows(rows, period).filter(r => r.type === 'INCOME' && ids.has(r.category))); }
    } else if (categoryId) {
      const ids = new Set([categoryId, ...live.categories.filter(c => c.parent === categoryId).map(c => c.id)]);
      amount = sum(s.expenseRows.filter(r => ids.has(r.category)));
      const b = chartBudget(live, categoryId, period, s.income); budget = b ? b.amount : null;
    } else {
      const bs = live.categories.filter(c => !c.parent && c.type === 'EXPENSE').map(c => chartBudget(live, c.id, period, s.income)).filter(Boolean);
      const leafBs = live.categories.filter(c => c.parent).map(c => chartBudget(live, c.id, period, s.income)).filter(Boolean);
      const all2 = bs.concat(leafBs); budget = all2.length ? sum(all2, b => b.amount) : null;
    }
    out.push({ period, future, amount: missing ? null : amount, budget, missing, over: budget != null && !missing && amount > budget, income: s.income });
  }
  return out;
}
const periodOfDate = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + (d >= 25 ? 1 : 0), 24)).toISOString().slice(0, 7); };

export function categoryDetail(live, rows, categoryId, period, mode = 'expense') {
  const cat = live.categories.find(c => c.id === categoryId); if (!cat) return null;
  const s = periodSummary(live, rows, period);
  const ids = new Set([categoryId, ...live.categories.filter(c => c.parent === categoryId).map(c => c.id)]);
  const base = mode === 'income' ? periodRows(rows, period).filter(r => r.type === 'INCOME') : s.expenseRows;
  const txs = base.filter(r => ids.has(r.category)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const amount = sum(txs); const budget = mode === 'income' ? null : chartBudget(live, categoryId, period, s.income);
  const sources = [...txs.reduce((m, r) => m.set(r.name || 'Unnamed', (m.get(r.name || 'Unnamed') || 0) + r.idr), new Map())].map(([name, amt]) => ({ name, amount: amt })).sort((a, b) => b.amount - a.amount);
  const di = periodDayInfo(period, live.today);
  return { mode, sources, category: cat, amount, txs, budget, paceFraction: di.fraction, over: !!budget && amount > budget.amount, pctOfBudget: budget && budget.amount ? (amount / budget.amount) * 100 : null, children: live.categories.filter(c => c.parent === categoryId).map(c => ({ id: c.id, name: c.name, amount: sum(txs.filter(r => r.category === c.id)) })) };
}

export function incomeView(live, rows, period) {
  const s = periodSummary(live, rows, period);
  const pr = periodRows(rows, period).filter(r => r.type === 'INCOME');
  const by = new Map(); for (const r of pr) { const k = r.category || 'uncategorized'; by.set(k, (by.get(k) || 0) + r.idr); }
  return { total: s.income, sources: [...by].map(([id, amount]) => ({ id, name: id === 'uncategorized' ? 'Uncategorized' : catName(live, id), amount })).sort((a, b) => b.amount - a.amount), trend: Array.from({ length: 6 }, (_, i) => { const p = shiftPeriod(period, i - 5); return { period: p, amount: periodSummary(live, rows, p).income }; }) };
}
export function contextView(live, rows, period) {
  const s = periodSummary(live, rows, period); const list = live.contexts.filter(c => !c.archived).map(c => { const rs = s.expenseRows.filter(r => (r.contexts || []).includes(c.id)); return { id: c.id, name: c.name, amount: sum(rs), count: rs.length }; });
  const tagged = s.expenseRows.filter(r => (r.contexts || []).length); const additive = sum(list, x => x.amount); const unique = sum(tagged);
  return { list, overlap: additive > unique, additive, unique, note: additive > unique ? 'A transaction with several contexts is counted in each, so these rows do not add up to total spending.' : '' };
}
export function allocation(live, rows, period) {
  const pr = periodRows(rows, period);
  const add = sum(pr.filter(r => r.type === 'POCKET_ADD')), rel = sum(pr.filter(r => r.type === 'POCKET_RELEASE')), inv = sum(pr.filter(r => r.type === 'INVEST'));
  const s = periodSummary(live, rows, period);
  return { pocketAdd: add, pocketRelease: rel, invest: inv, net: add - rel + inv, income: s.income, rate: s.rate, lines: [{ label: 'Added to pockets', amount: add }, { label: 'Released from pockets', amount: -rel }, { label: 'Invested', amount: inv }] };
}
export function pocketList(live, rows) { const b = balances(live, rows); return live.pockets.filter(p => !p.archived).map(p => ({ ...p, balance: b.pockets[p.id] || 0, pct: p.target ? Math.min(100, ((b.pockets[p.id] || 0) / p.target) * 100) : 0 })); }
export function investmentList(live, rows) { const b = balances(live, rows); return live.investments.map(i => ({ ...i, ...b.investments[i.id] })); }
export function billList(live, rows, period) { const paid = new Set(periodRows(rows, period).filter(r => r.type === 'BILL_PAYMENT').map(r => r.bill)); return live.bills.map(b => ({ ...b, paid: live.paidBills ? !!live.paidBills[b.id + '|' + period] : paid.has(b.id) })); }
export function projectView(live, rows, id) {
  const pr = live.projects.find(p => p.id === id); if (!pr) return null;
  const rs = active(rows).filter(r => r.project === id); const spent = sum(rs);
  const days = Math.max(1, Math.round((Date.parse(pr.end) - Date.parse(pr.start)) / 864e5) + 1);
  const elapsed = Math.max(1, Math.min(days, Math.round((Date.parse(live.today) - Date.parse(pr.start)) / 864e5) + 1));
  const foreign = sum(rs, r => r.foreign ? r.foreign.amount : 0);
  return { ...pr, rows: rs, spent, remaining: pr.budget - spent, days, elapsed, daily: pr.budget / days, avgPerDay: spent / elapsed, foreignTotal: foreign };
}
export function periodOptions(live, rows) {
  const first = active(rows).reduce((m, r) => (m === null || r.date < m ? r.date : m), live.today);
  const start = periodOfDate(first); const end = periodOfDate(live.today); const out = [];
  for (let p = end; p >= start; p = shiftPeriod(p, -1)) out.push(p);
  return out;
}
export { SPENDING_TYPES };


// ---- Daily cumulative series (Insights 2.0). Pure function of the projection: no illustrative arrays. ----
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const periodStart = p => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 25)).toISOString().slice(0, 10); };
function dayTotals(live, rows, period, mode) {
  const di = periodDayInfo(period, live.today); const start = periodStart(period);
  const pr = periodRows(rows, period).filter(r => !(r.flags && r.flags.budgetOnly));
  const src = mode === 'income' ? pr.filter(r => r.type === 'INCOME') : pr.filter(r => SPENDING_TYPES.has(r.type));
  const days = Array.from({ length: di.days }, (_, i) => ({ i, date: addDays(start, i), amount: 0, count: 0, pending: 0 }));
  for (const r of src) { const d = days[Math.round((Date.parse(`${r.date}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 864e5)]; if (!d) continue; d.amount += r.idr; d.count += 1; if (r._pending) d.pending += 1; }
  return { di, days, src };
}
function firstDataDate(rows) { return active(rows).reduce((m, r) => (m === null || r.date < m ? r.date : m), null); }

// mode: 'expense' | 'income'. Actual series stops at today for the current period (future days are null, never zero).
// Previous series is aligned by elapsed financial-period day (day index), and is null where the previous period is shorter/missing.
export function dailySeries(live, rows, period, mode = 'expense', withPrev = true) {
  const { di, days } = dayTotals(live, rows, period, mode); const first = firstDataDate(rows);
  const missing = !first || addDays(periodStart(period), di.days - 1) < first;
  let cum = 0; const todayIdx = di.active ? di.elapsed - 1 : (di.elapsed === 0 ? -1 : di.days - 1);
  const points = days.map(d => { const future = d.date > live.today; if (!future) cum += d.amount; return { ...d, future, cum: future || missing ? null : cum }; });
  let prev = null;
  if (withPrev) { const pp = shiftPeriod(period, -1); const ps = dailySeries(live, rows, pp, mode, false); prev = ps.missing ? null : ps; }
  points.forEach(p => { p.prev = prev && p.i < prev.points.length ? prev.points[p.i].cum : null; p.prevAmount = prev && p.i < prev.points.length ? prev.points[p.i].amount : null; });
  const s = periodSummary(live, rows, period); let budget = null;
  if (mode === 'expense') { const all = live.categories.filter(c => c.type === 'EXPENSE').map(c => budgetFor(live, c.id, period, s.income)).filter(Boolean); const tops = live.categories.filter(c => !c.parent && c.type === 'EXPENSE'); budget = all.length ? sum(all, b => b.amount) : null; void tops; }
  return { period, mode, days: di.days, elapsed: di.elapsed, active: di.active, todayIdx, missing, points, total: missing ? null : cum, budget, income: s.income, prevTotal: prev ? prev.total : null, hasPrev: !!prev, startDate: points[0].date, endDate: points.at(-1).date };
}
// Comparison at one elapsed day. pct is null whenever the previous amount is zero or unavailable.
export function dayCompare(series, idx) {
  const p = series.points[idx]; if (!p || p.cum == null) return null;
  const prev = p.prev; const diff = prev == null ? null : p.cum - prev; const pct = prev ? (diff / prev) * 100 : null;
  return { index: idx, date: p.date, cum: p.cum, day: p.amount, count: p.count, pending: p.pending, prev, diff, pct, budgetUse: series.budget ? (p.cum / series.budget) * 100 : null };
}
export function calendarView(live, rows, period, mode = 'expense') {
  const { days } = dayTotals(live, rows, period, mode); const max = Math.max(0, ...days.map(d => d.amount)); const first = firstDataDate(rows);
  return { period, mode, max, days: days.map(d => ({ ...d, future: d.date > live.today, nodata: !first || d.date < first, level: max && d.amount ? Math.max(1, Math.ceil((d.amount / max) * 4)) : 0 })), startDow: new Date(Date.parse(`${days[0].date}T00:00:00Z`)).getUTCDay() };
}
export function incomeByCategory(live, rows, period) {
  const pr = periodRows(rows, period).filter(r => r.type === 'INCOME'); const total = sum(pr); const by = new Map();
  for (const r of pr) { const top = topOf(live, r.category); const k = top ? top.id : 'uncategorized'; const g = by.get(k) || { id: k, name: top ? top.name : 'Uncategorized', amount: 0, count: 0, children: [] }; g.amount += r.idr; g.count += 1; by.set(k, g); }
  return { total, groups: [...by.values()].map(g => ({ ...g, pct: total ? (g.amount / total) * 100 : 0 })).sort((a, b) => b.amount - a.amount) };
}

// ---- Trip Mode: project state by date (before / during / after). Historical rows keep their own stored rate; nothing is re-priced. ----
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);
export function featuredProject(live, today) {
  const ps = live.projects.filter(p => p.status === 'ACTIVE' && !p.archived);
  const during = ps.filter(p => p.start <= today && p.end >= today).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  if (during) return during;
  const next = ps.filter(p => p.start > today).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  if (next) return next;
  return ps.filter(p => p.end < today && dayDiff(today, p.end) <= 45).sort((a, b) => (a.end < b.end ? 1 : -1))[0] || null;
}
export function tripState(live, rows, id) {
  const pr = live.projects.find(p => p.id === id); if (!pr) return null;
  const rs = active(rows).filter(r => r.project === id); const today = live.today;
  const days = dayDiff(pr.end, pr.start) + 1; const state = today < pr.start ? 'before' : today > pr.end ? 'after' : 'during';
  const spent = sum(rs); const pre = sum(rs.filter(r => r.date < pr.start)); const todaySpent = sum(rs.filter(r => r.date === today));
  const day = state === 'during' ? dayDiff(today, pr.start) + 1 : state === 'after' ? days : 0; const left = state === 'during' ? days - day + 1 : days;
  const remaining = pr.budget - spent;
  const daily = Array.from({ length: days }, (_, i) => { const d = new Date(Date.parse(`${pr.start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10); return { date: d, amount: sum(rs.filter(r => r.date === d)), future: d > today }; });
  const byCat = new Map(); for (const r of rs) { const top = topOf(live, r.category); const k = top ? top.id : 'uncategorized'; const g = byCat.get(k) || { id: k, name: top ? top.name : 'Uncategorized', amount: 0 }; g.amount += r.idr; byCat.set(k, g); }
  const foreign = pr.currency !== 'IDR' ? { currency: pr.currency, total: sum(rs, r => (r.foreign ? r.foreign.amount : 0)), count: rs.filter(r => r.foreign).length, rates: [...new Set(rs.filter(r => r.foreign).map(r => r.foreign.fx))] } : null;
  return { project: pr, state, days, day, daysToGo: state === 'before' ? dayDiff(pr.start, today) : 0, spent, preSpent: pre, todaySpent, remaining, over: spent > pr.budget, util: pr.budget ? (spent / pr.budget) * 100 : 0, allowance: state === 'during' ? Math.max(0, remaining) / Math.max(1, left) : state === 'before' ? pr.budget / days : null, plannedAllowance: pr.budget / days, rows: rs, daily, categories: [...byCat.values()].sort((a, b) => b.amount - a.amount), foreign };
}

// ---- Investment Journey: recorded contributions (cumulative) and recorded valuations only. No interpolated prices, no annualised return. ----
export function investmentJourney(live, rows, id) {
  const inv = live.investments.find(i => i.id === id); if (!inv) return null;
  const cs = active(rows).filter(r => r.type === 'INVEST' && r.investment === id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let cum = 0; const contribs = cs.map(r => ({ date: r.date, amount: r.idr, cum: (cum += r.idr) }));
  const capAt = d => contribs.filter(c => c.date <= d).reduce((a, c) => a + c.amount, 0);
  const vals = [...(inv.valuations || [])].sort((a, b) => a.at.localeCompare(b.at) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).map(v => {
    const capital = live.authoritative ? (v.capital === '' ? null : v.capital) : capAt(v.at);
    return { ...v, capital, diff: capital == null ? null : v.value - capital };
  });
  const dates = [...contribs.map(c => c.date), ...vals.map(v => v.at)].sort(); const b = balances(live, rows).investments[id] || {};
  return { id, name: inv.name, platform: inv.platform, contribs, vals, start: dates[0] || null, end: live.today, capital: b.capital || 0, value: b.value || 0, gain: b.gain || 0, valuedAt: b.valuedAt || null, afterLast: vals.length ? contribs.filter(c => c.date > vals.at(-1).at).reduce((a, c) => a + c.amount, 0) : 0 };
}

// ---- Spending Pace (deterministic; not a forecast) ----
// Pace compares budget utilisation with elapsed period fraction, and with the same elapsed day of the previous period.
// Fixed commitments (categories that carry a configured bill) are shown but never flagged: their timing follows due dates, not behaviour.
const spendRows = (rows, period) => periodRows(rows, period).filter(r => SPENDING_TYPES.has(r.type) && !(r.flags && r.flags.budgetOnly));
export function spendingPace(live, rows, period, today = live.today) {
  const di = periodDayInfo(period, today); const first = firstDataDate(rows);
  const pstart = periodStart(period); const missing = !first || addDays(pstart, di.days - 1) < first;
  if (missing) return { period, available: false, reason: 'missing' };
  const s = periodSummary(live, rows, period); const prevP = shiftPeriod(period, -1);
  const prevStart = periodStart(prevP); const prevMissing = !first || addDays(prevStart, di.days - 1) < first;
  const cut = di.active ? addDays(prevStart, Math.max(0, di.elapsed - 1)) : null;
  const prevRows = prevMissing ? null : spendRows(rows, prevP).filter(r => !cut || r.date <= cut);
  const cur = spendRows(rows, period); const billCats = new Set(live.bills.map(b => b.category));
  const daysLeft = di.active ? di.days - di.elapsed : 0; const elapsedPct = di.fraction * 100;
  const catOf = id => live.categories.find(c => c.id === id);
  const budgeted = live.categories.filter(c => c.type === 'EXPENSE').map(c => ({ c, b: budgetFor(live, c.id, period, s.income) })).filter(x => x.b);
  const ids = new Set(budgeted.map(x => x.c.id));
  const inCat = (r, id) => r.category === id || catOf(r.category)?.parent === id;
  const items = budgeted.map(({ c, b }) => {
    const rs = cur.filter(r => inCat(r, c.id)); const spent = sum(rs); const bill = sum(rs.filter(r => r.type === 'BILL_PAYMENT'));
    const fixed = billCats.has(c.id) || (c.parent && billCats.has(c.parent));
    const pr = prevRows ? sum(prevRows.filter(r => inCat(r, c.id))) : null;
    const usedPct = b.amount ? (spent / b.amount) * 100 : null; const remaining = b.amount - spent;
    const perDay = di.active && daysLeft > 0 && remaining > 0 ? Math.floor(remaining / daysLeft) : null;
    let state = 'ok'; if (fixed) state = 'fixed'; else if (spent > b.amount) state = 'over'; else if (di.active && usedPct != null && usedPct > elapsedPct + 10) state = 'ahead'; else if (di.active && usedPct != null && usedPct < elapsedPct - 10) state = 'behind';
    return { id: c.id, name: c.name, budget: b.amount, spent, billPaid: bill, usedPct, remaining, perDay, fixed, state, prevSame: pr, vsPrev: pr == null ? null : spent - pr };
  });
  // Overall: each spending row counted once, in a budgeted category (or under a budgeted parent); child budgets are not added on top of a parent budget.
  const topLevel = items.filter(i => { const c = catOf(i.id); return !(c.parent && ids.has(c.parent)); });
  const budget = sum(topLevel, i => i.budget); const inB = cur.filter(r => topLevel.some(i => inCat(r, i.id))); const spent = sum(inB);
  const remaining = budget - spent; const usedPct = budget ? (spent / budget) * 100 : null;
  const prevSpent = prevRows ? sum(prevRows.filter(r => topLevel.some(i => inCat(r, i.id)))) : null;
  const totalSpent = s.expense; const avgDaily = di.elapsed ? Math.round(totalSpent / di.elapsed) : null;
  let state = 'none'; if (budget && di.active) state = spent > budget ? 'over' : usedPct > elapsedPct + 5 ? 'ahead' : usedPct < elapsedPct - 5 ? 'behind' : 'on';
  const perDay = di.active && daysLeft > 0 && remaining > 0 ? Math.floor(remaining / daysLeft) : null;
  const statements = [];
  if (state === 'ahead' || state === 'over') statements.push(state === 'over' ? 'Spending in budgeted categories has passed its budget.' : 'Spending is ahead of your current period pace.');
  else if (state === 'behind') statements.push('Spending is behind your current period pace.');
  else if (state === 'on') statements.push('Spending is in line with the elapsed part of the period.');
  return { period, available: true, active: di.active, days: di.days, elapsed: di.elapsed, daysLeft, elapsedPct, budget, spent, remaining, usedPct, perDay, avgDaily, totalSpent, prevSpent, vsPrev: prevSpent == null ? null : spent - prevSpent, state, items, statements, hasBudget: items.length > 0 };
}

// ---- Financial Pulse: a few factual, actionable lines from existing data. Empty when nothing qualifies. ----
export function dueDateOf(period, dueDay) {
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) return null;
  const [y, m] = periodStart(period).split('-').map(Number);
  const month = dueDay >= 25 ? m : m + 1;
  const last = new Date(Date.UTC(y, month, 0)).getUTCDate();
  return new Date(Date.UTC(y, month - 1, Math.min(dueDay, last))).toISOString().slice(0, 10);
}
export function financialPulse(live, rows, period, today = live.today) {
  const items = []; const pace = spendingPace(live, rows, period, today); const di = periodDayInfo(period, today);
  if (!pace.available || !di.active) return { period, items };
  const bad = pace.items.filter(i => i.state === 'over');
  if (bad.length) items.push({ id: 'over', tone: 'warn', text: `${bad.length} categor${bad.length === 1 ? 'y is' : 'ies are'} over budget: ${bad.slice(0, 2).map(i => i.name).join(', ')}${bad.length > 2 ? ` +${bad.length - 2}` : ''}.`, act: 'insights' });
  if (pace.vsPrev != null && pace.prevSpent > 0 && pace.hasBudget) { const d = pace.vsPrev; items.push({ id: 'vs', tone: d > 0 ? 'warn' : 'ok', amount: Math.abs(d), dir: d > 0 ? 'above' : 'below', text: d === 0 ? 'Budgeted spending equals last period at this day.' : `Budgeted spending is ${d > 0 ? 'above' : 'below'} last period at this day.`, act: 'insights' }); }
  const sp = spendRows(rows, period); const prevP = shiftPeriod(period, -1); const prevStart = periodStart(prevP); const cut = addDays(prevStart, Math.max(0, di.elapsed - 1)); const pv = spendRows(rows, prevP).filter(r => r.date <= cut);
  const topOfRow = r => topOf(live, r.category)?.name || 'Uncategorized'; const g = (rs) => { const m = new Map(); for (const r of rs) m.set(topOfRow(r), (m.get(topOfRow(r)) || 0) + r.idr); return m; };
  const a = g(sp), b = g(pv); let best = null; for (const [k, v] of a) { const d = v - (b.get(k) || 0); if (d > 0 && (!best || d > best.d)) best = { k, d }; }
  if (best && pace.prevSpent != null) items.push({ id: 'inc', tone: 'info', amount: best.d, text: `${best.k} rose the most versus last period at this day.`, act: 'insights' });
  const due = live.bills.map(bl => ({ bl, date: dueDateOf(period, bl.dueDay) })).filter(x => x.date && !periodRows(rows, period).some(r => r.type === 'BILL_PAYMENT' && r.bill === x.bl.id)).map(x => ({ ...x, in: dayDiff(x.date, today) })).filter(x => x.in >= 0 && x.in <= 7).sort((p, q) => p.in - q.in);
  if (due.length) items.push({ id: 'bill', tone: 'info', amount: due[0].bl.amount, text: `${due[0].bl.name} is due ${due[0].in === 0 ? 'today' : `in ${due[0].in} day${due[0].in === 1 ? '' : 's'}`}${due.length > 1 ? ` (+${due.length - 1} more this week)` : ''}.`, act: 'bills' });
  const pk = pocketList(live, rows).find(p => p.target); if (pk) items.push({ id: 'pocket', tone: 'info', amount: pk.balance ?? 0, text: `${pk.name}: ${Math.min(100, Math.round(((pk.balance || 0) / pk.target) * 100))}% of its target is set aside.`, act: 'wealth' });
  const ft = featuredProject(live, today); if (ft) { const t = tripState(live, rows, ft.id); if (t) items.push({ id: 'trip', tone: t.over ? 'warn' : 'info', amount: t.spent, text: `${ft.name}: ${Math.round(t.util)}% of the travel budget used.`, act: 'project', ref: ft.id }); }
  return { period, items: items.slice(0, 4) };
}

// ---- Smart entry: suggestions come only from confirmed (non-pending) local records. Never applied silently. ----
export function suggestEntry(live, rows, text, type = 'EXPENSE') {
  const q = String(text || '').trim().toLowerCase(); if (q.length < 2) return null;
  const pool = active(rows).filter(r => !r._pending && r.type === type && r.name);
  let hit = pool.filter(r => r.name.trim().toLowerCase() === q); if (!hit.length && q.length >= 3) hit = pool.filter(r => r.name.trim().toLowerCase().startsWith(q));
  if (!hit.length) return null;
  const key = r => `${r.category || ''}|${r.account || ''}|${[...(r.contexts || [])].sort().join(',')}`; const m = new Map();
  for (const r of hit) { const k = key(r); const e = m.get(k) || { n: 0, last: '', r }; e.n++; if (r.date >= e.last) { e.last = r.date; e.r = r; } m.set(k, e); }
  const best = [...m.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1))[0]; const r = best.r;
  const catOk = r.category && live.categories.some(c => c.id === r.category && !c.archived); const acctOk = r.account && live.wallets.some(w => w.id === r.account && !w.archived);
  const ctxs = (r.contexts || []).filter(id => live.contexts.some(c => c.id === id && !c.archived));
  return { name: r.name, count: best.n, of: hit.length, category: catOk ? r.category : '', account: acctOk ? r.account : '', contexts: ctxs };
}

// ---- Cash Flow ----
// Cash flow here = INCOME in, spending out (the same semantics as Home/Insights). Not part of it, and shown separately to avoid double-counting:
// internal transfers (net zero), card spending (a liability until a card payment settles it; the charge is already in spending, so the payment is excluded),
// savings allocations (pocket add/release, investment contributions) and investment valuation changes (not a cash event).
// The validated contract has no refund, reimbursement or loan type, so none is modelled.
export function cashFlowPeriod(live, rows, period) {
  const first = firstDataDate(rows); const di = periodDayInfo(period, live.today); const missing = !first || addDays(periodStart(period), di.days - 1) < first;
  if (missing) return { period, missing: true };
  const pr = periodRows(rows, period).filter(r => !(r.flags && r.flags.budgetOnly)); const isCard = id => live.wallets.find(w => w.id === id)?.type === 'CARD';
  const income = sum(pr.filter(r => r.type === 'INCOME')); const spending = sum(pr.filter(r => SPENDING_TYPES.has(r.type)));
  const cardSpend = sum(pr.filter(r => r.type === 'EXPENSE' && isCard(r.account)));
  const transfers = sum(pr.filter(r => r.type === 'TRANSFER')); const cardPaid = sum(pr.filter(r => r.type === 'CARD_PAYMENT'));
  const saved = sum(pr.filter(r => r.type === 'POCKET_ADD')) - sum(pr.filter(r => r.type === 'POCKET_RELEASE')); const invested = sum(pr.filter(r => r.type === 'INVEST'));
  return { period, missing: false, income, spending, net: income - spending, cardSpend, cashSpending: spending - cardSpend, transfers, cardPaid, saved, invested, count: pr.length, current: di.active };
}
export function cashFlow(live, rows, period, n = 6, end = period) {
  const list = []; for (let i = n - 1; i >= 0; i--) list.push(cashFlowPeriod(live, rows, shiftPeriod(end, -i)));
  const endPeriod = period; const sel = list.find(x => x.period === period) || cashFlowPeriod(live, rows, period);
  const pv = cashFlowPeriod(live, rows, shiftPeriod(period, -1)); const prev = pv.missing ? null : pv;
  const sources = sel.missing ? [] : incomeByCategory(live, rows, endPeriod).groups; const cats = sel.missing ? [] : categoryBreakdown(live, rows, endPeriod).groups;
  const big = sel.missing ? [] : periodRows(rows, endPeriod).filter(r => r.type === 'INCOME' || SPENDING_TYPES.has(r.type)).sort((a, b) => b.idr - a.idr).slice(0, 5);
  return { period: endPeriod, end, list, sel, prev, sources, cats, big, diff: prev && !sel.missing ? { income: sel.income - prev.income, spending: sel.spending - prev.spending, net: sel.net - prev.net } : null };
}

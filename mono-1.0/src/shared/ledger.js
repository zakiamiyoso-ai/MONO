// Pure ledger derivations over raw rows. Used by the synthetic server for validation and by the client for projection.
import { effectOf, SPENDING_TYPES } from './effects.js';
import { periodForDate, shiftPeriod } from './period.js';

export const active = rows => rows.filter(r => (r.status || 'ACTIVE') === 'ACTIVE');
const counts = r => !(r.flags && (r.flags.historical || r.flags.budgetOnly)); // historical/budget-only rows do not move balances

export function balances(live, rows = live.transactions) {
  if (live.authoritative) return live.authoritative;
  const out = { wallets: {}, cards: {}, pockets: {}, investments: {} };
  for (const a of live.wallets) { if (a.type === 'CARD') out.cards[a.id] = 0; else out.wallets[a.id] = Number(a.opening) || 0; }
  for (const p of live.pockets) out.pockets[p.id] = 0;
  const contributions = {};
  for (const r of active(rows)) {
    if (!counts(r)) continue;
    const e = effectOf(r, live.wallets);
    for (const k of Object.keys(out)) for (const [id, v] of Object.entries(e[k])) out[k][id] = (out[k][id] || 0) + v;
    if (r.type === 'INVEST') (contributions[r.investment] ||= []).push(r);
  }
  for (const inv of live.investments) {
    const list = contributions[inv.id] || [];
    const capital = list.reduce((s, r) => s + r.idr, 0);
    const vals = [...(inv.valuations || [])].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const last = vals[vals.length - 1];
    const value = last ? last.value + list.filter(r => r.date > last.at).reduce((s, r) => s + r.idr, 0) : capital;
    out.investments[inv.id] = { capital, value, gain: value - capital, valuedAt: last ? last.at : null };
  }
  return out;
}

export function sum(rows, f = r => r.idr) { return rows.reduce((s, r) => s + (Number(f(r)) || 0), 0); }

export function periodRows(rows, period) { return active(rows).filter(r => periodForDate(r.date).period_id === period); }

export function periodSummary(live, rows, period) {
  const pr = periodRows(rows, period).filter(r => !(r.flags && r.flags.budgetOnly));
  const income = sum(pr.filter(r => r.type === 'INCOME'));
  const expenseRows = pr.filter(r => SPENDING_TYPES.has(r.type));
  const expense = sum(expenseRows);
  const net = sum(pr.filter(r => r.type === 'POCKET_ADD')) - sum(pr.filter(r => r.type === 'POCKET_RELEASE')) + sum(pr.filter(r => r.type === 'INVEST'));
  return { period, income, expense, net, rate: income ? Math.round((net / income) * 100) : null, expenseRows, count: pr.length };
}

export function unpaidBills(live, rows, period) {
  if (live.paidBills) {
    const start = shiftPeriod(period, -1) + '-25';
    const end = period + '-24';
    return live.bills.filter(b => !live.paidBills[b.id + '|' + period] && (!b.start || b.start <= end) && (!b.end || b.end >= start));
  }
  const paid = new Set(periodRows(rows, period).filter(r => r.type === 'BILL_PAYMENT').map(r => r.bill));
  return live.bills.filter(b => !paid.has(b.id));
}

// Available to spend = wallet cash − reserved pocket balances − card liabilities − unpaid bills (current period).
// Returns the components so the breakdown reconciles with the headline by construction.
export function liquidity(live, rows, period) {
  const b = balances(live, rows);
  const cash = Object.values(b.wallets).reduce((s, v) => s + v, 0);
  const reserves = Object.values(b.pockets).reduce((s, v) => s + v, 0);
  const cardDebt = Object.values(b.cards).reduce((s, v) => s + v, 0);
  const bills = unpaidBills(live, rows, period);
  const unpaid = sum(bills, x => x.amount);
  return { cash, reserves, cardDebt, unpaid, bills, available: cash - reserves - cardDebt - unpaid, balances: b };
}

// Effective budget for a category/period: explicit period override first, then DEFAULT; percent budgets use period income.
export function budgetFor(live, categoryId, period, income) {
  const exact = live.budgets.find(x => x.category === categoryId && x.period === period);
  const rec = exact || live.budgets.find(x => x.category === categoryId && x.period === 'DEFAULT');
  if (!rec || rec.removed) return null;
  const amount = rec.mode === 'percent' ? Math.round((income || 0) * Number(rec.value) / 100) : Number(rec.value);
  return { amount, mode: rec.mode, value: rec.value, source: exact ? 'period' : 'default' };
}

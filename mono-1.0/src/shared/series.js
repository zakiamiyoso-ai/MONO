// Pure presentation utilities. No I/O, no server contracts.
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function scaleMax(values, floor = 1) {
  return Math.max(floor, ...values.map(v => Number(v) || 0));
}

// budget: {mode:'amount'|'percent', value}. Returns null when no budget.
export function budgetAmount(budget, income) {
  if (!budget) return null;
  if (budget.mode === 'percent') return Math.round((Number(income) || 0) * Number(budget.value) / 100);
  return Number(budget.value);
}

// points: [{period,label,amount,budget|null}] -> bars with heights in percent of a shared scale.
export function monthlyBars(points) {
  const max = scaleMax(points.flatMap(p => [Number(p.amount) || 0, Number(p.budget) || 0]));
  return points.map(p => {
    const amount = Number(p.amount) || 0;
    const budget = p.budget == null ? null : Number(p.budget);
    const overAmount = budget == null ? 0 : Math.max(0, amount - budget);
    const baseAmount = amount - overAmount;
    return {
      period: p.period,
      label: p.label,
      amount,
      budget,
      overAmount,
      basePct: (baseAmount / max) * 100,
      overPct: (overAmount / max) * 100,
      budgetPct: budget == null ? null : (budget / max) * 100,
    };
  });
}

export function indexFromX(x, width, n) {
  if (n <= 1 || width <= 0) return 0;
  return Math.round(clamp(x / width, 0, 1) * (n - 1));
}

// Investment / pocket allocation net for a period: pocket adds − releases + investments.
export function netAllocation(tx) {
  const sumOf = type => tx.filter(t => t.type === type).reduce((s, t) => s + Number(t.idr || 0), 0);
  return sumOf('POCKET_ADD') - sumOf('POCKET_RELEASE') + sumOf('INVEST');
}

export function savingsRate(income, net) {
  return income ? Math.round((net / income) * 100) : null;
}

// Simplified note suggestions for presentation. NOT parity with the server-side ranking (noteSuggest084).
export function suggestNotes(names, query, limit = 5) {
  const q = String(query || '').trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const raw of names) {
    const name = String(raw || '').trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    if (q && !key.includes(q)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= limit) break;
  }
  return out;
}

// View layer · Insights 2.0: Expenses | Income overview with the cumulative daily chart, Other insights (context, allocation,
// calendar) and the full-page Category Detail. Read-only over selector output; interactions are dispatched from main.js by data-act.
import * as sel from '../state/selectors.js';
import { esc, icon, rp, txRow, segmented, empty, catColor, groupByDate, dayLabel, catIcon } from './dom.js';
import { dailyChart, monthly, short, dayLabel as shortDay, cashChart } from './charts.js';
import { periodLabel, periodRange } from './labels.js';
import { shiftPeriod } from '../shared/period.js';

const OTHER = [['cashflow', 'Cash Flow'], ['context', 'Context'], ['allocation', 'Allocation'], ['calendar', 'Calendar']];
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '');
export const periodBar = (ctx, period) => `<div class="period-bar compact"><button class="circle" type="button" data-act="period" data-d="-1" aria-label="Previous financial period">${icon('chevL')}</button><button class="period-label" type="button" data-act="period-pick"><strong>${esc(periodLabel(period))}</strong><small>${esc(periodRange(period))}${period === ctx.currentPeriod ? ' · current' : ''}</small></button><button class="circle" type="button" data-act="period" data-d="1" aria-label="Next financial period" ${period >= ctx.maxPeriod ? 'disabled' : ''}>${icon('chevR')}</button></div>`;
export const defaultDay = s => (s.active ? s.todayIdx : s.days - 1);
export function seriesFor(ctx) { return sel.dailySeries(ctx.live, ctx.rows, ctx.ui.period, ctx.ui.imode === 'income' ? 'income' : 'expense'); }
export const clampDay = (s, i) => Math.max(0, Math.min(s.days - 1, i == null ? defaultDay(s) : i));

// Diff colour is semantic: for expenses more than before is adverse; for income it is favourable. Never colour alone: sign and words too.
export function dayReadout(s, idx) {
  const c = sel.dayCompare(s, idx); const p = s.points[idx]; const label = shortDay(p.date);
  if (!c) return `<div class="dr-head"><strong>${esc(label)}</strong><span class="small">Not yet · no spending is assumed for future days</span></div>`;
  const noun = s.mode === 'income' ? 'earned' : 'spent';
  const cmp = c.prev == null ? '<span class="small">No previous-period data for this day</span>'
    : `<span class="dr-diff ${c.diff === 0 ? '' : (c.diff > 0) === (s.mode === 'expense') ? 'bad' : 'good'}">${sgn(c.diff)}${c.diff === 0 ? '' : esc(rp(Math.abs(c.diff)))}${c.diff === 0 ? 'Same as last period' : ''}${c.pct != null && c.diff !== 0 ? ` (${sgn(c.pct)}${Math.abs(Math.round(c.pct))}%)` : ''}</span><span class="small">vs <span class="sensitive">${esc(rp(c.prev))}</span> last period</span>`;
  return `<div class="dr-head"><strong>${esc(label)}</strong><span class="small">${c.count ? `${c.count} transaction${c.count === 1 ? '' : 's'} · ` : 'No transactions · '}<span class="sensitive">${esc(rp(c.day))}</span> that day</span></div>
    <div class="dr-main"><span class="money sensitive">${esc(rp(c.cum))}</span><span class="small">${noun} to date</span></div><div class="dr-cmp">${cmp}${c.budgetUse != null ? `<span class="small">${Math.round(c.budgetUse)}% of budget</span>` : ''}${c.pending ? `<span class="small">includes ${c.pending} pending local</span>` : ''}</div>`;
}

function headlineCompare(s) {
  if (s.missing) return '<span class="small">No data recorded for this period (this is not zero).</span>';
  const idx = defaultDay(s); const c = sel.dayCompare(s, idx); if (!c || c.prev == null) return '<span class="small">No previous period to compare.</span>';
  const bad = s.mode === 'expense' ? c.diff > 0 : c.diff < 0;
  return `<span class="cmp ${c.diff === 0 ? '' : bad ? 'bad' : 'good'}">${c.diff === 0 ? 'Same as' : `${sgn(c.diff)}${esc(rp(Math.abs(c.diff)))}${c.pct != null ? ` (${sgn(c.pct)}${Math.abs(Math.round(c.pct))}%)` : ''} vs`} last period at day ${idx + 1}</span>`;
}

function expenseCats(ctx, s) {
  const u = ctx.ui; const period = u.period; const c = sel.categoryBreakdown(ctx.live, ctx.rows, period);
  const rows = c.groups.map(g => { const d = g.id === 'uncategorized' ? null : sel.categoryDetail(ctx.live, ctx.rows, g.id, period); return { g, d, b: d && d.budget }; });
  const f = u.catFilter || 'highest';
  let list = rows;
  if (f === 'over') list = rows.filter(r => r.b && r.d.over);
  else if (f === 'left') list = rows.filter(r => r.b).sort((a, b) => (a.b.amount - a.d.amount) - (b.b.amount - b.d.amount));
  const fr = s.active ? s.elapsed / s.days : 1; const chips = [['highest', 'Highest spending'], ['over', 'Over budget'], ['left', 'Remaining']];
  return `<section class="card"><div class="sec"><h2>Categories</h2><span class="small">${esc(periodLabel(period))}</span></div>
    <div class="chip-scroll" role="radiogroup" aria-label="Sort or filter categories">${chips.map(([v, l]) => `<button type="button" class="chip sm" role="radio" aria-checked="${f === v}" data-act="catfilter" data-value="${v}">${l}</button>`).join('')}</div>
    ${list.length ? list.map(({ g, b, d }) => catRow({ id: g.id, name: g.name, amount: g.amount, pct: g.pct, sub: g.children.length, budget: b, over: d && d.over, fr })).join('') : empty(f === 'over' ? 'Nothing is over budget' : 'No categories to show')}</section>`;
}
// Spend vs budget with the elapsed-period marker. Pace and breach are different states: "ahead of pace" is never shown as overspending.
function catRow({ id, name, amount, pct, sub, budget, over, fr, mode = 'expense' }) {
  const col = catColor(name); const ic = mode === 'income' ? 'down' : catIcon(id);
  let track = `<div class="trk plain"><i style="width:${Math.min(100, pct || 0).toFixed(1)}%;background:${col}"></i></div>`; let note = `<span class="small">${Math.round(pct || 0)}% of ${mode === 'income' ? 'income' : 'spending'}</span>`;
  if (budget) {
    const p = budget.amount ? (amount / budget.amount) * 100 : (amount ? 100 : 0); const ahead = !over && p / 100 > fr + 0.0001 && fr < 1;
    track = `<div class="trk${over ? ' is-over' : ''}" role="img" aria-label="${Math.round(p)} percent of budget used${over ? ', over budget' : ahead ? ', ahead of pace' : ''}"><i style="width:${Math.min(100, p).toFixed(1)}%;background:${over ? 'var(--brick)' : col}"></i>${fr < 1 ? `<u style="left:${(fr * 100).toFixed(1)}%"></u>` : ''}</div>`;
    note = over ? `<span class="badge bad">Over by <span class="sensitive">${esc(rp(amount - budget.amount))}</span></span>` : `<span class="small${ahead ? ' warn' : ''}">${ahead ? 'Ahead of pace · ' : ''}<span class="sensitive">${esc(rp(budget.amount - amount))}</span> left of <span class="sensitive">${esc(rp(budget.amount))}</span></span>`;
  }
  return `<button class="cat-row2" type="button" data-act="cat" data-id="${esc(id)}" data-mode="${mode}"><span class="tx-icon cat" style="--c:${col}" aria-hidden="true">${icon(ic)}</span><span class="cr-body"><span class="cr-top"><strong>${esc(name)}</strong><b class="sensitive">${esc(rp(amount))}</b></span>${track}<span class="cr-note">${note}${sub ? `<span class="small">${sub} sub</span>` : ''}</span></span></button>`;
}

export function overview(ctx) {
  const u = ctx.ui; const mode = u.imode === 'income' ? 'income' : 'expense'; const s = seriesFor(ctx); const idx = clampDay(s, u.dayIdx);
  const total = s.total;
  const head = `<span class="meta">${mode === 'income' ? 'Earned' : 'Spent'} · ${esc(periodRange(u.period))}</span><strong class="fig-amt sensitive" data-roll="${total ?? 0}">${total == null ? '—' : esc(rp(total))}</strong><div class="fig-cmp">${headlineCompare(s)}${s.budget ? `<span class="small">Budget (set categories) <span class="sensitive">${esc(rp(s.budget))}</span> · ${Math.round(((total || 0) / s.budget) * 100)}% used</span>` : mode === 'income' ? '<span class="small">No income target set</span>' : ''}</div>`;
  const chart = s.missing ? `<div class="empty"><strong>No data for ${esc(periodLabel(u.period))}</strong><p class="small">Nothing was recorded before MONO started tracking. This is different from a period with zero ${mode === 'income' ? 'income' : 'spending'}.</p></div>`
    : `${dailyChart(s, idx, { label: mode === 'income' ? 'Cumulative income by day' : 'Cumulative spending by day' })}<div class="dc-readout" id="dayReadout" aria-live="polite">${dayReadout(s, idx)}</div>
    <div class="legend-inline"><span><i class="k cur"></i>${shiftLabel(u.period, 0)}</span>${s.hasPrev ? `<span><i class="k prev"></i>${shiftLabel(u.period, -1)}</span>` : ''}${s.budget ? '<span><i class="k bud"></i>Budget (set categories)</span>' : ''}${s.active ? '<span><i class="k fut"></i>Not yet</span>' : ''}</div>`;
  let cats; let act = '';
  if (mode === 'expense') cats = expenseCats(ctx, s);
  else {
    const v = sel.incomeByCategory(ctx.live, ctx.rows, u.period);
    cats = `<section class="card"><div class="sec"><h2>Income categories</h2><span class="small">${esc(periodLabel(u.period))}</span></div>${v.groups.length ? v.groups.map(g => catRow({ id: g.id, name: g.name, amount: g.amount, pct: g.pct, sub: 0, mode: 'income' })).join('') : empty('No income recorded')}</section>`;
    const list = sel.activityList(ctx.live, ctx.ops, { period: u.period, type: 'INCOME', limit: 6 });
    act = `<section class="card"><div class="sec"><h2>Income activity</h2><button class="link" type="button" data-act="goto-activity" data-type="INCOME">See all</button></div>${list.length ? list.map(t => txRow(t)).join('') : empty('No income transactions')}</section>`;
  }
  return `<div class="fig">${head}</div><section class="card chart-card"><div class="sec"><h2>${mode === 'income' ? 'Income by day' : 'Spending by day'}</h2><span class="small">vs last period</span></div>${chart}</section>${mode === 'expense' ? paceCard(ctx) : ''}${compareCard(ctx)}${cats}${act}`;
}
const shiftLabel = (p, d) => esc(new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${shiftPeriod(p, d)}-15T00:00:00Z`)));

export function calendar(ctx) {
  const u = ctx.ui; const mode = u.imode === 'income' ? 'income' : 'expense'; const cv = sel.calendarView(ctx.live, ctx.rows, u.period, mode);
  const selDate = u.calSel && cv.days.some(d => d.date === u.calSel) ? u.calSel : (cv.days.find(d => !d.future && d.date === ctx.today) || cv.days.filter(d => !d.future).at(-1) || cv.days[0]).date;
  const dows = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const cells = [...Array(cv.startDow).fill('<span class="cal-pad"></span>'), ...cv.days.map(d => {
    const st = d.future ? 'future' : d.nodata ? 'nodata' : d.amount ? 'has' : 'zero';
    const label = `${shortDay(d.date)}: ${d.future ? 'not yet' : d.nodata ? 'no data' : d.amount ? `${rp(d.amount)}, ${d.count} transaction${d.count === 1 ? '' : 's'}` : 'no transactions'}${d.date === selDate ? ', selected' : ''}`;
    return `<button type="button" class="cal-d ${st} l${d.level}${d.date === selDate ? ' sel' : ''}" data-act="calday" data-date="${d.date}" aria-label="${esc(label)}" aria-pressed="${d.date === selDate}" ${d.future || d.nodata ? 'aria-disabled="true"' : ''}><b>${Number(d.date.slice(8))}</b>${d.count ? `<i>${d.count}</i>` : ''}</button>`;
  })];
  const d = cv.days.find(x => x.date === selDate); const list = sel.activityList(ctx.live, ctx.ops, { period: u.period, type: '' }).filter(t => t.date === selDate && (mode === 'income' ? t.type === 'INCOME' : ['EXPENSE', 'BILL_PAYMENT', 'POCKET_SPEND'].includes(t.type)));
  return `<section class="card"><div class="sec"><h2>Calendar · ${mode === 'income' ? 'Income' : 'Expenses'}</h2><span class="small">${esc(periodRange(u.period))}</span></div>
    <div class="cal-grid" role="group" aria-label="Financial period calendar">${dows.map(x => `<span class="cal-h">${x}</span>`).join('')}${cells.join('')}</div>
    <div class="legend-inline"><span><i class="k cal-l1"></i>Low</span><span><i class="k cal-l4"></i>High</span><span><i class="k hatch-k"></i>Not yet</span><span><i class="k cal-nd"></i>No data</span></div></section>
    <section class="card"><div class="sec"><h2>${esc(shortDay(selDate))}</h2><strong class="sensitive" data-roll="${d.amount}">${esc(rp(d.amount))}</strong></div>${list.length ? list.map(t => txRow(t)).join('') : empty(d.future ? 'This day has not happened yet' : d.nodata ? 'No data for this day' : 'No transactions on this day')}</section>`;
}



// ---------------- Comparison (equivalent elapsed days; no predictions) ----------------
export function compareCard(ctx) {
  const u = ctx.ui; const mode = u.imode === 'income' ? 'income' : 'expense'; const s = seriesFor(ctx); if (s.missing) return '';
  const idx = defaultDay(s); const c = sel.dayCompare(s, idx); const rows = [];
  const word = mode === 'income' ? ['more', 'less'] : ['more', 'less'];
  if (c && c.prev != null) rows.push(`<div class="row-line"><span class="tx-body"><strong>${mode === 'income' ? 'Income' : 'Spending'} vs last period</strong><small>Same elapsed day (${idx + 1}) in both periods</small></span><span class="cmp-r ${c.diff === 0 ? '' : (c.diff > 0) === (mode === 'expense') ? 'bad' : 'good'}"><b>${sgn(c.diff)}${money(Math.abs(c.diff))}</b><small>${c.pct == null ? 'No % (last period was zero)' : `${sgn(c.pct)}${Math.abs(Math.round(c.pct))}%`}</small></span></div>`);
  else rows.push('<div class="row-line"><span class="tx-body"><strong>No previous period to compare</strong><small>Earlier data does not exist yet. This is not zero.</small></span></div>');
  const days = s.active ? s.elapsed : s.days; if (mode === 'expense' && s.total != null && days) rows.push(`<div class="row-line"><span class="tx-body"><strong>Average per day</strong><small>${days} day${days === 1 ? '' : 's'} counted</small></span><b>${money(Math.round(s.total / days))}</b></div>`);
  if (mode === 'expense') {
    const cb = sel.categoryBreakdown(ctx.live, ctx.rows, u.period).groups[0]; if (cb && cb.id !== 'uncategorized') rows.push(`<button class="row-line row-btn" type="button" data-act="cat" data-id="${esc(cb.id)}" data-mode="expense"><span class="tx-body"><strong>Highest category</strong><small>${esc(cb.name)} · ${Math.round(cb.pct)}% of spending</small></span><b>${money(cb.amount)}</b></button>`);
    const pace = sel.spendingPace(ctx.live, ctx.rows, u.period); const near = pace.available ? pace.items.filter(i => !i.fixed && i.state !== 'over' && i.usedPct != null && i.usedPct >= 80) : []; const over = pace.available ? pace.items.filter(i => i.state === 'over') : [];
    if (near.length) rows.push(`<div class="row-line"><span class="tx-body"><strong>Approaching budget</strong><small>${esc(near.map(i => `${i.name} ${Math.round(i.usedPct)}%`).join(' · '))}</small></span></div>`);
    if (over.length) rows.push(`<button class="row-line row-btn" type="button" data-act="catfilter" data-value="over"><span class="tx-body"><strong>Over budget</strong><small>${esc(over.map(i => i.name).join(' · '))}</small></span><span class="badge bad">${over.length}</span></button>`);
  } else {
    const src = sel.incomeByCategory(ctx.live, ctx.rows, u.period).groups[0]; if (src) rows.push(`<button class="row-line row-btn" type="button" data-act="cat" data-id="${esc(src.id)}" data-mode="income"><span class="tx-body"><strong>Highest income source</strong><small>${esc(src.name)} · ${Math.round(src.pct)}% of income</small></span><b>${money(src.amount)}</b></button>`);
  }
  const sv = [0, 1, 2].map(k => sel.cashFlowPeriod(ctx.live, ctx.rows, shiftPeriod(u.period, -k))).reverse();
  if (sv.every(x => !x.missing)) rows.push(`<div class="row-line"><span class="tx-body"><strong>Savings allocation</strong><small>Last 3 periods: ${sv.map(x => short(x.saved)).join(' → ')}</small></span></div>`);
  return `<section class="card" aria-label="Comparison"><div class="sec"><h2>Compared with last period</h2><span class="small">${s.active ? 'Equivalent elapsed days' : 'Completed periods'}</span></div>${rows.join('')}</section>`;
}

// ---------------- Spending Pace (descriptive, never a forecast) ----------------
const money = n => `<span class="sensitive">${esc(rp(n))}</span>`;
export function paceCard(ctx) {
  const p = sel.spendingPace(ctx.live, ctx.rows, ctx.ui.period); if (!p.available) return '';
  if (!p.hasBudget) return `<section class="card spacecard"><div class="sec"><h2>Spending pace</h2></div>${empty('No budgets set', 'Set a category budget to compare spending with the period.')}</section>`;
  const over = p.spent > p.budget; const used = Math.min(100, p.usedPct || 0);
  const lines = []; const say = { ahead: 'Spending is ahead of your current period pace.', behind: 'Spending is behind your current period pace.', on: 'Spending is in line with the elapsed part of the period.', over: 'Spending in budgeted categories has passed its budget.' }[p.state]; if (say) lines.push(esc(say));
  if (p.perDay != null) lines.push(`${money(p.perDay)} per remaining day within this budget.`);
  if (p.vsPrev != null && p.active) lines.push(p.vsPrev === 0 ? 'Budgeted spending equals last period at this point.' : `Budgeted spending is ${money(Math.abs(p.vsPrev))} ${p.vsPrev > 0 ? 'higher' : 'lower'} than at the same point last period.`);
  const cmp = p.active ? p.items.filter(i => !i.fixed && i.vsPrev != null && i.vsPrev !== 0).sort((a, b) => Math.abs(b.vsPrev) - Math.abs(a.vsPrev)).slice(0, 2).map(i => `${esc(i.name)} spending is ${money(Math.abs(i.vsPrev))} ${i.vsPrev > 0 ? 'higher' : 'lower'} than at the same point last period.`) : [];
  const fixed = p.items.filter(i => i.fixed);
  return `<section class="card spacecard" aria-label="Spending pace"><div class="sec"><h2>Spending pace</h2><span class="small">${p.active ? `Day ${p.elapsed} of ${p.days}` : 'Completed period'}</span></div>
    ${p.active ? `<div class="pace-row"><span class="small">Period elapsed</span><b>${Math.round(p.elapsedPct)}%</b></div><div class="trk plain" role="img" aria-label="${Math.round(p.elapsedPct)} percent of the period has elapsed"><i style="width:${p.elapsedPct.toFixed(1)}%;background:var(--muted)"></i></div>` : ''}
    <div class="pace-row"><span class="small">Budget used (set categories)</span><b class="${over ? 'over-t' : ''}">${Math.round(p.usedPct || 0)}%</b></div><div class="trk${over ? ' is-over' : ''}" role="img" aria-label="${Math.round(p.usedPct || 0)} percent of the budget used"><i style="width:${used.toFixed(1)}%;background:${over ? 'var(--brick)' : 'var(--lime-edge)'}"></i>${p.active ? `<u style="left:${p.elapsedPct.toFixed(1)}%"></u>` : ''}</div>
    <dl class="pace-grid"><div><dt>Spent</dt><dd>${money(p.spent)}</dd></div><div><dt>${over ? 'Over by' : 'Remaining'}</dt><dd class="${over ? 'over-t' : ''}">${money(Math.abs(p.remaining))}</dd></div>${p.active ? `<div><dt>Days left</dt><dd>${p.daysLeft}</dd></div><div><dt>Average per day</dt><dd>${p.avgDaily == null ? '—' : money(p.avgDaily)}</dd></div>` : ''}</dl>
    ${lines.length || cmp.length ? `<ul class="pace-say">${[...lines, ...cmp].map(l => `<li>${l}</li>`).join('')}</ul>` : ''}
    ${fixed.length ? `<p class="small">Fixed commitments (${esc(fixed.map(i => i.name).join(', '))}) follow due dates, so they are not flagged.</p>` : ''}
    <p class="small pace-note">Pace compares what is recorded so far with the days elapsed. It is not a forecast. Average per day covers all spending, including unbudgeted categories.</p></section>`;
}

// ---------------- Cash Flow ----------------
export function cashflow(ctx) {
  const u = ctx.ui; const lo = shiftPeriod(ctx.currentPeriod, -5); const cf = sel.cashFlow(ctx.live, ctx.rows, u.period, 6, u.period >= lo ? ctx.currentPeriod : shiftPeriod(u.period, 5)); const s = cf.sel;
  const chart = `<section class="card"><div class="sec"><h2>Cash flow</h2><span class="small">Last 6 financial periods</span></div>${cashChart(cf.list, u.period)}<div class="legend-inline"><span><i class="k cf-in"></i>Income</span><span><i class="k cf-out"></i>Spending</span><span><i class="k cf-net"></i>Net</span><span><i class="k hatch-k"></i>No data</span></div></section>`;
  if (s.missing) return `${chart}<section class="card">${empty(`No data for ${periodLabel(u.period)}`, 'Nothing was recorded before MONO started tracking. This is not the same as zero.')}</section>`;
  const d = cf.diff; const dl = (v, good) => v == null ? '' : `<span class="small ${v === 0 ? '' : (v > 0) === good ? 'good-t' : 'over-t'}">${v === 0 ? 'Same as' : `${sgn(v)}${esc(rp(Math.abs(v)))} vs`} last period</span>`;
  const net = `<section class="card cf-sum"><div class="sec"><h2>${esc(periodLabel(u.period))}</h2><span class="small">${esc(periodRange(u.period))}${s.current ? ' · so far' : ''}</span></div>
    <div class="cf-grid"><div><span class="small">Income</span><b class="money" data-roll="${s.income}">${money(s.income)}</b>${dl(d?.income, true)}</div><div><span class="small">Spending</span><b class="money" data-roll="${s.spending}">${money(s.spending)}</b>${dl(d?.spending, false)}</div><div><span class="small">Net cash flow</span><b class="money ${s.net < 0 ? 'over-t' : 'good-t'}">${s.net < 0 ? '−' : s.net > 0 ? '+' : ''}${money(Math.abs(s.net))}</b>${dl(d?.net, true)}</div></div>
    ${d ? '' : '<p class="small">No previous period to compare.</p>'}</section>`;
  const excl = `<section class="card"><div class="sec"><h2>Not counted as cash flow</h2></div><p class="small">These move money or value without being income or spending, so they are shown apart and never added or subtracted above.</p>
    <div class="row-line"><span class="tx-body"><strong>Internal transfers</strong><small>Between your own accounts; net zero</small></span><b class="sensitive">${esc(rp(s.transfers))}</b></div>
    <div class="row-line"><span class="tx-body"><strong>Card spending</strong><small>Already included in spending. A liability until the card is paid</small></span><b class="sensitive">${esc(rp(s.cardSpend))}</b></div>
    <div class="row-line"><span class="tx-body"><strong>Card payments</strong><small>Settles earlier card spending; excluded so it is not counted twice</small></span><b class="sensitive">${esc(rp(s.cardPaid))}</b></div>
    <div class="row-line"><span class="tx-body"><strong>Savings allocations</strong><small>Pocket adds minus releases</small></span><b class="sensitive">${esc(rp(s.saved))}</b></div>
    <div class="row-line"><span class="tx-body"><strong>Invested</strong><small>Contributions. Valuation changes are not cash flow</small></span><b class="sensitive">${esc(rp(s.invested))}</b></div>
    <p class="small">Refunds, reimbursements and loans have no transaction type in the validated contract, so they are not classified here.</p></section>`;
  const src = cf.sources.length ? `<section class="card"><div class="sec"><h2>Income sources</h2></div>${cf.sources.map(g => `<div class="row-line"><span class="tx-body"><strong>${esc(g.name)}</strong><small>${g.count} transaction${g.count === 1 ? '' : 's'}</small></span><b class="sensitive">${esc(rp(g.amount))}</b></div>`).join('')}</section>` : '';
  const out = cf.cats.length ? `<section class="card"><div class="sec"><h2>Where spending went</h2></div>${cf.cats.slice(0, 5).map(g => `<div class="row-line"><span class="tx-body"><strong>${esc(g.name)}</strong><small>${Math.round(g.pct)}% of spending</small></span><b class="sensitive">${esc(rp(g.amount))}</b></div>`).join('')}</section>` : '';
  const big = cf.big.length ? `<section class="card"><div class="sec"><h2>Largest transactions</h2><button class="link" type="button" data-act="goto-activity" data-type="">See all</button></div>${cf.big.map(r => txRow(sel.txView(ctx.live, r, new Map()))).join('')}</section>` : '';
  return `${chart}${net}${excl}${src}${out}${big}`;
}

export function insights(ctx) {
  const u = ctx.ui; const mode = u.imode === 'income' ? 'income' : 'expense'; const view = u.iview || 'overview';
  const head = `<div class="imode">${segmented('imode', [['expense', 'Expenses'], ['income', 'Income']], mode)}</div>`;
  const other = `<div class="other-ins"><span class="eyebrow">Other insights</span><div class="chip-scroll" role="group" aria-label="Other insights">${OTHER.map(([v, l]) => `<button type="button" class="chip sm" aria-pressed="${view === v}" data-act="iview" data-v="${view === v ? 'overview' : v}">${l}</button>`).join('')}</div></div>`;
  const bar = periodBar(ctx, u.period);
  let body;
  if (view === 'overview') body = overview(ctx);
  else if (view === 'cashflow') body = cashflow(ctx);
  else if (view === 'calendar') body = calendar(ctx);
  else if (view === 'context') { const v = sel.contextView(ctx.live, ctx.rows, u.period); body = `<section class="card"><div class="sec"><h2>Context tags</h2></div>${v.list.map(c => `<div class="row-line"><span class="tx-icon cat" style="--c:${catColor(c.name)}">${icon('tag')}</span><span class="tx-body"><strong>${esc(c.name)}</strong><small>${c.count} transaction${c.count === 1 ? '' : 's'}</small></span><b class="sensitive">${esc(rp(c.amount))}</b></div>`).join('') || empty('No tagged transactions')}${v.note ? `<p class="note">${icon('info')}${esc(v.note)}</p>` : ''}</section>`; }
  else { const a = sel.allocation(ctx.live, ctx.rows, u.period); body = `<section class="card"><div class="sec"><h2>Allocation</h2><span class="small">Savings rate ${a.rate == null ? 'undefined (no income)' : a.rate + '%'}</span></div>${a.lines.map(l => `<div class="row-line"><span class="tx-body"><strong>${esc(l.label)}</strong></span><b class="sensitive">${l.amount < 0 ? '−' : ''}${esc(rp(Math.abs(l.amount)))}</b></div>`).join('')}<div class="row-line total"><span class="tx-body"><strong>Net allocation</strong></span><b class="sensitive">${esc(rp(a.net))}</b></div><div class="row-line"><span class="tx-body"><strong>Income</strong></span><b class="sensitive">${esc(rp(a.income))}</b></div></section>`; }
  return `<h1 class="page-h">Insights</h1>${head}${bar}${other}<div class="ins-body" data-mode="${mode}" data-view="${view}">${body}</div>`;
}

// ---------------- Category Detail (full page) ----------------
export function catPageSeries(ctx, pg) { return sel.monthlySeries(ctx.live, ctx.rows, `${pg.year}-12`, pg.id === 'uncategorized' ? undefined : pg.id, pg.mode); }
export const catPageIndex = (ctx, pg) => { const i = Number(pg.period.slice(5, 7)) - 1; return i; };
export function catTop(ctx, pg, series) {
  const idx = catPageIndex(ctx, pg); const s = series[idx]; const d = sel.categoryDetail(ctx.live, ctx.rows, pg.id, pg.period, pg.mode);
  const amt = s.missing ? '—' : rp(s.amount);
  let sub;
  if (s.missing) sub = `<span class="small">${s.future ? 'This period has not started.' : 'No data recorded for this period (not the same as zero).'}</span>`;
  else if (pg.mode === 'income') sub = `<span class="small">${esc(periodLabel(pg.period))} · ${d.txs.length} transaction${d.txs.length === 1 ? '' : 's'}</span>`;
  else if (s.budget == null) sub = `<span class="small">${esc(periodLabel(pg.period))} · No budget set</span>`;
  else sub = s.amount > s.budget ? `<span class="small">Budget <span class="sensitive">${esc(rp(s.budget))}</span> · <b class="over-t">Over by <span class="sensitive">${esc(rp(s.amount - s.budget))}</span></b></span>` : `<span class="small">Budget <span class="sensitive">${esc(rp(s.budget))}</span> · <b><span class="sensitive">${esc(rp(s.budget - s.amount))}</span> left</b></span>`;
  return `<div class="big-amt sensitive" data-roll="${s.missing ? 0 : s.amount}">${esc(amt)}</div><div class="big-sub">${sub}</div>`;
}
export function catDyn(ctx, pg, series) {
  const s = series[catPageIndex(ctx, pg)]; if (s.missing) return '';
  const d = sel.categoryDetail(ctx.live, ctx.rows, pg.id, pg.period, pg.mode); if (!d) return '';
  const kids = d.children.filter(c => c.amount > 0 || true); const total = d.amount || 1; const col = catColor(d.category.name);
  const parts = d.children.length ? d.children : (pg.mode === 'income' ? d.sources.map(x => ({ id: '', name: x.name, amount: x.amount })) : []);
  const subs = parts.length ? `<section class="card"><div class="sec"><h2>${d.children.length ? 'Subcategories' : 'Sources'}</h2><span class="small">${esc(periodLabel(pg.period))}</span></div>${parts.sort((a, b) => b.amount - a.amount).map(c => { const row = `<span class="cr-body"><span class="cr-top"><strong>${esc(c.name)}</strong><b class="sensitive">${esc(rp(c.amount))}</b></span><div class="trk plain"><i style="width:${Math.min(100, (c.amount / total) * 100).toFixed(1)}%;background:${col}"></i></div><span class="cr-note"><span class="small">${Math.round((c.amount / total) * 100)}%</span></span></span>`; return c.id ? `<button class="cat-row2" type="button" data-act="cat" data-id="${esc(c.id)}" data-mode="${pg.mode}"><span class="tx-icon cat" style="--c:${col}" aria-hidden="true">${icon(catIcon(c.id))}</span>${row}</button>` : `<div class="cat-row2"><span class="tx-icon cat" style="--c:${col}" aria-hidden="true">${icon('down')}</span>${row}</div>`; }).join('')}</section>` : '';
  void kids;
  const map = new Map(ctx.ops.filter(o => o.source === 'queue').map(o => [o.id, o]));
  const ids = new Set(d.txs.map(r => r.id)); const all = sel.activityList(ctx.live, ctx.ops, { period: pg.period, type: pg.mode === 'income' ? 'INCOME' : '' }).filter(t => ids.has(t.id));
  const lim = pg.all ? all.length : 12; const days = groupByDate(all.slice(0, lim));
  void map;
  const tx = `<section class="card list-card"><div class="sec"><h2>Transactions</h2><span class="small">${all.length}</span></div>${days.length ? days.map(([dt, rows]) => `<div class="day"><div class="day-head"><span>${esc(dayLabel(dt, ctx.today))}</span></div>${rows.map(t => txRow(t)).join('')}</div>`).join('') : empty('No transactions in this period')}${all.length > lim ? `<button class="link more" type="button" data-act="page-all">Show all ${all.length}</button>` : ''}</section>`;
  return subs + tx;
}
export function catPage(ctx, pg) {
  const cat = ctx.live.categories.find(c => c.id === pg.id); const name = cat ? cat.name : 'Uncategorized'; const series = catPageSeries(ctx, pg); const idx = catPageIndex(ctx, pg);
  const cur = ctx.currentPeriod.slice(0, 4); const first = ctx.periodOpts.at(-1).slice(0, 4);
  const back = ctx.ui.pages.length > 1 ? `‹ ${esc(ctx.live.categories.find(c => c.id === ctx.ui.pages.at(-2).id)?.name || 'Back')}` : '‹ Insights';
  const col = catColor(name);
  return `<div class="page-top"><button class="back" type="button" data-act="back">${back}</button><span class="pt-title" aria-hidden="true">${esc(name)}</span></div>
    <div class="cat-head"><span class="tx-icon cat" style="--c:${col}" aria-hidden="true">${icon(pg.mode === 'income' ? 'down' : catIcon(pg.id))}</span><h1>${esc(name)}</h1>
    <div class="yearsel" role="group" aria-label="Year"><button type="button" data-act="pyear" data-d="-1" aria-label="Previous year" ${String(pg.year) <= first ? 'disabled' : ''}>${icon('chevL')}</button><b>${pg.year}</b><button type="button" data-act="pyear" data-d="1" aria-label="Next year" ${String(pg.year) >= cur ? 'disabled' : ''}>${icon('chevR')}</button></div></div>
    <div id="catTop">${catTop(ctx, pg, series)}</div>
    <div class="chart-wrap" id="monthlyPlot" data-series-n="12">${monthly(series, idx)}</div>
    <div class="legend-inline"><span><i class="k base"></i>${pg.mode === 'income' ? 'Income' : 'Spent'}</span>${pg.mode === 'expense' ? '<span><i class="k budget"></i>Budget</span><span><i class="k over"></i>Over budget</span>' : ''}<span><i class="k miss"></i>No data</span></div>
    ${pg.mode === 'expense' && pg.id !== 'uncategorized' ? `<div class="btn-row"><button class="ghost" type="button" data-act="budget" data-id="${esc(pg.id)}">Edit budget</button></div>` : ''}
    <div id="catDyn">${catDyn(ctx, pg, series)}</div>`;
}

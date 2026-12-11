// View layer · sheet bodies (details, Sync Center, settings, Scenario Lab …). Pure functions of selector output + UI props.
import * as sel from '../state/selectors.js';
import { CAT_SWATCHES, CAT_ICON_CHOICES, catColor, walletVars, esc, icon, rp, money, bankChip, brandVars, statusChip, txRow, segmented, pace, empty, field, ago, dayLabel, catIcon, TYPE_ICON } from './dom.js';
import { periodLabel, TYPE_LABEL } from './labels.js';
import { sum, liquidity, balances, budgetFor, periodSummary, periodRows } from '../shared/ledger.js';
import { HOME_WIDGETS, layoutFrom } from './screens.js';
import { SEG_COLORS, journeyChart, dayLabel as shortDay } from './charts.js';
import { coverStyle, typoMark, COVER_CHOICES, choiceStyle, coverChoice } from './covers.js';

const head = (title, extra = '') => `<div class="sheet-head"><span class="eyebrow" id="sheetTitle">${esc(title)}</span><span class="head-actions">${extra}<button class="circle" type="button" data-act="close" aria-label="Close">${icon('x')}</button></span></div>`;
const line = (label, value, cls = '') => `<div class="row-line ${cls}"><span class="tx-body"><strong>${esc(label)}</strong></span><b class="sensitive">${value}</b></div>`;

export function txDetail(ctx, id) {
  const row = ctx.live.transactions.find(r => r.id === id) || ctx.rows.find(r => r.id === id);
  if (!row) return `${head('Transaction')}${empty('Not found', 'It may have been cancelled or removed.')}`;
  const tv = sel.txView(ctx.live, row, new Map(ctx.ops.filter(o => o.source === 'queue').map(o => [o.id, o])));
  const op = row._pending ? ctx.ops.find(o => o.id === row._pending) : null;
  const queued = ctx.state.queue.find(e => e.qid === row._pending);
  const confirmed = !row._pending || ctx.state.queue.some(e => e.qid === row._pending && e.method !== 'monoSaveLive');
  const isPendingCreate = !!(queued && queued.method === 'monoSaveLive');
  const pendingEdit = ctx.state.queue.some(e => e.entry?.p?.id === id && e.method !== 'monoSaveLive');
  const closed = ctx.live.closedPeriods.includes(ctx.periodOfDate(row.date));
  const actions = [];
  if (row.status === 'VOID') actions.push('<span class="badge">Voided. History is kept</span>');
  else {
    if (isPendingCreate) actions.push(`<button class="ghost" type="button" data-act="undo" data-id="${esc(row._pending)}">${icon('undo')}Undo</button>`);
    else { actions.push(`<button class="ghost" type="button" data-act="edit-tx" data-id="${esc(id)}" ${pendingEdit ? 'disabled' : ''}>${icon('edit')}Edit</button>`); actions.push(`<button class="ghost danger" type="button" data-act="void-tx" data-id="${esc(id)}" ${pendingEdit || closed ? 'disabled' : ''}>${icon('trash')}Void</button>`); }
  }
  const evidence = op ? `<div class="evidence st-${op.status.tone}">${statusChip(op.status)}<p class="small">${esc(op.status.sub)}</p>${op.terminal?.check && op.status.key === 'uncertain' ? `<button class="ghost" type="button" data-act="check" data-id="${esc(op.id)}">Check outcome</button>` : ''}${['saved', 'pending', 'uncertain'].includes(op.status.key) ? `<button class="ghost" type="button" data-act="sync-now">Send now</button>` : ''}</div>` : '';
  const fx = row.foreign ? line('Foreign amount', `${esc(row.foreign.currency)} ${esc(String(row.foreign.amount))} × ${esc(String(row.foreign.fx))}`) : '';
  return `${head(TYPE_LABEL[row.type] || 'Transaction')}
    <div class="detail-hero"><span class="tx-icon cat big">${icon(TYPE_ICON[row.type] || catIcon(row.category))}</span><strong>${esc(tv.name)}</strong><span class="money sensitive big ${row.type === 'INCOME' ? 'in' : ''}">${esc((row.type === 'INCOME' ? '+' : '') + rp(row.idr))}</span></div>${evidence}
    <div class="detail-list">${line('Date', esc(dayLabel(row.date, ctx.today)))}${line('Account', bankChip(tv.account) + (tv.to ? ' → ' + bankChip(tv.to) : ''))}${tv.category ? line('Category', esc(tv.category)) : ''}${tv.tags.length ? line('Tagging', esc(tv.tags.join(', '))) : ''}${row.project ? line('Project', esc(ctx.live.projects.find(p => p.id === row.project)?.name || row.project)) : ''}${fx}${row.flags?.historical ? line('Flag', 'Historical') : ''}${closed ? line('Period', 'Closed. Only the note can change') : ''}${line('Identity', `<code>${esc(id)}</code>`)}</div>
    <div class="btn-row wrap">${actions.join('')}</div>`;
}

export function availBreakdown(ctx) {
  const L = ctx.home.liquidity; const b = L.balances;
  const wallets = sel.walletList(ctx.live, ctx.rows).filter(w => !w.liability);
  return `${head('Available to spend')}<div class="detail-hero"><span class="money sensitive big">${esc(rp(L.available))}</span><span class="small">For ${esc(periodLabel(ctx.currentPeriod))}. Uses the current period even when Activity shows another.</span></div>
  <div class="detail-list">${line('Wallet cash', `+${esc(rp(L.cash))}`, 'pos')}${wallets.map(w => `<div class="row-line sub"><span class="tx-body"><small>${bankChip(w)}</small></span><span class="small sensitive">${esc(rp(w.balance))}</span></div>`).join('')}
  ${line('Pocket reserves', `−${esc(rp(L.reserves))}`, 'neg')}${line('Credit card balance', `−${esc(rp(L.cardDebt))}`, 'neg')}${line('Unpaid bills', `−${esc(rp(L.unpaid))}`, 'neg')}${L.bills.map(x => `<div class="row-line sub"><span class="tx-body"><small>${esc(x.name)}</small></span><span class="small sensitive">${esc(rp(x.amount))}</span></div>`).join('')}
  ${line('Available to spend', esc(rp(L.available)), 'total')}</div><p class="small">${esc(rp(L.cash))} − ${esc(rp(L.reserves))} − ${esc(rp(L.cardDebt))} − ${esc(rp(L.unpaid))} = ${esc(rp(L.available))}</p>`;
}

export function periodDetail(ctx, kind) {
  const period = ctx.ui.period; const s = periodSummary(ctx.live, ctx.rows, period);
  if (kind === 'savings') { const a = sel.allocation(ctx.live, ctx.rows, period); return `${head('Savings rate')}<div class="detail-hero"><span class="money big">${a.rate == null ? '—' : a.rate + '%'}</span><span class="small">${a.rate == null ? 'Undefined: no income recorded in this period.' : 'Net allocation ÷ income'} · ${esc(periodLabel(period))}</span></div><div class="detail-list">${a.lines.map(l => line(l.label, (l.amount < 0 ? '−' : '') + esc(rp(Math.abs(l.amount))))).join('')}${line('Net allocation', esc(rp(a.net)), 'total')}${line('Income', esc(rp(a.income)))}</div>`; }
  const type = kind === 'income' ? 'INCOME' : null;
  const list = sel.activityList(ctx.live, ctx.ops, { period }).filter(t => (kind === 'income' ? t.type === 'INCOME' : ['EXPENSE', 'BILL_PAYMENT', 'POCKET_SPEND'].includes(t.type)));
  return `${head(kind === 'income' ? 'Income' : 'Expenses')}<div class="detail-hero"><span class="money sensitive big">${esc(rp(kind === 'income' ? s.income : s.expense))}</span><span class="small">${esc(periodLabel(period))} · ${list.length} transaction${list.length === 1 ? '' : 's'}</span></div><div class="list-in-sheet">${list.map(t => txRow(t)).join('') || empty('Nothing recorded')}</div>`;
}

export function walletDetail(ctx, id, limit = 12) {
  const w = sel.walletList(ctx.live, ctx.rows).find(x => x.id === id); if (!w) return `${head('Account')}${empty('Not found')}`;
  const all = sel.activityList(ctx.live, ctx.ops, { account: id }); const list = all.slice(0, limit); const period = ctx.ui.period;
  const pr = periodRows(ctx.rows, period).filter(r => r.account === id || r.to === id);
  const inc = sum(pr.filter(r => r.type === 'INCOME' && r.account === id)); const spent = sum(pr.filter(r => ['EXPENSE', 'BILL_PAYMENT', 'POCKET_SPEND'].includes(r.type) && r.account === id));
  const tin = sum(pr.filter(r => r.type === 'TRANSFER' && r.to === id)); const tout = sum(pr.filter(r => r.type === 'TRANSFER' && r.account === id));
  return `${head(w.name)}<div class="wallet-hero wl" style="${brandVars(w.brand)};${walletVars(w.brand)}"><span class="wallet-brand">${esc(w.brand)}</span><span class="money sensitive big">${esc(rp(w.balance))}</span><span class="wallet-sub">${w.liability ? `Amount owed${w.limit ? ' · limit ' + esc(rp(w.limit)) : ''}` : 'Available'}</span></div>
  <div class="btn-row wrap"><button class="ghost" type="button" data-act="new" data-type="${w.liability ? 'CARD_PAYMENT' : 'EXPENSE'}" data-account="${esc(w.liability ? '' : id)}" data-to="${esc(w.liability ? id : '')}">${icon('plus')}${w.liability ? 'Pay card' : 'New transaction'}</button>${!w.liability ? `<button class="ghost" type="button" data-act="new" data-type="TRANSFER" data-account="${esc(id)}">Transfer</button><button class="ghost" type="button" data-act="starting" data-id="${esc(id)}">Starting point</button><button class="ghost" type="button" data-act="rename-wallet" data-id="${esc(id)}">Rename</button>` : ''}</div>
  <div class="section-head"><h2>${esc(periodLabel(period))}</h2><span class="small">this account</span></div>
  <div class="trip-kpis"><div><span class="small">Income</span><b class="money sensitive in">${esc(rp(inc))}</b></div><div><span class="small">Spent</span><b class="money sensitive out">${esc(rp(spent))}</b></div><div><span class="small">Transfers in / out</span><b class="money sensitive">${esc(rp(tin))} / ${esc(rp(tout))}</b></div></div>
  <div class="section-head"><h2>Activity</h2><span class="small">${all.length} total</span></div><div class="list-in-sheet">${list.map(t => txRow(t)).join('') || empty('No activity yet')}</div>${all.length > limit ? `<button class="ghost wide" type="button" data-act="wallet-more">Show older (${all.length - limit} more)</button>` : ''}`;
}

export function categoryDetail(ctx, id) {
  const period = ctx.ui.period; const live = ctx.live;
  const top = live.categories.find(c => c.id === id) || { id, name: 'Uncategorized' };
  const d = id === 'uncategorized' ? null : sel.categoryDetail(live, ctx.rows, id, period);
  if (!d) { const list = sel.activityList(live, ctx.ops, { period }).filter(t => !t.row.category && ['EXPENSE'].includes(t.type)); return `${head('Uncategorized')}<div class="list-in-sheet">${list.map(t => txRow(t)).join('') || empty('None')}</div>`; }
  const b = d.budget;
  return `${head(d.category.name)}<div class="detail-hero"><span class="money sensitive big">${esc(rp(d.amount))}</span><span class="small">${esc(periodLabel(period))}${b ? ` · budget <span class="sensitive">${esc(rp(b.amount))}</span> (${b.source === 'period' ? 'this period' : 'default'}${b.mode === 'percent' ? ', ' + b.value + '% of income' : ''})` : ' · no budget'}</span></div>
  ${b ? `${pace(d.pctOfBudget, d.over, d.paceFraction)}<p class="small">${d.over ? `<span class="badge bad">Over by <span class="sensitive">${esc(rp(d.amount - b.amount))}</span></span>` : `<span class="sensitive">${esc(rp(b.amount - d.amount))}</span> left · marker shows how far through the period you are`}</p>` : ''}
  <div class="btn-row wrap"><button class="ghost" type="button" data-act="budget" data-id="${esc(id)}">${b ? 'Edit budget' : 'Set budget'}</button><button class="ghost" type="button" data-act="chart-cat" data-id="${esc(id)}">${icon('chart')}Show in chart</button></div>
  ${d.children.length ? `<div class="section-head"><h2>Subcategories</h2></div>${d.children.map((c, i) => `<div class="row-line"><span class="cat-dot" style="background:${SEG_COLORS[i % SEG_COLORS.length]}"></span><span class="tx-body"><strong>${esc(c.name)}</strong></span><b class="sensitive">${esc(rp(c.amount))}</b></div>`).join('')}` : ''}
  <div class="section-head"><h2>Transactions</h2></div><div class="list-in-sheet">${d.txs.map(r => txRow(sel.txView(live, r, new Map(ctx.ops.filter(o => o.source === 'queue').map(o => [o.id, o]))))).join('') || empty('No transactions in this period')}</div>`;
}

export function budgetForm(ctx, id) {
  const period = ctx.ui.period; const cat = ctx.live.categories.find(c => c.id === id); const cur = budgetFor(ctx.live, id, period, periodSummary(ctx.live, ctx.rows, period).income);
  return `${head(`Budget · ${cat.name}`)}<form id="budgetForm" data-id="${esc(id)}" novalidate>${field('Type', segmented('btype', [['amount', 'Amount'], ['percent', '% of income']], cur?.mode || 'amount'))}
  ${field('Value', `<input id="bVal" inputmode="numeric" value="${esc(cur ? String(cur.value) : '')}" placeholder="0" autocomplete="off">`, { id: 'bVal' })}
  ${field('Applies to', segmented('bscope', [['DEFAULT', 'Every period'], [period, periodLabel(period, true)]], cur?.source === 'period' ? period : 'DEFAULT'))}
  <p class="small">An explicit zero is a real budget. Removing the budget is different.</p><div class="btn-row"><button class="ghost danger" type="button" data-act="budget-remove" data-id="${esc(id)}">Remove</button><button class="primary" type="button" data-act="budget-save" data-id="${esc(id)}">Save budget</button></div></form>`;
}

export function investDetail(ctx, id) {
  const i = sel.investmentList(ctx.live, ctx.rows).find(x => x.id === id); const dir = ctx.state.directs ? Object.values(ctx.state.directs).find(d => d.key === `valuation:${id}`) : null;
  const vals = [...i.valuations].sort((a, b) => (a.at < b.at ? 1 : -1));
  return `${head(i.name)}<div class="detail-hero"><span class="money sensitive big">${esc(rp(i.value))}</span><span class="small">${esc(i.platform)} · capital <span class="sensitive">${esc(rp(i.capital))}</span> · gain <span class="sensitive ${i.gain >= 0 ? 'pos' : 'neg'}">${i.gain >= 0 ? '+' : ''}${esc(rp(i.gain))}</span></span></div>
  ${dir && dir.phase === 'uncertain' ? `<div class="evidence st-warn"><strong>Valuation outcome uncertain</strong><p class="small">The request may be recorded. New valuations for this investment are paused until it is reconciled.</p><div class="btn-row wrap"><button class="ghost" type="button" data-act="reconcile-direct" data-id="${esc(dir.id)}">Check Sheets</button><button class="ghost" type="button" data-act="retry-direct" data-id="${esc(dir.id)}">Retry same request</button></div></div>` : ''}
  <form id="valForm" data-id="${esc(id)}" novalidate><div class="two">${field('New value (IDR)', `<input id="vVal" inputmode="numeric" placeholder="0" autocomplete="off">`, { id: 'vVal' })}${field('Valuation date', `<input id="vAt" type="date" value="${esc(ctx.today)}">`, { id: 'vAt' })}</div>${ctx.dev ? field('Invested capital (optional, IDR)', `<input id="vCapital" inputmode="numeric" value="${esc(i.capital ?? '')}" autocomplete="off">`, { id: 'vCapital' }) : ''}<p class="small">Use a date on or after the latest valuation (${esc(vals[0]?.at || '—')}). Contributions after a valuation add at cost.</p><div class="btn-row"><button class="ghost" type="button" data-act="new" data-type="INVEST" data-investment="${esc(id)}">Add contribution</button><button class="primary" type="button" data-act="val-save" data-id="${esc(id)}">Save valuation</button></div></form>
  ${(() => { const j = sel.investmentJourney(ctx.live, ctx.rows, id); if (!j || !j.vals.length) return ''; const last = j.vals.at(-1); return `<div class="section-head"><h2>Investment journey</h2><span class="small">recorded points only</span></div>${journeyChart(j)}<div class="jr" id="jreadout" aria-live="polite"><strong>${esc(shortDay(last.at))}</strong><span>Value <b class="sensitive">${esc(rp(last.value))}</b></span><span>Invested <b class="sensitive">${esc(rp(last.capital))}</b></span><span class="${last.diff >= 0 ? 'pos' : 'neg'}">Difference <b class="sensitive">${last.diff >= 0 ? '+' : '−'}${esc(rp(Math.abs(last.diff)))}</b></span></div><div class="legend-inline"><span><i class="k cur"></i>Portfolio value (recorded)</span><span><i class="k jcap"></i>Invested capital</span></div><p class="small">Difference is recorded value minus contributions to that date. It is not an annualised return, and no prices are estimated between valuations.${j.afterLast ? ` ${esc(rp(j.afterLast))} contributed after the last valuation is counted at cost.` : ''}</p>`; })()}
  <div class="section-head"><h2>Valuation history</h2></div>${(() => { const jv = sel.investmentJourney(ctx.live, ctx.rows, id); return vals.map(v => { const jj = jv && jv.vals.find(x => x.at === v.at); return `<div class="row-line"><span class="tx-body"><strong>${esc(v.at)}</strong>${jj ? `<small>Invested ${esc(rp(jj.capital))} · ${jj.diff >= 0 ? '+' : '−'}${esc(rp(Math.abs(jj.diff)))}</small>` : ''}</span><b class="sensitive">${esc(rp(v.value))}</b></div>`; }).join(''); })()}
  <div class="section-head"><h2>Contributions</h2></div>${sel.activityList(ctx.live, ctx.ops, { type: 'INVEST' }).filter(t => t.row.investment === id).map(t => txRow(t)).join('') || empty('None yet')}`;
}

export function pocketDetail(ctx, id) {
  const p = sel.pocketList(ctx.live, ctx.rows).find(x => x.id === id); if (!p) return `${head('Pocket')}${empty('Not found')}`;
  return `${head(p.name)}<div class="detail-hero"><span class="money sensitive big">${esc(rp(p.balance))}</span><span class="small">Target <span class="sensitive">${esc(rp(p.target))}</span> · held in ${bankChip(ctx.live.wallets.find(w => w.id === p.accountId))}</span></div>${pace(p.pct, false, null)}
  <div class="btn-row wrap"><button class="ghost" type="button" data-act="new" data-type="POCKET_ADD" data-pocket="${esc(id)}">Add</button><button class="ghost" type="button" data-act="new" data-type="POCKET_RELEASE" data-pocket="${esc(id)}">Release</button><button class="ghost" type="button" data-act="new" data-type="POCKET_SPEND" data-pocket="${esc(id)}">Spend</button><button class="ghost" type="button" data-act="pocket-edit" data-id="${esc(id)}">Edit name &amp; target</button><button class="ghost danger" type="button" data-act="archive-pocket" data-id="${esc(id)}">Archive</button></div>
  <p class="small">Archive needs a zero balance and no active project link; Sheets decides.</p><div class="section-head"><h2>History</h2></div><div class="list-in-sheet">${sel.activityList(ctx.live, ctx.ops, { limit: 40 }).filter(t => t.row.pocket === id).slice(0, 10).map(t => txRow(t)).join('') || empty('No history')}</div>`;
}

export function projectDetail(ctx, id) {
  const t = sel.tripState(ctx.live, ctx.rows, id); if (!t) return `${head('Project')}${empty('Not found')}`;
  const pr = t.project; const v = sel.projectView(ctx.live, ctx.rows, id); const idr = pr.currency === 'IDR';
  const stateLine = t.state === 'before' ? `Departs in ${t.daysToGo} day${t.daysToGo === 1 ? '' : 's'}` : t.state === 'during' ? `Day ${t.day} of ${t.days}` : 'Completed';
  const max = Math.max(1, ...t.daily.map(d => d.amount));
  const spentByPlan = pr.plan.map(l => ({ ...l }));
  const opsMap = new Map(ctx.ops.filter(o => o.source === 'queue').map(o => [o.id, o]));
  const rem = `${t.over ? 'Over ' : 'Left '}${rp(Math.abs(t.remaining))}`;
  const tv = (ctx.ui && ctx.ui.tripView) || 'total';
  const avg = t.state === 'before' ? 0 : Math.round(t.spent / Math.max(1, t.state === 'during' ? t.day : t.days)); const peak = Math.max(0, ...t.daily.map(d => d.amount));
  const daily = t.state === 'during' ? [['Allowance today', Math.round(t.allowance), 1], ['Spent today', t.todaySpent], ['Average per day', avg]] : t.state === 'before' ? [['Planned per day', Math.round(t.plannedAllowance), 1], ['Pre-trip spending', t.preSpent], ['Budget', pr.budget]] : [['Average per day', avg, 1], ['Planned per day', Math.round(t.plannedAllowance)], ['Highest day', peak]];
  const picker = `<div class="cover-pick" role="radiogroup" aria-label="Cover">${COVER_CHOICES.map(([k, l]) => `<button type="button" class="cp-opt" role="radio" aria-checked="${coverChoice(pr) === k}" data-act="cover-pick" data-id="${esc(pr.id)}" data-c="${k}"><i style="${choiceStyle(pr, k)}"></i><span>${l}</span></button>`).join('')}<button type="button" class="cp-opt" disabled aria-disabled="true" title="Photo upload is connected later, through the validated storage contract"><i class="cp-up">${icon('upload')}</i><span>Photo</span></button></div>`;
  return `<div class="trip-bar" aria-hidden="true"><strong>${esc(pr.name)}</strong><span class="money sensitive">${esc(rem)}</span></div><div class="cover-hero" style="${coverStyle(pr)}" data-cover="${esc(pr.id)}">${typoMark(pr)}<div class="cover-shade"></div><div class="cover-text"><span class="eyebrow on-cover">${esc(stateLine)}</span><strong class="cover-name">${esc(pr.name)}</strong><span class="cover-sub">${esc(pr.destination || '')}${pr.destination ? ' · ' : ''}${esc(tripDates(pr))}</span></div><button class="circle cover-close" type="button" data-act="close" aria-label="Close">${icon('x')}</button></div>
  ${picker}
  <div class="seg trip-seg" role="radiogroup" aria-label="Budget view" data-seg="tripview"><i class="seg-ind" aria-hidden="true"></i><button type="button" role="radio" aria-checked="${tv === 'total'}" data-value="total">Total budget</button><button type="button" role="radio" aria-checked="${tv === 'daily'}" data-value="daily">Daily budget</button></div>
  <div class="kpi-stack" data-mode="${tv}"><div class="trip-kpis k-total"><div><span class="small">${t.over ? 'Over budget' : 'Remaining'}</span><strong class="money sensitive big ${t.over ? 'out' : ''}">${esc(rp(Math.abs(t.remaining)))}</strong></div><div><span class="small">Spent</span><strong class="money sensitive">${esc(rp(t.spent))}</strong></div><div><span class="small">Budget</span><strong class="money sensitive">${esc(rp(pr.budget))}</strong></div></div>
  <div class="trip-kpis k-daily" aria-hidden="${tv !== 'daily'}">${daily.map(([l, v, big]) => `<div><span class="small">${esc(l)}</span><strong class="money sensitive${big ? ' big' : ''}">${esc(rp(v))}</strong></div>`).join('')}</div></div>
  ${pace(t.util, t.over, t.state === 'during' ? t.day / t.days : null)}<p class="small util">${Math.round(t.util)}% of budget used${t.state === 'during' ? ` · today ${esc(rp(t.todaySpent))} · allowance ${esc(rp(Math.round(t.allowance)))}/day` : t.state === 'before' ? ` · pre-trip spending ${esc(rp(t.preSpent))} · planned ${esc(rp(Math.round(t.plannedAllowance)))}/day` : ''}</p>
  <div class="section-head"><h2>Daily spending</h2></div><div class="day-bars" role="img" aria-label="Spending per trip day">${t.daily.map(d => `<span class="db${d.future ? ' fut' : ''}" title="${esc(d.date)}"><i style="height:${d.future ? 0 : Math.max(d.amount ? 4 : 0, (d.amount / max) * 100)}%"></i><em>${Number(d.date.slice(8))}</em></span>`).join('')}</div>
  <div class="section-head"><h2>Budget plan</h2></div>${spentByPlan.map(l => `<div class="row-line"><span class="tx-body"><strong>${esc(l.label)}</strong></span><button class="link sensitive" type="button" data-act="plan-edit" data-project="${esc(id)}" data-line="${esc(l.id)}" data-amount="${l.amount}">${esc(rp(l.amount))}</button></div>`).join('')}
  <div class="section-head"><h2>By category</h2></div>${t.categories.map(c => `<div class="row-line"><span class="tx-icon cat" style="--c:${catColor(c.name)}">${icon('tag')}</span><span class="tx-body"><strong>${esc(c.name)}</strong><small>${Math.round(t.spent ? (c.amount / t.spent) * 100 : 0)}%</small></span><b class="sensitive">${esc(rp(c.amount))}</b></div>`).join('') || empty('No trip spending yet')}
  ${t.foreign ? `<div class="section-head"><h2>Currency</h2></div><div class="detail-list">${line(`Total in ${esc(t.foreign.currency)}`, `${esc(t.foreign.currency)} ${t.foreign.total.toLocaleString('en-US')}`)}${line('Rates applied', esc(t.foreign.rates.map(r => `1 ${pr.currency} = Rp ${r}`).join(', ') || '—'))}${line('Default rate for new entries', pr.fxDefault ? `Rp ${esc(String(pr.fxDefault))}` : '—')}</div><p class="small">Each transaction keeps the rate it was recorded with; changing the default never re-prices history.</p>` : ''}
  <div class="btn-row wrap"><button class="ghost" type="button" data-act="new" data-type="EXPENSE" data-project="${esc(id)}">${icon('plus')}Trip expense</button><button class="ghost" type="button" data-act="export-project" data-id="${esc(id)}">${icon('download')}Export CSV</button><button class="ghost" type="button" data-act="project-budget" data-id="${esc(id)}">Edit budget</button></div>
  <div class="section-head"><h2>Transactions</h2><span class="small">${v.rows.length}</span></div><div class="list-in-sheet">${[...v.rows].sort((a, b) => (a.date < b.date ? 1 : -1)).map(r => txRow(sel.txView(ctx.live, r, opsMap))).join('') || empty('No trip expenses yet')}</div>`;
}
const tripDates = p => { const f = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); return `${f.format(new Date(`${p.start}T00:00:00Z`))} – ${f.format(new Date(`${p.end}T00:00:00Z`))}`; };

const OPT = (act, id, l, cls = 'ghost') => `<button class="${cls}" type="button" data-act="${act}" data-id="${esc(id)}">${esc(l)}</button>`;
export function syncCenter(ctx, now) {
  const S = ctx.state; const sm = S.summary; const ops = S.ops; const busy = !!S.active;
  const att = ops.filter(o => ['attention', 'rejected', 'uncertain'].includes(o.status.key));
  const flight = ops.filter(o => ['pending', 'submitting', 'awaiting'].includes(o.status.key));
  const saved = ops.filter(o => o.status.key === 'saved');
  const done = ops.filter(o => ['cancelled'].includes(o.status.key));
  const actions = o => {
    const a = []; const k = o.status.key;
    if (o.source === 'queue') {
      if (['uncertain'].includes(k) && o.terminal.check) a.push(OPT('check', o.id, 'Check outcome'));
      if (['uncertain', 'pending', 'saved'].includes(k) && o.terminal.retrySameId) a.push(OPT(ctx.dev && k === 'uncertain' ? 'retry-queue' : 'sync-now', o.id, ctx.dev && k !== 'uncertain' ? 'Sync now' : 'Retry same request'));
      if (k === 'uncertain' && o.terminal.reconcile === 'budget') a.push(OPT('reconcile', o.id, 'Reconcile with Sheets'));
      if (['saved', 'pending', 'attention', 'uncertain'].includes(k)) a.push(OPT('undo', o.id, k === 'uncertain' ? 'Cancel…' : 'Undo', 'ghost danger'));
    }
    if (o.source === 'recovery') { a.push(OPT('check', o.id, 'Check outcome')); a.push(OPT('retry-direct-intent', o.id, 'Retry same request')); if (!ctx.dev) a.push(OPT('cancel-direct', o.id, 'Cancel…', 'ghost danger')); }
    if (o.source === 'direct' && k === 'uncertain') { a.push(OPT('reconcile-direct', o.id, 'Check Sheets')); a.push(OPT('retry-direct', o.id, 'Retry same request')); }
    if (o.archived) { if (o.draftable) a.push(OPT('open-draft', o.id, 'Open draft')); a.push(OPT('dismiss', o.id, 'Dismiss', 'ghost')); }
    return a.join('');
  };
  const opRow = o => `<li class="op st-${o.status.tone}" data-key="${esc(o.id)}"><div class="op-top"><strong>${esc(o.family)}${o.label && o.label !== o.family ? ' · ' + esc(o.label) : ''}</strong>${o.amount ? `<span class="small sensitive">${esc(rp(o.amount))}</span>` : ''}</div>${statusChip(o.status)}<p class="small">${esc(o.status.sub)}</p><p class="small mono">${esc(o.id)}${o.at ? ' · ' + esc(ago(o.at, now)) : ''}${o.hasMarker ? ' · dispatch marker' : ''}</p><div class="btn-row wrap">${actions(o)}</div></li>`;
  const group = (t, l) => l.length ? `<div class="section-head"><h2>${esc(t)}</h2><span class="small">${l.length}</span></div><ul class="ops">${l.map(opRow).join('')}</ul>` : '';
  const recent = S.recent.slice(0, 5);
  return `${head('Sync Center', `<button class="circle" type="button" data-act="export-queue" aria-label="Export private queue">${icon('download')}</button>`)}
  <div class="sync-hero st-${({ ok: 'ok', pending: 'info', active: 'info', warn: 'warn', attention: 'bad' })[sm.level]}"><div class="sync-hero-top">${icon(sm.level === 'ok' ? 'check' : sm.level === 'attention' ? 'alert' : sm.level === 'warn' ? 'clock' : 'sync', sm.level === 'active' ? 'spin' : '')}<strong>${esc(sm.title)}</strong></div><p>${esc(sm.detail)}</p>
    <dl class="kv"><div><dt>Last verified</dt><dd>${S.checkpoint.value?.verifiedAt084 ? esc(ago(S.checkpoint.value.verifiedAt084, now)) : 'never'}</dd></div><div><dt>Oldest unsent</dt><dd>${sm.oldestAt ? esc(ago(sm.oldestAt, now)) : '—'}</dd></div><div><dt>Checkpoint</dt><dd>${esc(S.checkpoint.provenance)}</dd></div><div><dt>Storage</dt><dd>${S.health === 'ok' ? 'readable' : 'unreadable'}</dd></div><div><dt>Smart Sync</dt><dd>${S.prefs?.smart ? 'on (preview)' : 'off'}</dd></div></dl>
    <div class="btn-row"><button class="primary" type="button" data-act="sync-now" ${busy ? 'disabled' : ''}>${busy ? 'Working…' : 'Sync now'}</button><button class="ghost" type="button" data-act="refresh" ${busy ? 'disabled' : ''}>Refresh only</button></div></div>
  ${group('Needs attention', att)}${group('In progress', flight)}${group('Saved on this device', saved)}${group('Cancelled', done)}
  ${recent.length ? `<div class="section-head"><h2>Recently confirmed</h2></div><ul class="ops quiet">${recent.map(r => `<li><span class="small">${icon('check')} ${esc(r.label)} · ${esc(ago(r.at, now))}</span></li>`).join('')}</ul>` : ''}
  ${S.notices.length ? `<div class="section-head"><h2>Messages</h2></div><ul class="ops quiet">${S.notices.slice(-4).reverse().map(n => `<li><span class="small st-${n.tone === 'warn' ? 'warn' : 'neutral'}-text">${esc(n.text)}</span></li>`).join('')}</ul>` : ''}
  ${!ops.length ? empty('Nothing waiting', 'Everything on this device matches the last verified checkpoint.') : ''}
  <p class="small note">${icon('info')}Local saving is not Sheets confirmation. A timer that runs out only means no answer yet; it never cancels anything.</p>`;
}

export function settings(ctx) {
  const p = ctx.state.prefs || {}; const u = ctx.ui;
  return `${head('Settings')}
  ${field('Theme', segmented('theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], u.theme))}
  ${field('Motion', segmented('motion', [['system', 'System'], ['reduce', 'Reduced'], ['full', 'Full']], u.motion))}
  <label class="switch"><span><strong>Hide amounts</strong><small>Blurs every money value</small></span><input type="checkbox" data-act="privacy-toggle" ${u.privacy ? 'checked' : ''} role="switch"></label>
  <label class="switch"><span><strong>Haptics</strong><small>Light taps on chart scrub and save (device support varies)</small></span><input type="checkbox" data-act="vib-toggle" ${p.vibration !== false ? 'checked' : ''} role="switch"></label>
  ${ctx.dev ? '<p class="small">DEV uses manual sync. Balances show confirmed Sheets values.</p>' : field('Sync', segmented('syncmode', [['manual', 'Manual'], ['interval', 'Every few minutes']], p.syncMode || 'manual'))}
  <label class="switch"><span><strong>Smart Sync (preview)</strong><small>Off by default. Uses a byte-exact prefix check and always falls back to a full view.</small></span><input type="checkbox" data-act="smart-toggle" ${ctx.dev ? 'disabled' : ''} ${p.smart ? 'checked' : ''} role="switch"></label>
  ${field('Language', segmented('lang', [['en', 'English'], ['id', 'Bahasa Indonesia']], p.lang || 'en'))}<p class="small">The preference is stored. Only English strings exist in this synthetic build.</p>
  <div class="btn-row wrap"><button class="ghost" type="button" data-act="customize-home">${icon('layout')}Customize Home</button><button class="ghost" type="button" data-act="export-xlsx">${icon('download')}Export Excel workbook</button><button class="ghost" type="button" data-act="diagnostics">${icon('info')}Storage diagnostics</button><button class="ghost" type="button" data-act="manage">${icon('tag')}Categories &amp; targets</button>${typeof __MONO_GAS_DEV__ !== 'undefined' && __MONO_GAS_DEV__ ? '' : `<button class="ghost" type="button" data-act="lab">${icon('flask')}Scenario Lab</button>`}</div>
  <p class="synthetic-note">${icon('flask')}${ctx.dev ? 'Isolated Apps Script DEV. Transaction creation, ordinary corrections, notes, budgets, queue recovery and valuation are enabled. Other mutations await parity validation.' : 'MONO 1.0 synthetic build. Not connected to Google Sheets or to any production storage.'}</p>`;
}

export function customize(ctx) {
  const lay = layoutFrom(ctx.state.prefs || {}); const name = Object.fromEntries(HOME_WIDGETS);
  return `${head('Customize Home')}<p class="small">Turn sections on or off, drag the handle to reorder (or use the arrows). Changes apply to Home immediately and are saved with your device preferences.</p><ul class="cust">${lay.map((l, i) => `<li class="cust-row" data-id="${esc(l.id)}"><span class="grip" role="img" aria-label="Drag to reorder ${esc(name[l.id])}">${icon('grip')}</span><span class="tx-body"><strong>${esc(name[l.id])}</strong></span><button class="circle sm" type="button" data-act="cust-move" data-id="${esc(l.id)}" data-d="-1" aria-label="Move ${esc(name[l.id])} up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="circle sm" type="button" data-act="cust-move" data-id="${esc(l.id)}" data-d="1" aria-label="Move ${esc(name[l.id])} down" ${i === lay.length - 1 ? 'disabled' : ''}>${icon('down')}</button><input type="checkbox" role="switch" data-act="cust-toggle" data-id="${esc(l.id)}" ${l.hidden ? '' : 'checked'} aria-label="Show ${esc(name[l.id])}"></li>`).join('')}</ul><button class="ghost" type="button" data-act="cust-reset">Reset to default</button>`;
}

export function diagnostics(ctx, raw) {
  const rows = raw.map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${v == null ? '—' : v.length} B</td></tr>`).join('');
  return `${head('Storage diagnostics')}<p class="small">Scoped keys on this device. Values are not shown; export from Sync Center for the queue.</p><table class="diag"><tbody>${rows || '<tr><td>No keys</td></tr>'}</tbody></table><div class="btn-row"><button class="ghost" type="button" data-act="export-all">${icon('download')}Export raw records</button></div>`;
}
export const setupInfo = () => `${head('First-time setup')}<p>New installs are initialised in Apps Script by running <code>initializeDatabase</code> yourself. MONO never runs initialization or reset from a failed start.</p><ol class="steps"><li>Open the Apps Script project bound to your spreadsheet.</li><li>Run the initialization function once and authorise it.</li><li>Deploy the web app and open it. MONO will connect and cache a verified checkpoint.</li></ol><p class="small">This synthetic build always starts with a configured demo database, so this page is informational.</p>`;

const faultBtn = (id, l, sub = '') => `<button class="lab-btn" type="button" data-act="lab-fault" data-id="${id}"><strong>${esc(l)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
export function lab(ctx, world, now) {
  const log = world.backend.log.slice(-8).reverse(); const armed = world.backend.faults.filter(f => f.times > 0);
  return `${head('Scenario Lab')}<p class="synthetic-note">${icon('flask')}Synthetic only. These controls change the pretend server, storage and clock, so you can watch how the app behaves.</p>
  <div class="section-head"><h2>Next sync request</h2><button class="link" type="button" data-act="lab-clear">Clear armed</button></div>
  <div class="lab-grid">${faultBtn('lose-after', 'Lose response', 'server commits, answer lost')}${faultBtn('lose-before', 'Lose request', 'never reaches server')}${faultBtn('http0', 'Connection failure', 'HTTP 0 after commit')}${faultBtn('busy', 'Server busy', 'lock contention, nothing done')}${faultBtn('delay', 'Slow reply (60 s)', 'use +50 s to see soft timer')}${faultBtn('partial', 'Partial success', 'first item ok, next rejected')}${faultBtn('malformed', 'Malformed reply', '')}${faultBtn('wrong-receipt', 'Wrong receipt', 'unknown id')}${faultBtn('stale', 'Stale snapshot', 'older view returned')}${faultBtn('after-start', 'Fail after START', 'corrections only')}${faultBtn('val-lose', 'Lose valuation reply', 'direct operation')}${faultBtn('refresh-lose', 'Lose refresh', 'empty request')}</div>
  <div class="section-head"><h2>Device &amp; coordination</h2></div><div class="lab-grid">${faultBtn('quota', 'Next write fails (quota)', '')}${faultBtn('read-fail', 'Reads fail once', '')}${faultBtn('cp-fail', 'Checkpoint write fails', '')}${faultBtn('lock-off', 'Locks unavailable', 'toggle')}${faultBtn('lock-busy', 'Another tab holds lock', 'toggle')}${faultBtn('reload', 'Reload page', 'simulate reopen')}</div>
  <div class="section-head"><h2>Other devices &amp; time</h2></div><div class="lab-grid">${faultBtn('ext-edit', 'Other device edits a row', 'stale signatures')}${faultBtn('ext-two', 'Other tab saves 2 pending', '')}${faultBtn('ext-close', 'Close current period', 'on the server only')}${faultBtn('t10', '+10 s', '')}${faultBtn('t50', '+50 s', '')}${faultBtn('t7m', '+7 min', 'hard deadline')}</div>
  ${field('Server latency', `<input type="range" min="0" max="3000" step="100" value="${world.backend.state.latency}" data-act="lab-latency" aria-label="Server latency in milliseconds"><span class="small" id="latV">${world.backend.state.latency} ms</span>`)}
  <div class="section-head"><h2>Armed</h2></div><p class="small">${armed.length ? armed.map(f => esc(`${f.method || 'any'}:${f.point}:${f.effect || ''}`)).join(' · ') : 'Nothing armed'}</p>
  <div class="section-head"><h2>Server truth</h2><span class="small">${world.backend.db.transactions.length} rows · rev ${world.backend.db.rev}</span></div>
  <table class="diag"><tbody>${log.map(l => `<tr><td><code>${esc(l.method.replace('mono', ''))}</code></td><td>${esc(l.outcome)}</td><td>${l.committed ? 'committed' : l.reached ? 'no change' : 'not reached'}</td></tr>`).join('') || '<tr><td>No calls yet</td></tr>'}</tbody></table>
  <div class="btn-row"><button class="ghost danger" type="button" data-act="lab-reset">Reset synthetic data</button></div>`;
}

export function walletForm() { return `${head('Add account')}<form id="walletForm" novalidate>${field('Name', `<input id="wName" maxlength="40" placeholder="Sample Cash" autocomplete="off">`, { id: 'wName' })}${field('Brand', `<select id="wBrand"><option>Other</option><option>BCA</option><option>Mandiri</option><option>blu</option><option>Jenius</option><option>Jago</option><option>GoPay</option><option>Bibit</option></select>`, { id: 'wBrand' })}${field('Opening balance (IDR)', `<input id="wOpen" inputmode="numeric" placeholder="0" autocomplete="off">`, { id: 'wOpen' })}<button class="primary" type="button" data-act="wallet-save">Add account</button></form>`; }
export const startingForm = (ctx, id) => { const w = sel.walletList(ctx.live, ctx.rows).find(x => x.id === id); return `${head('Starting point')}<p class="small">Sets the expected position for <strong>${esc(w.name)}</strong>. Currently <span class="sensitive">${esc(rp(w.balance))}</span>. Sheets rejects it if the balance changed since you opened this.</p><form id="startForm" data-id="${esc(id)}" novalidate>${field('Correct balance (IDR)', `<input id="sVal" inputmode="numeric" value="${w.balance}" autocomplete="off">`, { id: 'sVal' })}<button class="primary" type="button" data-act="start-save" data-id="${esc(id)}">Save starting point</button></form>`; };
export const pocketEditForm = (ctx, id) => { const k = ctx.live.pockets.find(x => x.id === id); if (!k) return `${head('Pocket')}${empty('Not found')}`; return `${head('Edit pocket')}<form id="pocketForm" novalidate autocomplete="off"><div class="field"><label class="eyebrow" for="pkName">Name</label><input id="pkName" maxlength="40" value="${esc(k.name)}"></div><div class="field"><label class="eyebrow" for="pkTarget">Target (IDR)</label><input id="pkTarget" inputmode="numeric" value="${esc(String(k.target || 0))}"></div></form><p class="small">Saved as a queued configuration change; the synthetic server confirms it.</p><div class="sheet-actions"><button class="primary" type="button" data-act="pocket-save" data-id="${esc(id)}">Save</button></div>`; };
export const renameForm = (ctx, id) => { const w = ctx.live.wallets.find(x => x.id === id); return `${head('Rename account')}<form id="renameForm" data-id="${esc(id)}" novalidate>${field('Name', `<input id="rName" value="${esc(w.name)}" maxlength="40" autocomplete="off">`, { id: 'rName' })}<button class="primary" type="button" data-act="rename-save" data-id="${esc(id)}">Save</button></form>`; };
export const planForm = (p) => `${head('Plan line')}<form id="planForm" data-project="${esc(p.project)}" data-line="${esc(p.line)}" novalidate>${field('Amount (IDR)', `<input id="pAmt" inputmode="numeric" value="${esc(p.amount)}" autocomplete="off">`, { id: 'pAmt' })}<button class="primary" type="button" data-act="plan-save">Save plan line</button></form>`;
export const projectBudgetForm = (ctx, id) => { const p = ctx.live.projects.find(x => x.id === id); return `${head('Project budget')}<form id="pbForm" data-id="${esc(id)}" novalidate>${field('Budget (IDR)', `<input id="pbVal" inputmode="numeric" value="${p.budget}" autocomplete="off">`, { id: 'pbVal' })}<p class="small">Saved against revision ${p.revision}. A concurrent change is refused.</p><button class="primary" type="button" data-act="pb-save">Save</button></form>`; };

export function manage(ctx) {
  const live = ctx.live; const tops = live.categories.filter(c => !c.parent); const t = live.groupTargets || {};
  const catRow = (c, sub) => `<div class="row-line${sub ? ' sub' : ''}${c.archived ? ' is-archived' : ''}">${sub ? '' : `<span class="tx-icon cat" style="--c:${catColor(c.id)}" aria-hidden="true">${icon(catIcon(c.id))}</span>`}<span class="tx-body"><strong>${esc(c.name)}</strong><small>${c.type === 'INCOME' ? 'Income' : 'Expense'}${c.archived ? ' · archived' : ''}</small></span>${sub ? '' : `<button class="link" type="button" data-act="cat-style" data-id="${esc(c.id)}">Style</button>`}<button class="link" type="button" data-act="cat-rename" data-id="${esc(c.id)}">Rename</button><button class="link" type="button" data-act="cat-toggle" data-id="${esc(c.id)}" data-op="${c.archived ? 'restore' : 'archive'}">${c.archived ? 'Restore' : 'Archive'}</button></div>`;
  return `${head('Categories, contexts, targets')}
  <div class="section-head"><h2>Categories</h2></div>${tops.map(c => catRow(c, false) + live.categories.filter(x => x.parent === c.id).map(x => catRow(x, true)).join('')).join('')}
  <form id="catForm" novalidate>${field('New category', `<input id="mcName" maxlength="40" placeholder="e.g. Sample Hobby" autocomplete="off">`, { id: 'mcName' })}${field('Parent', `<select id="mcParent"><option value="">Top level</option>${tops.filter(c => c.type === 'EXPENSE' && !c.archived).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>`, { id: 'mcParent' })}<button class="ghost" type="button" data-act="cat-add">${icon('plus')}Add category</button></form>
  <div class="section-head"><h2>Context tags</h2></div>${live.contexts.map(c => `<div class="row-line${c.archived ? ' is-archived' : ''}"><span class="tx-body"><strong>${esc(c.name)}</strong><small>${c.archived ? 'archived' : 'active'}</small></span><button class="link" type="button" data-act="ctx-rename" data-id="${esc(c.id)}">Rename</button><button class="link" type="button" data-act="ctx-toggle" data-id="${esc(c.id)}" data-op="${c.archived ? 'restore' : 'archive'}">${c.archived ? 'Restore' : 'Archive'}</button></div>`).join('')}
  <form id="ctxForm" novalidate>${field('New context', `<input id="mxName" maxlength="30" placeholder="e.g. Sample Trip" autocomplete="off">`, { id: 'mxName' })}<button class="ghost" type="button" data-act="ctx-add">${icon('plus')}Add context</button></form>
  <div class="section-head"><h2>Group targets</h2><span class="small">must total 100</span></div>
  <form id="targetForm" novalidate><div class="two three">${['needs', 'wants', 'savings'].map(k => field(k[0].toUpperCase() + k.slice(1) + ' %', `<input id="gt_${k}" inputmode="numeric" value="${esc(String(t[k] ?? 0))}" autocomplete="off">`, { id: `gt_${k}` })).join('')}</div><button class="primary" type="button" data-act="targets-save">Save targets</button></form>`;
}

// Category style: colour and icon are one setting per top-level category and follow it on every screen. Stored as a device preference.
export function catStyle(ctx, id) {
  const c = ctx.live.categories.find(x => x.id === id); if (!c) return `${head('Category style')}${empty('Category not found')}`;
  const col = catColor(id); const ic = catIcon(id);
  return `${head('Category style')}<div class="cs-preview"><span class="tx-icon cat big" style="--c:${col}" aria-hidden="true">${icon(ic)}</span><strong>${esc(c.name)}</strong></div>
  <div class="field"><label class="eyebrow" for="csName">Name</label><div class="btn-row"><input id="csName" maxlength="40" value="${esc(c.name)}" autocomplete="off"><button class="ghost" type="button" data-act="cs-name" data-id="${esc(id)}">Save name</button></div></div>
  <div class="field"><span class="eyebrow">Colour</span><div class="swatches" role="radiogroup" aria-label="Category colour">${CAT_SWATCHES.map(s => `<button type="button" class="swatch" role="radio" aria-checked="${s.toLowerCase() === col.toLowerCase()}" aria-label="Colour ${s}" data-act="cs-color" data-id="${esc(id)}" data-c="${s}" style="--c:${s}"></button>`).join('')}</div></div>
  <div class="field"><span class="eyebrow">Icon</span><div class="icon-grid" role="radiogroup" aria-label="Category icon">${CAT_ICON_CHOICES.map(n => `<button type="button" class="ic-choice" role="radio" aria-checked="${n === ic}" aria-label="Icon ${n}" data-act="cs-icon" data-id="${esc(id)}" data-i="${n}">${icon(n)}</button>`).join('')}</div></div>
  <p class="small">The same colour and icon are used in Budgets, Insights, Activity, forms and this list. Saved as a device preference.</p>
  <button class="ghost" type="button" data-act="cs-reset" data-id="${esc(id)}">Reset to default</button>`;
}

// View layer · screen renderers. Read-only over `ctx` (selector output). They return HTML strings; events are delegated in main.js
// and dispatch commands by stable id. Nothing here touches storage, snapshots, queues or recovery records.
import * as sel from '../state/selectors.js';
import { esc, icon, rp, money, bankChip, brandVars, walletVars, txRow, segmented, section, empty, pace, groupByDate, dayLabel, statusChip, catIcon, catColor, ago } from './dom.js';
import { donut, monthly, readout, sparkline, SEG_COLORS } from './charts.js';
import { periodLabel, periodRange, TYPE_LABEL } from './labels.js';
import { coverStyle, typoMark } from './covers.js';
import { sum } from '../shared/ledger.js';
import { shiftPeriod } from '../shared/period.js';

export const HOME_WIDGETS = [['quick', 'Quick actions'], ['pulse', 'Financial Pulse'], ['wallets', 'My wallets'], ['trip', 'Projects & Travel'], ['spending', 'Spending breakdown'], ['income', 'Income breakdown'], ['recent', 'Recent activity'], ['budgets', 'Budgets'], ['bills', 'Upcoming bills'], ['pockets', 'Savings allocation'], ['invest', 'Investments']];
// Quick actions is no longer in the default Home (redundant with the + button) but stays an optional widget; a saved layout that shows it is respected.
export const defaultLayout = () => HOME_WIDGETS.map(([id]) => ({ id, hidden: id === 'quick' }));
export function layoutFrom(prefs) {
  const saved = Array.isArray(prefs.home) ? prefs.home : null; const base = defaultLayout();
  if (!saved) return base;
  const known = new Set(base.map(b => b.id)); const out = saved.filter(s => s && known.has(s.id)).map(s => ({ id: s.id, hidden: !!s.hidden }));
  for (const b of base) if (!out.some(o => o.id === b.id)) out.push(b);
  return out;
}

export function syncChip(summary, now, lastVerified) {
  const t = { ok: 'ok', pending: 'info', active: 'info', warn: 'warn', attention: 'bad' }[summary.level] || 'neutral';
  const ic = summary.level === 'ok' ? 'check' : summary.level === 'attention' ? 'alert' : summary.level === 'warn' ? 'clock' : 'sync';
  const text = summary.level === 'ok' ? `Synced${lastVerified ? ' · ' + ago(lastVerified, now) : ''}` : summary.title;
  return `<button class="sync-chip st-${t}" type="button" data-act="sync-center" aria-label="Sync status: ${esc(summary.title)}. Open Sync Center">${icon(ic, summary.level === 'active' ? 'spin' : '')}<span>${esc(text)}</span></button>`;
}

function quick(ctx) {
  const q = [['EXPENSE', 'Expense', 'up'], ['INCOME', 'Income', 'down'], ['TRANSFER', 'Transfer', 'swap'], ['BILL_PAYMENT', 'Pay bill', 'bolt'], ['CARD_PAYMENT', 'Pay card', 'card']];
  return `<div class="quick" data-widget="quick" role="group" aria-label="Quick actions">${q.map(([t, l, ic]) => `<button type="button" class="qa" data-act="new" data-type="${t}"><span class="qa-ic">${icon(ic)}</span>${esc(l)}</button>`).join('')}</div>`;
}
// Financial Pulse: only facts from existing data, at most four lines, hidden entirely when nothing qualifies.
const PULSE_IC = { over: 'alert', vs: 'trend', inc: 'up', bill: 'bolt', pocket: 'pocket', trip: 'plane' };
function pulse(ctx) {
  const f = sel.financialPulse(ctx.live, ctx.rows, ctx.currentPeriod, ctx.today); if (!f.items.length) return '';
  const row = i => { const inner = `<span class="tx-icon cat pulse-ic ${i.tone}" aria-hidden="true">${icon(PULSE_IC[i.id] || 'info')}</span><span class="tx-body"><strong>${esc(i.text)}</strong></span>${i.amount != null ? `<b class="sensitive">${esc(rp(i.amount))}</b>` : ''}`;
    if (i.act === 'project') return `<button class="pulse-row" type="button" data-act="project" data-id="${esc(i.ref)}">${inner}</button>`;
    if (i.act === 'insights' || i.act === 'wealth') return `<button class="pulse-row" type="button" data-act="tab" data-tab="${i.act}">${inner}</button>`;
    return `<div class="pulse-row">${inner}</div>`; };
  return `<section class="card fpulse" data-widget="pulse" aria-label="Financial Pulse"><div class="sec"><h2>Financial Pulse</h2><button class="link" type="button" data-act="pulse-hide">Hide</button></div>${f.items.map(row).join('')}</section>`;
}
function wallets(ctx) {
  const list = sel.walletList(ctx.live, ctx.rows);
  return `<section data-widget="wallets" aria-label="Wallets"><div class="sec"><h2>My wallets</h2><button class="link" type="button" data-act="tab" data-tab="wealth">Manage</button></div><div class="wallets" role="list">${list.map(w => `
    <button class="wallet" role="listitem" type="button" data-act="wallet" data-id="${esc(w.id)}" style="${brandVars(w.brand)};${walletVars(w.brand)}" aria-label="${esc(w.name)}, ${esc(w.liability ? 'owed ' : '')}${esc(rp(w.balance))}">
      <span class="wallet-top"><span class="wallet-brand">${esc(w.brand === 'Other' && w.liability ? 'Credit card' : w.brand)}</span>${icon(w.liability ? 'card' : 'wallet')}</span>
      <span class="wallet-name">${esc(w.name)}</span><span class="money sensitive wallet-bal" data-roll="${w.balance}">${esc(rp(w.balance))}</span>${w.liability ? '<span class="wallet-sub">Amount owed</span>' : '<span class="wallet-sub">Available</span>'}</button>`).join('')}</div></section>`;
}
function spending(ctx) {
  const c = sel.categoryBreakdown(ctx.live, ctx.rows, ctx.currentPeriod);
  return section('Spending breakdown', donut(c.groups, c.total).html, { id: 'spending', action: `<button class="link" type="button" data-act="tab" data-tab="insights">Insights</button>` });
}
function income(ctx) {
  const v = sel.incomeByCategory(ctx.live, ctx.rows, ctx.currentPeriod); if (!v.groups.length) return '';
  return section('Income breakdown', v.groups.map(g => `<button class="row-btn" type="button" data-act="cat" data-id="${esc(g.id)}" data-mode="income"><span class="row-top"><strong>${esc(g.name)}</strong><span class="money sensitive">${esc(rp(g.amount))}</span></span><span class="trk plain"><i style="width:${g.pct.toFixed(1)}%;background:${catColor(g.name)}"></i></span></button>`).join(''), { id: 'income', action: `<button class="link" type="button" data-act="tab" data-tab="insights">Insights</button>` });
}
function recent(ctx) {
  const list = sel.activityList(ctx.live, ctx.ops, { limit: 5 });
  return section('Recent activity', `<div data-flip="recent">${list.length ? list.map(t => txRow(t)).join('') : empty('Nothing here yet', 'Log your first transaction with the + button.')}</div>`, { id: 'recent', action: `<button class="link" type="button" data-act="tab" data-tab="activity">See all</button>` });
}
function budgets(ctx) {
  const period = ctx.currentPeriod; const s = ctx.home;
  const items = ctx.live.categories.filter(c => !c.archived && c.type === 'EXPENSE').map(c => sel.categoryDetail(ctx.live, ctx.rows, c.id, period)).filter(d => d && d.budget).sort((a, b) => (b.pctOfBudget || 0) - (a.pctOfBudget || 0)).slice(0, 4);
  return section('Budgets', items.length ? items.map(d => `<button class="row-btn" type="button" data-act="cat" data-id="${esc(d.category.id)}"><span class="row-top"><strong>${esc(d.category.name)}</strong><span class="sensitive small">${esc(rp(d.amount))} of ${esc(rp(d.budget.amount))}</span></span>${pace(d.pctOfBudget, d.over, d.paceFraction)}${d.over ? `<span class="badge bad">Over by <span class="sensitive">${esc(rp(d.amount - d.budget.amount))}</span></span>` : ''}</button>`).join('') : empty('No budgets yet', 'Set one from any category.'), { id: 'budgets' });
}
function bills(ctx) {
  const list = sel.billList(ctx.live, ctx.rows, ctx.currentPeriod);
  return section('Bills this period', list.map(b => `<div class="row-line"><span class="tx-icon cat">${icon('bolt')}</span><span class="tx-body"><strong>${esc(b.name)}</strong><small>Due day ${b.dueDay} · <span class="sensitive">${esc(rp(b.amount))}</span></small></span>${b.paid ? '<span class="badge ok">Paid</span>' : `<button class="pill-btn" type="button" data-act="pay-bill" data-id="${esc(b.id)}">Pay</button>`}</div>`).join('') || empty('No bills'), { id: 'bills' });
}
function pockets(ctx) {
  const list = sel.pocketList(ctx.live, ctx.rows);
  const arch = ctx.live.pockets.filter(p => p.archived); const archHtml = arch.length ? `<details class="more"><summary>Archived pockets (${arch.length})</summary>${arch.map(p => `<div class="row-line"><span class="tx-body"><strong>${esc(p.name)}</strong></span><button class="ghost sm" type="button" data-act="pocket-restore" data-id="${esc(p.id)}">Restore</button></div>`).join('')}</details>` : '';
  return section('Pockets', (list.map(p => `<button class="row-btn" type="button" data-act="pocket" data-id="${esc(p.id)}"><span class="row-top"><strong>${esc(p.name)}</strong><span class="small sensitive">${esc(rp(p.balance))} of ${esc(rp(p.target))}</span></span>${pace(p.pct, false, null)}</button>`).join('') || empty('No pockets')) + archHtml, { id: 'pockets' });
}
function invest(ctx) {
  const list = sel.investmentList(ctx.live, ctx.rows); if (!list.length) return section('Investments', empty('No investments'), { id: 'invest' });
  const total = list.reduce((a, i) => a + (i.value || 0), 0); const cap = list.reduce((a, i) => a + (i.capital || 0), 0);
  const by = new Map(); for (const i of list) by.set(i.platform || 'Other', (by.get(i.platform || 'Other') || 0) + (i.value || 0));
  const prov = [...by].sort((x, y) => y[1] - x[1]); const cols = ['var(--forest)', 'var(--lime-edge)', '#4F9BE0', '#E3A93F'];
  const sum = `<div class="inv-sum"><div><span class="small">Total valuation</span><strong class="money sensitive big" data-roll="${total}">${esc(rp(total))}</strong></div><div><span class="small">Contributions</span><b class="money sensitive">${esc(rp(cap))}</b></div></div>
    ${prov.length > 1 ? `<div class="prov-bar" role="img" aria-label="Allocation by provider">${prov.map(([n, v], k) => `<i style="flex:${v} 1 0;background:${cols[k % 4]}"></i>`).join('')}</div><div class="legend-inline">${prov.map(([n, v], k) => `<span><i class="k" style="background:${cols[k % 4]}"></i>${esc(n)} ${total ? Math.round((v / total) * 100) : 0}%</span>`).join('')}</div>` : ''}`;
  const card = i => `<div class="inv-card"><div class="row-top"><strong>${esc(i.name)}</strong><span class="money sensitive" data-roll="${i.value || 0}">${esc(rp(i.value || 0))}</span></div>
    <span class="small">${esc(i.platform)} · contributed <span class="sensitive">${esc(rp(i.capital))}</span>${i.valuedAt ? ` · valued ${esc(i.valuedAt)}` : ' · no valuation recorded'}</span>
    ${i.valuedAt ? `<span class="small ${i.gain >= 0 ? 'pos' : 'neg'}">Recorded difference <span class="sensitive">${i.gain >= 0 ? '+' : '−'}${esc(rp(Math.abs(i.gain)))}</span></span>` : ''}
    <div class="btn-row"><button class="ghost sm" type="button" data-act="invest-val" data-id="${esc(i.id)}">Update value</button><button class="ghost sm" type="button" data-act="invest" data-id="${esc(i.id)}">View details</button></div></div>`;
  return section('Investments', sum + list.map(card).join(''), { id: 'invest' });
}
function trip(ctx) {
  const pr = sel.featuredProject(ctx.live, ctx.today); if (!pr) return '';
  const t = sel.tripState(ctx.live, ctx.rows, pr.id); const dates = (() => { const f = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); return `${f.format(new Date(`${pr.start}T00:00:00Z`))} – ${f.format(new Date(`${pr.end}T00:00:00Z`))}`; })();
  const badge = t.state === 'before' ? `<b class="cd">${t.daysToGo}</b><span>day${t.daysToGo === 1 ? '' : 's'} to go</span>` : t.state === 'during' ? `<b class="cd">${t.day}</b><span>of ${t.days} days</span>` : `<b class="cd">✓</b><span>Completed</span>`;
  const stats = t.state === 'before' ? [['Planned budget', pr.budget], ['Spent before trip', t.preSpent], ['Remaining', t.remaining]]
    : t.state === 'during' ? [['Today', t.todaySpent], ['Allowance / day', Math.round(t.allowance)], ['Remaining', t.remaining]]
      : [['Total spent', t.spent], ['Budget', pr.budget], [t.over ? 'Over by' : 'Remaining', Math.abs(t.remaining)]];
  const fx = t.foreign && pr.fxDefault ? `<span class="trip-fx">${esc(t.foreign.currency)} 1 ≈ Rp ${esc(String(pr.fxDefault))}</span>` : '';
  return `<button class="trip-card" type="button" data-act="project" data-id="${esc(pr.id)}" data-widget="trip" aria-label="${esc(pr.name)}, ${esc(t.state === 'before' ? t.daysToGo + ' days to go' : t.state === 'during' ? 'day ' + t.day + ' of ' + t.days : 'completed')}" style="${coverStyle(pr)}">${typoMark(pr)}<span class="cover-shade"></span>
    <span class="trip-top"><span class="eyebrow on-cover">Trip Mode</span><span class="trip-badge">${badge}</span></span>
    <span class="trip-bottom"><strong class="trip-name">${esc(pr.name)}</strong><span class="trip-sub">${esc(pr.destination || '')}${pr.destination ? ' · ' : ''}${esc(dates)}${fx}</span>
    <span class="trip-stats">${stats.map(([l, v]) => `<span><small>${esc(l)}</small><b class="sensitive">${esc(rp(v))}</b></span>`).join('')}</span>
    <span class="trip-bar" role="img" aria-label="${Math.round(t.util)} percent of budget used"><i class="${t.over ? 'over' : ''}" style="width:${Math.min(100, t.util).toFixed(1)}%"></i>${t.state === 'during' ? `<u style="left:${((t.day / t.days) * 100).toFixed(1)}%"></u>` : ''}</span></span></button>`;
}
const W = { quick, pulse, income, wallets, spending, recent, budgets, bills, pockets, invest, trip };

const jakartaHour = now => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' }).format(now));
const greeting = now => { const h = jakartaHour(now); return h < 11 ? 'Good morning' : h < 15 ? 'Good afternoon' : h < 19 ? 'Good evening' : 'Good night'; };
const monShort = p => { const [y, m] = p.split('-').map(Number); return new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))); };

export function home(ctx) {
  const h = ctx.home; const L = h.liquidity; const sp = ctx.ui.period;
  const hp = sp === ctx.currentPeriod ? h : sel.home(ctx.live, ctx.rows, sp, ctx.today);
  const chips = ctx.periodOpts.slice(0, 5).reverse().map(p => {
    const sm = sel.home(ctx.live, ctx.rows, p, ctx.today); const nd = !sm.income && !sm.expense;
    return `<button type="button" class="pchip${nd ? ' nd' : ''}${p === sp ? ' on' : ''}" data-act="period-set" data-p="${esc(p)}" aria-pressed="${p === sp}" aria-label="${esc(periodLabel(p))}${nd ? ', no data' : ''}">${esc(monShort(p))}</button>`;
  }).join('');
  const parts = [['Free', Math.max(0, L.available), 'free'], ['Pockets', Math.max(0, L.reserves), 'pk'], ['Cards', Math.max(0, L.cardDebt), 'cd'], ['Bills due', Math.max(0, L.unpaid), 'bd']];
  const tot = parts.reduce((a, x) => a + x[1], 0) || 1;
  const bar = parts.map(([n, v, k]) => `<i class="seg-${k}" style="flex:${(v / tot).toFixed(4)} 1 0"></i>`).join('');
  const legend = parts.map(([n, v, k]) => `<span><i class="sw seg-${k}"></i>${n} <b class="sensitive">${esc(rp(v))}</b></span>`).join('');
  const rate = hp.rate == null ? '—' : hp.rate + '%'; const net = hp.net;
  const hello = `<div class="hello-row"><h1 class="hello">${greeting(new Date(ctx.now || Date.now()))}, <em>here’s</em> what you can spend.</h1></div>`;
  const hero = `${hello}<section class="hero" aria-labelledby="availLabel">
    <div class="chips-p" role="group" aria-label="Financial period">${chips}</div>
    <span id="availLabel" class="cap">Available to spend · ${esc(periodRange(ctx.currentPeriod))}</span>
    <button class="hero-amount sensitive" type="button" data-act="avail" data-roll="${L.available}" aria-label="Available to spend ${esc(rp(L.available))}. Show breakdown">${esc(rp(L.available))}</button>
    <div class="cbar" role="img" aria-label="Allocation of wallet cash: free, pockets, cards, bills due">${bar}</div><div class="cleg">${legend}</div></section>
  <div class="duo"><button class="a" type="button" data-act="detail" data-kind="savings"><span class="k">Savings rate · ${esc(periodLabel(sp))}</span><strong class="v">${rate}</strong><span class="s sensitive">of ${esc(rp(hp.income))} income</span></button>
    <button class="b" type="button" data-act="detail" data-kind="savings"><span class="k">Net allocated</span><strong class="v sensitive">${esc(rp(net))}</strong><span class="s">${esc(periodRange(sp))}</span></button>
    <span class="go" aria-hidden="true">${icon('up')}</span></div>
  <div class="metrics"><button type="button" data-act="detail" data-kind="income"><span class="eyebrow">Income</span><strong class="sensitive" data-roll="${hp.income}">${esc(rp(hp.income))}</strong></button>
    <button type="button" data-act="detail" data-kind="expense"><span class="eyebrow">Expenses</span><strong class="sensitive" data-roll="${hp.expense}">${esc(rp(hp.expense))}</strong></button></div>`;
  return `${hero}<div class="stack">${ctx.layout.filter(l => !l.hidden).map(l => W[l.id] ? W[l.id](ctx) : '').join('')}</div>`;
}

export function activity(ctx) {
  const u = ctx.ui; const period = u.period;
  const list = sel.activityList(ctx.live, ctx.ops, { period, account: u.fAccount, type: u.fType === 'SAVINGS' ? '' : u.fType, query: u.query, category: u.fCat, context: u.fCtx, project: u.fProj }).filter(t => u.fType !== 'SAVINGS' || ['POCKET_ADD', 'POCKET_RELEASE', 'POCKET_SPEND', 'INVEST'].includes(t.type));
  const s = ctx.rowsSummary; const days = groupByDate(list);
  const accounts = ctx.live.wallets.filter(w => !w.archived);
  const att = ctx.state.summary.counts.attention + ctx.state.summary.counts.rejected + ctx.state.summary.counts.uncertain;
  return `<div class="period-bar"><button class="circle" type="button" data-act="period" data-d="-1" aria-label="Previous financial period">${icon('chevL')}</button>
    <button class="period-label" type="button" data-act="period-pick" aria-label="Choose period"><strong>${esc(periodLabel(period))}</strong><small>${esc(periodRange(period))}${period === ctx.currentPeriod ? ' · current' : ''}</small></button>
    <button class="circle" type="button" data-act="period" data-d="1" aria-label="Next financial period" ${period >= ctx.maxPeriod ? 'disabled' : ''}>${icon('chevR')}</button></div>
  <div class="mini-metrics"><span><span class="eyebrow">In</span><strong class="sensitive in">${esc(rp(s.income))}</strong></span><span><span class="eyebrow">Out</span><strong class="sensitive out">${esc(rp(s.expense))}</strong></span><span><span class="eyebrow">Net saved</span><strong class="sensitive">${esc(rp(s.net))}</strong></span></div>
  ${att ? `<button class="banner st-warn" type="button" data-act="sync-center">${icon('alert')}<span>${att} change${att === 1 ? '' : 's'} need a look in Sync Center</span>${icon('chevR')}</button>` : ''}
  <div class="filters"><div class="search">${icon('search')}<input id="q" type="search" inputmode="search" placeholder="Search notes or categories" value="${esc(u.query || '')}" aria-label="Search transactions" autocomplete="off"></div>
  <div class="chip-scroll" role="radiogroup" aria-label="Filter by type">${[['', 'All'], ['EXPENSE', 'Expenses'], ['INCOME', 'Income'], ['TRANSFER', 'Transfers'], ['SAVINGS', 'Savings & invest']].map(([v, l]) => `<button type="button" class="chip" role="radio" aria-checked="${(u.fType || '') === v}" data-act="ftype" data-value="${v}">${esc(l)}</button>`).join('')}</div>
  <div class="chip-scroll" role="radiogroup" aria-label="Filter by account"><button type="button" class="chip" role="radio" aria-checked="${!u.fAccount}" data-act="faccount" data-value="">All accounts</button>${accounts.map(a => `<button type="button" class="chip bank" role="radio" aria-checked="${u.fAccount === a.id}" data-act="faccount" data-value="${esc(a.id)}" style="${brandVars(a.brand)}">${esc(a.name)}</button>`).join('')}</div></div>
  <div class="filter-selects"><label><span class="eyebrow">Category</span><select data-filter="fCat" aria-label="Filter by category"><option value="">All</option>${ctx.live.categories.filter(c => !c.parent && !c.archived).map(c => `<option value="${esc(c.id)}" ${u.fCat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label><span class="eyebrow">Context</span><select data-filter="fCtx" aria-label="Filter by context"><option value="">All</option>${ctx.live.contexts.filter(c => !c.archived).map(c => `<option value="${esc(c.id)}" ${u.fCtx === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label><span class="eyebrow">Project</span><select data-filter="fProj" aria-label="Filter by project"><option value="">All records</option><option value="__none" ${u.fProj === '__none' ? 'selected' : ''}>Personal only</option>${ctx.live.projects.map(c => `<option value="${esc(c.id)}" ${u.fProj === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>
  <div class="card list-card" data-flip="activity">${days.length ? days.map(([d, rows]) => `<div class="day"><div class="day-head"><span>${esc(dayLabel(d, ctx.today))}</span><span class="small sensitive">${esc(rp(sum(rows.filter(r => ['EXPENSE', 'BILL_PAYMENT', 'POCKET_SPEND'].includes(r.type)), r => r.idr)))} spent</span></div>${rows.map(t => txRow(t)).join('')}</div>`).join('') : empty('No transactions match', 'Try another period or clear the filters.')}</div>`;
}

export { insights } from './insights.js';

export function wealth(ctx) {
  const list = sel.walletList(ctx.live, ctx.rows);
  const accounts = list.filter(w => !w.liability); const cards = list.filter(w => w.liability);
  const wl = w => `<button class="row-btn wallet-row" type="button" data-act="wallet" data-id="${esc(w.id)}"><span class="tx-icon bank" style="${brandVars(w.brand)}">${icon(w.liability ? 'card' : 'wallet')}</span><span class="tx-body"><strong>${esc(w.name)}</strong><small>${esc(w.brand)} · ${esc(w.type.toLowerCase())}</small></span><span class="money sensitive">${esc(rp(w.balance))}</span></button>`;
  const L = ctx.home.liquidity;
  return `<section class="card net"><span class="eyebrow">Net position</span><strong class="money sensitive big" data-roll="${L.cash - L.cardDebt}">${esc(rp(L.cash - L.cardDebt))}</strong><span class="small">Cash in wallets minus card balance</span></section>
  <div class="stack">${section('Accounts', accounts.map(wl).join(''), { id: 'accounts', action: `<button class="link" type="button" data-act="add-wallet">Add</button>` })}
  ${section('Credit cards', cards.map(wl).join('') + (cards.length ? `<button class="pill-btn wide" type="button" data-act="new" data-type="CARD_PAYMENT">Pay a card</button>` : ''))}
  ${pockets(ctx)}${invest(ctx)}${bills(ctx)}
  ${section('Projects', ctx.live.projects.map(p => { const v = sel.projectView(ctx.live, ctx.rows, p.id); return `<button class="row-btn" type="button" data-act="project" data-id="${esc(p.id)}"><span class="row-top"><strong>${esc(p.name)}</strong><span class="badge ${p.status === 'ACTIVE' ? 'ok' : ''}">${esc(p.status.toLowerCase())}</span></span><span class="small">${esc(p.currency)} · budget <span class="sensitive">${esc(rp(p.budget))}</span> · spent <span class="sensitive">${esc(rp(v.spent))}</span></span></button>`; }).join('') || empty('No projects'))}</div>`;
}

export function bootScreen(boot, summary) {
  if (boot.phase === 'failed') return `<div class="startup card" role="alert"><span class="eyebrow">Can’t start yet</span><h1>${boot.error === 'storage-unreadable' ? 'This device can’t read MONO storage' : 'MONO couldn’t reach Sheets'}</h1>
    <p>${boot.error === 'storage-unreadable' ? 'Nothing was cleared, and MONO will not assume your queue is empty. Retry, or open diagnostics.' : 'There is no saved copy on this device yet, so there is nothing to show. Your saved changes and settings are safe.'}</p>
    <div class="btn-row"><button class="primary" type="button" data-act="retry-boot">Try again</button><button class="ghost" type="button" data-act="diagnostics">Diagnostics</button><button class="ghost" type="button" data-act="setup-info">First-time setup</button></div></div>`;
  return `<div class="skeleton" aria-busy="true" aria-label="Loading"><div class="sk hero-sk"></div><div class="sk row-sk"></div><div class="sk row-sk"></div><div class="sk row-sk"></div></div>`;
}

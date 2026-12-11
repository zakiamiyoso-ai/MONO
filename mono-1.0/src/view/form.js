// View layer · transaction form. The form owns a *draft* (view state with an owner generation). It never persists anything:
// Save calls a State command and only resets the draft after that command reports durable success.
import * as sel from '../state/selectors.js';
import { esc, icon, field, chips, segmented, brandVars, rp, bankChip, catColor } from './dom.js';
import { suggestNotes } from '../shared/series.js';
import { TYPE_LABEL } from './labels.js';
import { balances } from '../shared/ledger.js';

export const FORM_TYPES = [['EXPENSE', 'Expense'], ['INCOME', 'Income'], ['TRANSFER', 'Transfer'], ['POCKET', 'Pocket'], ['INVEST', 'Invest'], ['BILL_PAYMENT', 'Bill'], ['CARD_PAYMENT', 'Card']];
const POCKET_MODES = [['POCKET_ADD', 'Add'], ['POCKET_RELEASE', 'Release'], ['POCKET_SPEND', 'Spend']];
let generation = 0;

export function newDraft(live, today, preset = {}) {
  const wallets = live.wallets.filter(w => !w.archived && w.type !== 'CARD');
  return { gen: ++generation, mode: 'new', type: 'EXPENSE', date: today, name: '', account: preset.account || wallets[0]?.id || '', to: '', category: '', contexts: [], project: '', pocket: '', investment: '', bill: '', amountText: '', foreignText: '', fx: '', flags: { historical: false, budgetOnly: false }, errors: {}, busy: false, ...preset };
}
export function draftFromTx(row, live) { return { gen: ++generation, mode: 'edit', id: row.id, type: row.type, date: row.date, name: row.name, account: row.account, to: row.to || '', category: row.category || '', contexts: [...(row.contexts || [])], project: row.project || '', pocket: row.pocket || '', investment: row.investment || '', bill: row.bill || '', amountText: String(row.idr), foreignText: row.foreign ? String(row.foreign.amount) : '', fx: row.foreign ? String(row.foreign.fx) : '', flags: row.flags || {}, errors: {}, busy: false, original: row }; }
export const groupType = t => (t.startsWith('POCKET') ? 'POCKET' : t);
export const digits = s => String(s || '').replace(/[^\d]/g, '');
export const group = s => { const d = digits(s); return d ? Number(d).toLocaleString('en-US') : ''; };

export function toDraftPayload(d, live) {
  const pr = d.project ? live.projects.find(p => p.id === d.project) : null; const foreignOn = !!pr && pr.currency !== 'IDR';
  const fx = foreignOn ? Number(d.fx || pr.fxDefault || 0) : 0;   // the rate shown in the field is the project's default until the user types another one
  const amount = foreignOn ? Math.round(Number(d.foreignText || 0) * fx) : Number(digits(d.amountText) || 0);
  const out = { type: d.type, date: d.date, name: d.name, account: d.account, to: d.to, category: d.category, contexts: d.contexts, project: d.project, pocket: d.pocket, investment: d.investment, bill: d.bill, purchase: d.purchase, idr: amount, flags: d.flags };
  if (foreignOn) out.foreign = { currency: live.projects.find(p => p.id === d.project).currency, amount: Number(d.foreignText), fx };
  if (out.type.startsWith('POCKET') && d.pocket) out.account = live.pockets.find(p => p.id === d.pocket)?.accountId || out.account;
  if (out.type === 'BILL_PAYMENT' && d.bill) { const b = live.bills.find(x => x.id === d.bill); if (b) { out.category = b.category; if (!out.name) out.name = b.name; } }
  return out;
}

export function smartFor(d, ctx) { if (!d || d.mode !== 'new' || !['EXPENSE', 'INCOME'].includes(d.type) || d.smartOff === d.name) return null; return sel.suggestEntry(ctx.live, ctx.rows, d.name, d.type); }
export function formHtml(d, ctx) {
  const live = ctx.live; const e = d.errors || {};
  const wallets = live.wallets.filter(w => !w.archived);
  const cash = wallets.filter(w => w.type !== 'CARD');
  const cats = live.categories.filter(c => !c.archived && c.parent && c.type === (d.type === 'INCOME' ? 'INCOME' : 'EXPENSE'));
  const topIncome = live.categories.filter(c => !c.archived && c.type === 'INCOME');
  const catItems = d.type === 'INCOME' ? topIncome : [...cats, ...live.categories.filter(c => !c.archived && !c.parent && c.type === 'EXPENSE' && !live.categories.some(x => x.parent === c.id))];
  const eligibleCats = ctx.dev ? live.categories.filter(c => !c.archived && (c.project || '') === d.project &&
    c.type === (d.type === 'INCOME' ? 'INCOME' : 'EXPENSE')) : catItems;
  const bal = balances(live, ctx.rows);
  const gt = groupType(d.type); const ro = d.mode === 'edit';
  const pr = d.project ? live.projects.find(p => p.id === d.project) : null; const foreign = pr && pr.currency !== 'IDR';
  const noteNames = [...new Set(ctx.rows.filter(r => r.name).map(r => r.name))];
  const header = `<div class="sheet-head"><span class="eyebrow" id="sheetTitle">${ro ? 'Edit transaction' : 'Log a transaction'}</span><button class="circle" type="button" data-act="close" aria-label="Close">${icon('x')}</button></div>`;
  const lock = ro ? '<p class="note">' + icon('info') + 'Changing the amount, date or account creates a protected correction. Notes, category and tags are separate metadata changes.</p>' : '';
  const typeSeg = ro ? `<div class="type-lock"><span class="badge">${esc(TYPE_LABEL[d.type])}</span></div>` : `<div class="seg scroll" role="radiogroup" aria-label="Transaction type" data-seg="ftype"><i class="seg-ind" aria-hidden="true"></i>${FORM_TYPES.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === gt}" data-act="ftype-set" data-value="${v}">${esc(l)}</button>`).join('')}</div>`;
  let amount;
  if (foreign) amount = `<div class="two"><div class="field amount-field ${e.amount ? 'has-err' : ''}"><label class="eyebrow" for="fAmtF">Amount (${esc(pr.currency)})</label><input id="fAmtF" class="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(d.foreignText)}" data-in="foreignText"></div>
    <div class="field"><label class="eyebrow" for="fFx">Rate to IDR</label><input id="fFx" inputmode="decimal" autocomplete="off" value="${esc(d.fx || pr.fxDefault || '')}" data-in="fx"></div></div><p class="small" id="fxOut">= ${esc(rp(Math.round(Number(d.foreignText || 0) * Number(d.fx || pr.fxDefault || 0))))}</p>`;
  else amount = `<div class="field amount-field ${e.amount ? 'has-err' : ''}"><label class="eyebrow" for="fAmt">Amount (IDR)</label><div class="amt-wrap"><span class="rp" aria-hidden="true">Rp</span><input id="fAmt" class="amount" inputmode="numeric" autocomplete="off" placeholder="0" value="${esc(group(d.amountText))}" data-in="amountText" ${d.type === 'BILL_PAYMENT' && !d.amountText ? '' : ''} aria-describedby="${e.amount ? 'eAmt' : ''}"></div>${e.amount ? `<p class="err" id="eAmt" role="alert">${esc(e.amount)}</p>` : ''}</div>`;
  const parts = [];
  if (gt === 'POCKET') parts.push(field('Action', chips('pmode', POCKET_MODES.map(([id, name]) => ({ id, name })), d.type)));
  if (gt === 'EXPENSE' || gt === 'INCOME' || (ctx.dev && d.type === 'POCKET_SPEND')) parts.push(field('Category', chips('category', eligibleCats.map(c => ({ id: c.id, name: c.name, color: catColor(c.id) })), d.category), { err: e.category }));
  if (gt === 'POCKET') parts.push(field('Pocket', chips('pocket', live.pockets.filter(p => !p.archived).map(p => ({ id: p.id, name: `${p.name} · ${rp(bal.pockets[p.id] || 0)}` })), d.pocket), { err: e.pocket }));
  if (gt === 'INVEST') parts.push(field('Investment', chips('investment', live.investments.map(i => ({ id: i.id, name: i.name })), d.investment), { err: e.investment }));
  if (gt === 'BILL_PAYMENT') { const paid = new Set(ctx.rows.filter(r => r.type === 'BILL_PAYMENT' && (r.status || 'ACTIVE') === 'ACTIVE' && (!ctx.dev ? r.date >= '2026-11-25' : sel.currentPeriodOf(r.date) === sel.currentPeriodOf(d.date))).map(r => r.bill)); parts.push(field('Bill', chips('bill', live.bills.map(b => ({ id: b.id, name: `${b.name} · ${rp(b.amount)}${paid.has(b.id) ? ' (paid)' : ''}` })), d.bill), { err: e.bill })); }
  if (gt === 'CARD_PAYMENT') parts.push(field('Card', chips('to', wallets.filter(w => w.type === 'CARD').map(c => ({ id: c.id, name: `${c.name} · owes ${rp(bal.cards[c.id] || 0)}` })), d.to), { err: e.to }));
  if (ctx.dev && gt === 'CARD_PAYMENT' && d.to) parts.push(field('Purchase', chips('purchase',
    (live.purchases || []).filter(p => p.account === d.to && p.remaining > 0).map(p => ({ id: p.id, name: `${p.name} · ${rp(p.remaining)}` })), d.purchase)));
  if (gt === 'TRANSFER') parts.push(field('To', chips('to', cash.filter(w => w.id !== d.account).map(w => ({ id: w.id, name: w.name, brand: w.brand })), d.to, { vars: w => brandVars(w.brand) }), { err: e.to }));
  if (gt !== 'POCKET') { const lbl = gt === 'INCOME' ? 'Deposit to' : gt === 'TRANSFER' ? 'From' : gt === 'EXPENSE' ? 'Pay with' : 'Pay from'; const list = gt === 'EXPENSE' ? wallets : cash; parts.push(field(lbl, chips('account', list.map(w => ({ id: w.id, name: w.name, brand: w.brand })), d.account, { vars: w => brandVars(w.brand) }), { err: e.account })); }
  if (gt === 'EXPENSE') {
    parts.push(field('Context (optional)', chips('contexts', live.contexts.filter(c => !c.archived).map(c => ({ id: c.id, name: c.name })), d.contexts, { multi: true })));
    if (!ro) parts.push(field('Project (optional)', `<div class="chips" role="radiogroup"><button type="button" class="chip" role="radio" aria-checked="${!d.project}" data-act="chip" data-group="project" data-value="">None</button>${live.projects.filter(p => p.status === 'ACTIVE').map(p => `<button type="button" class="chip" role="radio" aria-checked="${d.project === p.id}" data-act="chip" data-group="project" data-value="${esc(p.id)}">${esc(p.name)} · ${esc(p.currency)}</button>`).join('')}</div>`));
  }
  const notes = field('Notes (optional)', `<input id="fName" type="text" maxlength="120" autocomplete="off" placeholder="e.g. Sample Market" value="${esc(d.name)}" data-in="name"><div class="chips suggest" id="suggest" ${d.name && suggestNotes(noteNames, d.name).length ? '' : 'hidden'}>${suggestNotes(noteNames, d.name).filter(n => n.toLowerCase() !== d.name.toLowerCase()).map(n => `<button type="button" class="chip sm" data-act="suggest" data-value="${esc(n)}">${esc(n)}</button>`).join('')}</div>`, { id: 'fName' });
  const sgx = smartFor(d, ctx); const smartBox = `<div class="smart" id="smart" aria-live="polite">${sgx ? smartHtml(live, d, sgx) : ''}</div>`;
  const date = field('Date', `<input id="fDate" type="date" value="${esc(d.date)}" data-in="date" ${ro && false ? 'disabled' : ''}>`, { id: 'fDate', err: e.date });
  const more = !ro && gt === 'EXPENSE' ? `<details class="more"><summary>More options</summary><label class="check"><input type="checkbox" data-act="flag" data-flag="historical" ${d.flags.historical ? 'checked' : ''}> Historical (does not change wallet balance)</label><label class="check"><input type="checkbox" data-act="flag" data-flag="budgetOnly" ${d.flags.budgetOnly ? 'checked' : ''}> Budget only</label></details>` : '';
  const actions = ro ? `<button class="primary" type="button" data-act="submit" data-and="0">Save changes</button>` : `<div class="btn-row"><button class="ghost" type="button" data-act="submit" data-and="1">Save &amp; add another</button><button class="primary" type="button" data-act="submit" data-and="0">Save</button></div>`;
  return `${header}${lock}${typeSeg}<form id="txForm" novalidate autocomplete="off" data-gen="${d.gen}">${amount}<div id="formFields">${parts.join('')}${notes}${smartBox}${date}${more}</div></form>
    <p class="synthetic-note" role="note">${icon('flask')}${ctx.dev ? 'Saved to this device until you run Sync Now in DEV.' : 'Synthetic environment. Nothing here reaches a real Sheet.'}</p><div class="sheet-actions">${actions}</div>`;
}

export function smartHtml(live, d, sg) {
  const nm = id => live.categories.find(c => c.id === id)?.name || ''; const ac = id => live.wallets.find(w => w.id === id)?.name || ''; const cx = ids => ids.map(i => live.contexts.find(c => c.id === i)?.name).filter(Boolean);
  const diff = sg.category !== d.category || (sg.account && sg.account !== d.account) || sg.contexts.some(c => !d.contexts.includes(c)); if (!diff && !d.smartApplied) return '';
  if (!diff) return `<div class="smart-note" role="status">${icon('check')}<span>Suggested values applied. Change any field to override.</span></div>`;
  const parts = [sg.category && `Category ${nm(sg.category)}`, sg.account && `Account ${ac(sg.account)}`, cx(sg.contexts).length && `Context ${cx(sg.contexts).join(', ')}`].filter(Boolean);
  return `<div class="smart-box"><span class="badge info">Suggested</span><span class="smart-t">From ${sg.of === 1 ? 'your earlier entry' : `${sg.of} earlier entries`} named “${esc(sg.name)}”: ${esc(parts.join(' · '))}</span><div class="btn-row"><button class="ghost sm" type="button" data-act="smart-apply">Use suggestion</button><button class="link" type="button" data-act="smart-dismiss">Dismiss</button></div></div>`;
}

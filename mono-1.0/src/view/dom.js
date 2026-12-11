// View layer · escaped HTML builders. No state mutation, no storage, no RPC. Everything comes in as plain data.
import { formatRp } from '../shared/format.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  home: '<path d="m3 10.5 9-7 9 7V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  chart: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>', wallet: '<rect x="3" y="5" width="18" height="15" rx="3.5"/><path d="M16 12.5h4M3 9h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', chevL: '<path d="m14.5 6-6 6 6 6"/>', chevR: '<path d="m9.5 6 6 6-6 6"/>', chevD: '<path d="m6 9.5 6 6 6-6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', eyeOff: '<path d="M3 3l18 18M10.6 5.1A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.5 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14-4.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4.5L20 15M20 20v-5h-5"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', alert: '<path d="M12 3 2 20h20L12 3zM12 10v5M12 17.5v.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>', undo: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6 15h4"/>', pocket: '<path d="M5 8h14l-1 12H6L5 8zM9 8V5a3 3 0 0 1 6 0v3"/>', trend: '<path d="m3 17 6-6 4 4 8-9M15 6h6v6"/>',
  plane: '<path d="M10.5 13.5 3 11l1-2 8 .5L16.5 4l2 1-2 6 5 2-.5 2-6-.5-3.5 5-2-1 1-5.5z"/>', bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4l2-2zM10 21h4"/>', flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>', filter: '<path d="M4 6h16M7 12h10M10 18h4"/>', repeat: '<path d="m17 3 4 4-4 4M3 11V9a2 2 0 0 1 2-2h16M7 21l-4-4 4-4M21 13v2a2 2 0 0 1-2 2H3"/>',
  cup: '<path d="M5 8h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8zM16 9h2a2.5 2.5 0 0 1 0 5h-2M8 3v2M12 3v2"/>', car: '<path d="M5 16V11l2-5h10l2 5v5M3 16h18v3H3zM7 13h.01M17 13h.01"/>', bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
  bag: '<path d="M5 8h14l-1 12H6L5 8zM9 8a3 3 0 0 1 6 0"/>', heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>', film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M17 9h4M3 15h4M17 15h4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8L3 12zM8 8h.01"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>', piggy: '<path d="M19 10c1.5.4 2 1.5 2 3l-1 2-2 .5V19h-3v-2h-5v2H7v-2.5C4.5 15.500 3 13.500 3 11.500 3 8 6 6 10 6h5a3 3 0 0 1 3-2v3c.8.5 1.200 1.300 1 3zM15 11h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>', upload: '<path d="M12 20V9M7 13l5-5 5 5M5 4h14"/>', layout: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
};
export const icon = (n, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.tag}</svg>`;
export const CAT_ICON = { food: 'cup', groc: 'bag', dining: 'cup', coffee: 'cup', transport: 'car', fuel: 'car', parking: 'car', utilities: 'bolt', shopping: 'bag', health: 'heart', entertainment: 'film', travel: 'plane', salary: 'down', side: 'down' };
export const TYPE_ICON = { INCOME: 'down', TRANSFER: 'swap', POCKET_ADD: 'piggy', POCKET_RELEASE: 'piggy', POCKET_SPEND: 'piggy', INVEST: 'trend', CARD_PAYMENT: 'card', BILL_PAYMENT: 'bolt' };

export const rp = n => formatRp(n);
export const money = (n, cls = '') => `<span class="money sensitive ${cls}">${esc(rp(n))}</span>`;
export const signed = (n, type) => `${type === 'INCOME' ? '+' : ''}${rp(n)}`;
export const BRAND = { BCA: 'bca', Mandiri: 'mandiri', Jago: 'jago', GoPay: 'gopay', Bibit: 'bibit', blu: 'blu', Jenius: 'jenius' };
export const brandVars = b => `--bank-bg:var(--brand-${BRAND[b] || 'other'}-bg);--bank-fg:var(--brand-${BRAND[b] || 'other'}-fg);--bank-tx:var(--bm-${BRAND[b] || 'other'})`;
export const walletVars = b => { const k = BRAND[b] || 'other'; return `--wl1:var(--wl-${k}-1);--wl2:var(--wl-${k}-2);--wli:var(--wl-${k}-ink)`; };
const CAT_COLOR = { food: '#E3A93F', 'food & drink': '#E3A93F', transportation: '#4F9BE0', transport: '#4F9BE0', utilities: '#8E7BE0', family: '#B6A23A', sport: '#2FB59A', subscription: '#E36F95', shopping: '#F0714E', misc: '#9AA59C', bills: '#4F9BE0', income: '#8CCB3A', health: '#E36F95', entertainment: '#E36F95', travel: '#4F9BE0', groceries: '#E3A93F', salary: '#8CCB3A' };
const PAL = ['#E3A93F', '#4F9BE0', '#8E7BE0', '#2FB59A', '#E36F95', '#F0714E', '#8CCB3A'];
// One style per category everywhere: resolved by id or name to the top-level category, so Budgets, Insights, Activity, forms and management agree.
// A user override (device preference `catStyle`) wins over the deterministic default.
let CATS = []; let STY = {};
export const setCatalog = (cats, sty) => { CATS = cats || []; STY = sty || {}; };
const resolveCat = k => { const s = String(k || ''); return CATS.find(c => c.id === s) || CATS.find(c => c.name.toLowerCase() === s.toLowerCase()); };
const topCat = c => (c && c.parent ? CATS.find(x => x.id === c.parent) || c : c);
export const CAT_SWATCHES = ['#E3A93F', '#4F9BE0', '#8E7BE0', '#2FB59A', '#E36F95', '#F0714E', '#8CCB3A', '#9AA59C'];
export const CAT_ICON_CHOICES = ['cup', 'bag', 'car', 'bolt', 'heart', 'film', 'plane', 'home', 'piggy', 'tag', 'chart', 'wallet', 'card', 'pocket'];
export const catColor = n => {
  const c = topCat(resolveCat(n)); if (c && STY[c.id] && STY[c.id].color) return STY[c.id].color;
  const k = String(c ? c.name : n || '').toLowerCase(); if (CAT_COLOR[k]) return CAT_COLOR[k]; let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return k ? PAL[h % PAL.length] : '#9AA59C';
};
export const catIcon = (n, fallback = 'tag') => { const c = resolveCat(n); const t = topCat(c); return (t && STY[t.id] && STY[t.id].icon) || (c && CAT_ICON[c.id]) || (t && CAT_ICON[t.id]) || fallback; };
export const bankChip = w => w ? `<span class="bank-chip" style="${brandVars(w.brand)}">${esc(w.name)}</span>` : '';
export const statusChip = s => s ? `<span class="st st-${s.tone}" data-st="${esc(s.key)}">${s.key === 'submitting' ? '<i class="pulse"></i>' : ''}${esc(s.label)}</span>` : '';

// Metadata order is fixed: Bank • Category • Tagging.
export function txRow(t, { selectable = true } = {}) {
  const move = !['EXPENSE', 'BILL_PAYMENT', 'INCOME', 'POCKET_SPEND'].includes(t.type);
  const cls = t.type === 'INCOME' ? 'in' : move ? 'neutral' : 'out';
  const ic = TYPE_ICON[t.type] || catIcon(t.row.category);
  const meta = [t.account ? bankChip(t.account) : '', t.to ? `→ ${bankChip(t.to)}` : '', t.category ? esc(t.category) : '', t.tags.length ? `<span class="tag">${esc(t.tags.join(', '))}</span>` : ''].filter(Boolean);
  return `<button class="tx${t.pending ? ' is-pending' : ''}${t.status === 'VOID' ? ' is-void' : ''}" type="button" data-act="tx" data-id="${esc(t.id)}" data-key="${esc(t.id)}" aria-label="${esc(t.name)}, ${esc(rp(t.idr))}${t.pending ? ', ' + esc(t.pending.label) : ''}">
    <span class="tx-icon cat" aria-hidden="true" style="--c:${catColor(t.type === 'INCOME' && !t.category ? 'income' : t.category)}">${icon(ic)}</span>
    <span class="tx-body"><strong>${esc(t.name)}</strong><small class="meta">${meta.join('<i class="dotsep" aria-hidden="true">•</i>')}</small>${t.row.foreign ? `<small class="fx">${esc(t.row.foreign.currency)} ${Number(t.row.foreign.amount).toLocaleString('en-US')} × ${esc(String(t.row.foreign.fx))}</small>` : ''}${t.pending ? `<small>${statusChip(t.pending)}</small>` : ''}</span>
    <span class="tx-amt ${cls}"><span class="sensitive">${esc(signed(t.idr, t.type))}</span></span></button>`;
}

export const segmented = (id, items, active, extra = '') => `<div class="seg" role="radiogroup" data-seg="${id}" ${extra}><i class="seg-ind" aria-hidden="true"></i>${items.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === active}" data-act="seg" data-seg="${id}" data-value="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
export const section = (title, body, { action = '', id = '' } = {}) => `<section class="card" ${id ? `data-widget="${id}"` : ''}><div class="sec"><h2>${esc(title)}</h2>${action}</div>${body}</section>`;
export const empty = (t, d = '') => `<div class="empty"><strong>${esc(t)}</strong>${d ? `<p class="small">${esc(d)}</p>` : ''}</div>`;
export const pace = (pct, over, marker) => `<div class="pace" role="img" aria-label="${Math.round(pct)} percent of budget used${over ? ', over budget' : ''}"><span class="fill${over ? ' over' : ''}" style="width:${Math.max(0, Math.min(100, pct))}%"></span>${marker != null ? `<span class="today" style="left:${Math.max(0, Math.min(100, marker * 100))}%"></span>` : ''}</div>`;
export const field = (label, inner, { id = '', err = '' } = {}) => `<div class="field${err ? ' has-err' : ''}"><label class="eyebrow" ${id ? `for="${id}"` : ''}>${esc(label)}</label>${inner}${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}</div>`;
export const chips = (group, items, sel, { multi = false, vars } = {}) => `<div class="chips" role="${multi ? 'group' : 'radiogroup'}">${items.map(i => `<button type="button" class="chip${vars ? ' bank' : ''}" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${multi ? sel.includes(i.id) : sel === i.id}" data-act="chip" data-group="${group}" data-value="${esc(i.id)}" ${vars ? `style="${vars(i)}"` : i.color ? `style="--dot:${i.color}"` : ''}>${i.color ? '<i class="cdot" aria-hidden="true"></i>' : ''}${esc(i.name)}</button>`).join('')}</div>`;
export function groupByDate(list) { const m = new Map(); for (const t of list) { if (!m.has(t.date)) m.set(t.date, []); m.get(t.date).push(t); } return [...m]; }
export const dayLabel = (iso, today) => { const d = new Date(`${iso}T00:00:00Z`); const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - d) / 864e5); const base = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d); return diff === 0 ? `Today · ${base}` : diff === 1 ? `Yesterday · ${base}` : base; };
export const ago = (ms, now) => { const s = Math.max(0, Math.round((now - ms) / 1000)); if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return `${Math.floor(s / 86400)} d ago`; };

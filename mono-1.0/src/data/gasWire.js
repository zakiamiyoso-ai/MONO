// The Apps Script checkpoint uses the v0.9.1 wire shape. Display mapping never
// changes persisted payloads or fabricates backend request signatures/revisions.
const isRecord = x => x && typeof x === 'object' && !Array.isArray(x);
const mapped = new WeakMap();
const stamp = row => {
  const value = String(row.recordedAt || row.createdAt || '');
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value) ? value + '+07:00' : value;
  return Date.parse(iso) || 0;
};
export function isGasLive(live) {
  return isRecord(live) && isRecord(live.master) &&
    ['accounts', 'cards', 'pockets', 'bills', 'investments', 'projects'].every(k => Array.isArray(live.master[k])) &&
    ['transactions', 'categories', 'tags', 'closedPeriods', 'archivedPockets', 'categoryBudgets083', 'purchases'].every(k => Array.isArray(live[k])) &&
    live.master.investments.every(i => Array.isArray(i?.valuations)) &&
    isRecord(live.bills) && isRecord(live.projectLines083) && isRecord(live.targets) &&
    /^\d{4}-\d{2}$/.test(live.period?.period_id || '');
}
export function mapGasLive(live) {
  if (mapped.has(live)) return mapped.get(live);
  if (!isGasLive(live)) throw new Error('Invalid Apps Script checkpoint');
  const m = live.master;
  const investmentIds = new Map(m.investments.map(i => [i.accountId, i.id]));
  const cardById = new Map(m.cards.map(c => [c.id, c.account]));
  const wallets = m.accounts.concat(m.cards.map(c => ({ ...c, id: c.account, cardId: c.id, type: 'CARD' })));
  const investments = m.investments.map(i => ({ ...i, valuations: i.valuations.map(v => ({ ...v, at: v.date })) }));
  const view = {
    authoritative: {
      wallets: Object.fromEntries(m.accounts.map(a => [a.id, a.balance])),
      cards: Object.fromEntries(m.cards.map(c => [c.account, c.balance])),
      pockets: Object.fromEntries(m.pockets.map(p => [p.id, p.balance])),
      investments: Object.fromEntries(m.investments.map(i => [i.id, {
        value: i.value, capital: i.capital === '' ? null : i.capital,
        gain: i.capital === '' ? null : i.value - i.capital, valuedAt: i.valuationDate,
      }])),
    },
    wallets, investments, starting: live.starting, currentPeriod: live.period.period_id,
    pockets: m.pockets.concat(live.archivedPockets.map(p => ({ ...p, archived: true }))),
    bills: m.bills.map(b => ({ ...b, dueDay: Number(b.due), accountId: b.account === '' ? '' : m.accounts[b.account]?.id || '' })),
    paidBills: live.bills,
    purchases: live.purchases.map(p => ({ ...p, account: cardById.get(p.card) })),
    projects: m.projects.map(p => ({ ...p, plan: (live.projectLines083[p.id] || []).map(l => ({ ...l, label: l.name })) })),
    categories: live.categories.map(c => ({ ...c, archived: c.active === false })),
    contexts: live.tags.map(t => ({ ...t, archived: t.active === false })),
    budgets: live.categoryBudgets083, groupTargets: live.targets, closedPeriods: live.closedPeriods,
    transactions: live.transactions.map(t => ({
      ...t, status: 'ACTIVE', recordedAt: stamp(t), contexts: t.tags || [],
      type: t.type === 'CC_PAYMENT' ? 'CARD_PAYMENT' : t.type === 'BILL' ? 'BILL_PAYMENT' :
        t.type === 'EXPENSE' && t.pocket ? 'POCKET_SPEND' : t.type,
      investment: t.type === 'INVEST' ? investmentIds.get(t.to) || '' : '',
      foreign: t.currency && t.currency !== 'IDR' ? { currency: t.currency, amount: t.amount, fx: t.rate } : null,
      flags: { historical: t.historical === true, budgetOnly: !!(t.historical && t.project) },
    })),
  };
  mapped.set(live, view);
  return view;
}

export function stripGasCheckpoint(live) {
  return { ...live, master: { ...live.master, projects: live.master.projects.map(p => ({ ...p, cover: '' })) } };
}

export function gasCreate(draft, live, id, at) {
  const type = { POCKET_SPEND: 'EXPENSE', BILL_PAYMENT: 'BILL', CARD_PAYMENT: 'CC_PAYMENT' }[draft.type] || draft.type;
  if (!['EXPENSE', 'INCOME', 'TRANSFER', 'BILL', 'CC_PAYMENT', 'POCKET_ADD', 'POCKET_RELEASE', 'INVEST'].includes(type)) return null;
  const historical = draft.flags?.historical === true || draft.flags?.budgetOnly === true;
  if (draft.flags?.budgetOnly && (!draft.project || type !== 'EXPENSE')) return null;
  const pocket = draft.pocket || '';
  const amount = Number(draft.foreign ? draft.foreign.amount : draft.idr);
  const rate = Number(draft.foreign ? draft.foreign.fx : 1);
  const account = historical && ['EXPENSE', 'INCOME'].includes(type) ? '' : draft.account;
  const to = type === 'INVEST' ? live.investments.find(i => i.id === draft.investment)?.accountId : draft.to;
  const purchase = type === 'CC_PAYMENT' ? live.purchases.find(p => p.id === draft.purchase && p.account === to) : null;
  const category = draft.category || (type === 'BILL' ? live.bills.find(b => b.id === draft.bill)?.category : '') || '';
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e14 || !Number.isFinite(rate) || rate <= 0 || rate > 1e8 ||
      Math.round(amount * rate) > 1e14 || Math.round(amount * rate) !== draft.idr ||
      (!account && !historical) || (type === 'CC_PAYMENT' && !purchase) || (type === 'INVEST' && !to)) return null;
  return { id, type, date: draft.date, name: draft.name || '', account: account || '', to: to || '', category,
    tags: draft.contexts || [], project: draft.project || '', pocket, bill: draft.bill || '', purchase: purchase?.id || '',
    historical, currency: draft.foreign?.currency || 'IDR', amount, rate, recordedAt: new Date(at).toISOString() };
}

const tags = p => [...new Set((p.tags || []).map(String))].sort();
const val = (p, k) => String(p[k] || '');
export function gasMetaSignature(p) {
  return JSON.stringify([val(p, 'name').trim(), val(p, 'category'), tags(p)]);
}
export function gasOrdinarySignature(p) {
  return JSON.stringify([p.type, String(p.date), val(p, 'account'), val(p, 'to'), val(p, 'project'),
    val(p, 'category'), p.currency || 'IDR', Number(p.amount), Number(p.rate || 1),
    !!p.historical, val(p, 'name').trim(), tags(p)]);
}
export const gasOrdinary = p => !!p && ['EXPENSE', 'INCOME', 'TRANSFER'].includes(p.type) &&
  !p.card && !p.pocket && !p.bill && !p.purchase;

export function gasSupportedQueue(e) {
  if (!e.valid || !/^m_[0-9a-f]{16,64}$/.test(e.qid)) return false;
  const p = e.entry.p;
  switch (e.method) {
    case 'monoSaveLive': return !p.replaces && !p.void && typeof p.amount === 'number';
    case 'monoEditOrdinary083': return p.recovery086 === true && typeof p.expected === 'string' && (p.void === true || typeof p.next?.amount === 'number');
    case 'monoEditTxMeta081': return typeof p.expected === 'string' && typeof p.name === 'string' && Array.isArray(p.tags);
    case 'monoBudget083': return ['amount', 'percent', 'remove'].includes(p.mode) && typeof p.expected === 'string';
    default: return false;
  }
}

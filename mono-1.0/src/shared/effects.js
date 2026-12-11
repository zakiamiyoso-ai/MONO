// Pure transaction taxonomy and effect table, shared by the synthetic server and the client's optimistic mirror.
// In production the server is authoritative; the client mirror only drives display and never writes financial truth.
import { periodForDate } from './period.js';

export const TYPES = {
  EXPENSE: { label: 'Expense', sign: -1 },
  INCOME: { label: 'Income', sign: 1 },
  TRANSFER: { label: 'Transfer' },
  POCKET_ADD: { label: 'Add to pocket' },
  POCKET_RELEASE: { label: 'Release from pocket' },
  POCKET_SPEND: { label: 'Spend from pocket' },
  INVEST: { label: 'Invest' },
  CARD_PAYMENT: { label: 'Pay card' },
  BILL_PAYMENT: { label: 'Pay bill' },
};
export const SPENDING_TYPES = new Set(['EXPENSE', 'POCKET_SPEND', 'BILL_PAYMENT']);
export const isCardAccount = (accounts, id) => accounts.find(a => a.id === id)?.type === 'CARD';

// Returns deltas keyed by account/pocket/investment for one ACTIVE row.
export function effectOf(row, accounts) {
  const amt = Number(row.idr) || 0;
  const d = { wallets: {}, cards: {}, pockets: {}, investments: {} };
  const add = (bucket, id, v) => { if (!id) return; d[bucket][id] = (d[bucket][id] || 0) + v; };
  const fromCard = isCardAccount(accounts, row.account);
  switch (row.type) {
    case 'EXPENSE': fromCard ? add('cards', row.account, amt) : add('wallets', row.account, -amt); break;
    case 'INCOME': add('wallets', row.account, amt); break;
    case 'TRANSFER': add('wallets', row.account, -amt); add('wallets', row.to, amt); break;
    case 'POCKET_ADD': add('pockets', row.pocket, amt); break;
    case 'POCKET_RELEASE': add('pockets', row.pocket, -amt); break;
    case 'POCKET_SPEND': add('wallets', row.account, -amt); add('pockets', row.pocket, -amt); break;
    case 'INVEST': add('wallets', row.account, -amt); add('investments', row.investment, amt); break;
    case 'CARD_PAYMENT': add('wallets', row.account, -amt); add('cards', row.to, -amt); break;
    case 'BILL_PAYMENT': add('wallets', row.account, -amt); break;
    default: break;
  }
  return d;
}

// Identity-bound signature of the immutable part of a create (`txRequest085` analogue).
export function requestFields(p) {
  return { type: p.type, date: p.date, idr: Number(p.idr), name: p.name || '', account: p.account || '', to: p.to || '', category: p.category || '',
    contexts: [...(p.contexts || [])].sort(), project: p.project || '', pocket: p.pocket || '', investment: p.investment || '', bill: p.bill || '',
    foreign: p.foreign ? { currency: p.foreign.currency, amount: Number(p.foreign.amount), fx: Number(p.foreign.fx) } : null, recordedAt: Number(p.recordedAt) };
}
// Effective-state signature of a stored row (what an edit's `expected` binds to).
export function ordSig(row) {
  return [row.status || 'ACTIVE', row.type, row.date, row.idr, row.account || '', row.to || '', row.pocket || '', row.investment || '', row.bill || '', row.project || ''].join('|');
}
export function metaSig(row) { return [row.name || '', row.category || '', [...(row.contexts || [])].sort().join(',')].join('|'); }

export const periodOf = date => periodForDate(date).period_id;

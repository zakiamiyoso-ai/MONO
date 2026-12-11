import { formatPeriodName } from '../shared/format.js';
export const periodLabel = (p, short = false) => formatPeriodName(p, 'en-GB', short);
export const periodRange = p => { const [y, m] = p.split('-').map(Number); const f = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); return `${f.format(new Date(Date.UTC(y, m - 2, 25)))} – ${f.format(new Date(Date.UTC(y, m - 1, 24)))}`; };
export const TYPE_LABEL = { EXPENSE: 'Expense', INCOME: 'Income', TRANSFER: 'Transfer', POCKET_ADD: 'Add to pocket', POCKET_RELEASE: 'Release', POCKET_SPEND: 'Spend from pocket', INVEST: 'Invest', CARD_PAYMENT: 'Pay card', BILL_PAYMENT: 'Pay bill' };

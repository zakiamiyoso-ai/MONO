// Deterministic synthetic dataset for the synthetic backend. Names and amounts are invented; no real data.
import { periodForDate, shiftPeriod } from '../shared/period.js';
import { rng, sha256Hex, stable } from '../shared/util.js';
import { requestFields } from '../shared/effects.js';

export function buildSeed({ today = '2026-12-11', months = 10, seed = 20261211 } = {}) {
  const rand = rng(seed);
  const pick = a => a[Math.floor(rand() * a.length)];
  const currentPeriod = periodForDate(today).period_id;
  const periods = Array.from({ length: months }, (_, i) => shiftPeriod(currentPeriod, i - (months - 1)));

  const wallets = [
    { id: 'bca', name: 'Sample Main', brand: 'BCA', type: 'BANK', opening: 3200000, archived: false },
    { id: 'mandiri', name: 'Sample Bills', brand: 'Mandiri', type: 'BANK', opening: 1500000, archived: false },
    { id: 'jago', name: 'Sample Savings', brand: 'Jago', type: 'BANK', opening: 5000000, archived: false },
    { id: 'gopay', name: 'Sample Wallet', brand: 'GoPay', type: 'EWALLET', opening: 300000, archived: false },
    { id: 'blu', name: 'Sample Everyday', brand: 'blu', type: 'BANK', opening: 850000, archived: false },
    { id: 'jenius', name: 'Sample Flex', brand: 'Jenius', type: 'BANK', opening: 450000, archived: false },
    { id: 'card', name: 'Sample Card', brand: 'Other', type: 'CARD', opening: 0, limit: 15000000, archived: false },
  ];
  const categories = [
    ['food', 'Food & Beverage', '', 'EXPENSE'], ['groc', 'Groceries', 'food', 'EXPENSE'], ['dining', 'Dining', 'food', 'EXPENSE'], ['coffee', 'Coffee', 'food', 'EXPENSE'],
    ['transport', 'Transportation', '', 'EXPENSE'], ['fuel', 'Fuel', 'transport', 'EXPENSE'], ['parking', 'Parking', 'transport', 'EXPENSE'],
    ['utilities', 'Utilities', '', 'EXPENSE'], ['shopping', 'Shopping', '', 'EXPENSE'], ['health', 'Healthcare', '', 'EXPENSE'],
    ['entertainment', 'Entertainment', '', 'EXPENSE'], ['travel', 'Travel', '', 'EXPENSE'], ['salary', 'Salary', '', 'INCOME'], ['side', 'Side income', '', 'INCOME'],
  ].map(([id, name, parent, type]) => ({ id, name, parent, type, archived: false }));
  const leaf = ['groc', 'dining', 'coffee', 'fuel', 'parking', 'utilities', 'shopping', 'health', 'entertainment'];
  const names = { groc: ['Sample Market', 'Sample Grocer'], dining: ['Sample Lunch', 'Sample Dinner'], coffee: ['Sample Coffee'], fuel: ['Sample Fuel'], parking: ['Sample Parking'], utilities: ['Sample Electricity'], shopping: ['Sample Clothing', 'Sample Gadget'], health: ['Sample Clinic'], entertainment: ['Sample Cinema'] };
  const amounts = { groc: [180000, 420000], dining: [60000, 240000], coffee: [28000, 65000], fuel: [90000, 220000], parking: [5000, 20000], utilities: [350000, 520000], shopping: [150000, 900000], health: [120000, 380000], entertainment: [60000, 250000] };
  const contexts = [{ id: 'office', name: 'Office', archived: false }, { id: 'family', name: 'Family', archived: false }];
  const budgets = [
    { category: 'groc', period: 'DEFAULT', mode: 'amount', value: 2000000 },
    { category: 'dining', period: 'DEFAULT', mode: 'amount', value: 900000 },
    { category: 'fuel', period: 'DEFAULT', mode: 'amount', value: 700000 },
    { category: 'shopping', period: 'DEFAULT', mode: 'percent', value: 5 },
  ];
  const pockets = [{ id: 'qurban', name: 'Qurban', accountId: 'bca', target: 12000000, archived: false, projectId: '' }];
  const investments = [{ id: 'ef', name: 'Sample Emergency Fund', platform: 'Bibit', valuations: [] }];
  const bills = [{ id: 'bill-net', name: 'Sample Internet', amount: 450000, dueDay: 15, category: 'utilities', account: 'mandiri' }, { id: 'bill-phone', name: 'Sample Phone', amount: 180000, dueDay: 28, category: 'utilities', account: 'mandiri' }];
  const projects = [
    { id: 'trip-tokyo', name: 'Tokyo Autumn Escape', destination: 'Tokyo, Japan', currency: 'JPY', start: '2026-12-08', end: '2026-12-18', budget: 18000000, pocketId: '', revision: 1, status: 'ACTIVE', plan: [{ id: 'pl1', label: 'Hotel', amount: 8000000, expected: 'x' }, { id: 'pl2', label: 'Food', amount: 4000000, expected: 'x' }, { id: 'pl3', label: 'Transport', amount: 2500000, expected: 'x' }, { id: 'pl4', label: 'Shopping', amount: 3500000, expected: 'x' }], fxDefault: 108 },
    { id: 'trip-hokkaido', name: 'Hokkaido Winter', destination: 'Sapporo, Japan', currency: 'JPY', start: '2027-02-12', end: '2027-02-19', budget: 22000000, pocketId: '', revision: 1, status: 'ACTIVE', plan: [{ id: 'pl1', label: 'Flights', amount: 9000000, expected: 'x' }, { id: 'pl2', label: 'Hotel', amount: 7000000, expected: 'x' }, { id: 'pl3', label: 'Food', amount: 4000000, expected: 'x' }], fxDefault: 108 },
    { id: 'trip-bali', name: 'Bali Long Weekend', destination: 'Ubud, Bali', currency: 'IDR', start: '2026-10-02', end: '2026-10-05', budget: 6000000, pocketId: '', revision: 1, status: 'ACTIVE', plan: [{ id: 'pl1', label: 'Villa', amount: 3000000, expected: 'x' }], fxDefault: 0 },
  ];

  const closedPeriods = periods.filter(p => p < shiftPeriod(currentPeriod, -1));
  const rows = [];
  let n = 0;
  for (const period of periods) {
    const [y, m] = period.split('-').map(Number);
    const start = Date.UTC(y, m - 2, 25);
    const dateAt = k => new Date(start + k * 864e5).toISOString().slice(0, 10);
    const add = o => {
      if (o.date > today) return;
      const id = `tx_${String(++n).padStart(5, '0')}`;
      const row = { id, to: '', pocket: '', investment: '', bill: '', project: '', contexts: [], status: 'ACTIVE', foreign: null, flags: {}, ...o };
      row.recordedAt = Date.parse(`${row.date}T05:00:00Z`) + n * 1000;
      row.req = sha256Hex(stable(requestFields(row)));
      rows.push(row);
    };
    add({ date: dateAt(0), type: 'INCOME', name: 'Sample Salary', category: 'salary', account: 'bca', idr: 8500000 });
    if (rand() < 0.6) add({ date: dateAt(8 + Math.floor(rand() * 14)), type: 'INCOME', name: pick(['Sample Freelance', 'Sample Consulting']), category: 'side', account: 'bca', idr: Math.round((900000 + rand() * 1800000) / 1000) * 1000 });
    add({ date: dateAt(2), type: 'POCKET_ADD', name: 'Save to Qurban', category: '', account: 'bca', pocket: 'qurban', idr: 250000 });
    add({ date: dateAt(3), type: 'INVEST', name: 'Emergency fund top-up', category: '', account: 'bca', investment: 'ef', idr: 400000 });
    add({ date: dateAt(1), type: 'TRANSFER', name: 'Move to bills', category: '', account: 'bca', to: 'mandiri', idr: 1000000 });
    add({ date: dateAt(4), type: 'TRANSFER', name: 'Monthly savings', category: '', account: 'bca', to: 'jago', idr: 2000000 });
    add({ date: dateAt(1), type: 'TRANSFER', name: 'Top up wallet', category: '', account: 'bca', to: 'gopay', idr: 700000 });
    if (period === currentPeriod) {
      const jp = (d, name, cat, yen, acct, tag) => add({ date: d, type: 'EXPENSE', name, category: cat, account: acct, project: 'trip-tokyo', idr: Math.round(yen * 108), foreign: { currency: 'JPY', amount: yen, fx: 108 }, contexts: tag ? ['family'] : [] });
      jp('2026-12-08', 'Sample Hotel Shinjuku', 'travel', 60000, 'card', true); jp('2026-12-08', 'Sample Airport Train', 'transport', 3070, 'gopay'); jp('2026-12-08', 'Sample Ramen', 'dining', 1450, 'gopay');
      jp('2026-12-09', 'Sample Metro Pass', 'transport', 2800, 'gopay'); jp('2026-12-09', 'Sample Sushi Counter', 'dining', 6800, 'gopay', true); jp('2026-12-09', 'Sample Coffee Kissaten', 'coffee', 780, 'gopay');
      jp('2026-12-10', 'Sample Museum Ticket', 'entertainment', 2500, 'gopay'); jp('2026-12-10', 'Sample Department Store', 'shopping', 18400, 'card', true); jp('2026-12-10', 'Sample Izakaya', 'dining', 5200, 'gopay');
      jp('2026-12-11', 'Sample Bakery', 'coffee', 640, 'gopay'); jp('2026-12-11', 'Sample Ticket Day Trip', 'transport', 4200, 'gopay');
      add({ date: '2026-12-02', type: 'EXPENSE', name: 'Sample Flights Hokkaido', category: 'travel', account: 'card', project: 'trip-hokkaido', idr: 6200000 });
      add({ date: '2026-12-05', type: 'EXPENSE', name: 'Sample Ski Hotel Deposit', category: 'travel', account: 'bca', project: 'trip-hokkaido', idr: 1500000 });
    }
    if (period === '2026-10') { add({ date: '2026-10-02', type: 'EXPENSE', name: 'Sample Villa', category: 'travel', account: 'bca', project: 'trip-bali', idr: 2800000 }); add({ date: '2026-10-03', type: 'EXPENSE', name: 'Sample Warung', category: 'dining', account: 'gopay', project: 'trip-bali', idr: 180000 }); add({ date: '2026-10-04', type: 'EXPENSE', name: 'Sample Spa', category: 'health', account: 'gopay', project: 'trip-bali', idr: 650000 }); add({ date: '2026-10-04', type: 'EXPENSE', name: 'Sample Scooter', category: 'transport', account: 'gopay', project: 'trip-bali', idr: 150000 }); }
    for (let i = 0; i < 34; i++) {
      const cat = pick(leaf); const [lo, hi] = amounts[cat];
      const tag = rand() < 0.2 ? [pick(contexts).id] : [];
      const card = rand() < 0.12;
      add({ date: dateAt(Math.floor(rand() * 30)), type: 'EXPENSE', name: pick(names[cat]), category: cat, account: card ? 'card' : (cat === 'utilities' ? 'mandiri' : pick(['bca', 'bca', 'gopay'])), idr: Math.round((lo + rand() * (hi - lo)) / 1000) * 1000, contexts: tag });
    }
    if (period <= shiftPeriod(currentPeriod, -1)) add({ date: dateAt(10), type: 'CARD_PAYMENT', name: 'Card settlement', category: '', account: 'bca', to: 'card', idr: 600000 });
  }
  // Investment valuations: one per closed period (24th), derived from contributions-to-date with a gentle deterministic drift. Recorded points only.
  { const inv = investments[0]; let k = 0; for (const p of periods) { const at = `${p}-24`; if (at > today) continue; const cum = rows.filter(r => r.type === 'INVEST' && r.investment === inv.id && r.date <= at).reduce((a, r) => a + r.idr, 0); if (!cum) continue; inv.valuations.push({ id: `v${k}`, at, value: Math.round((cum * (1 + 0.006 * (k + 1) + 0.02 * Math.sin(k * 1.7))) / 1000) * 1000 }); k++; } }
  // Openings are derived so no wallet ever dips below zero in the synthetic history (plus a fixed buffer).
  const run = {}; const low = {};
  for (const r of [...rows].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.recordedAt - y.recordedAt))) {
    const move = (id, v) => { if (!id || id === 'card') return; run[id] = (run[id] || 0) + v; low[id] = Math.min(low[id] || 0, run[id]); };
    if (r.type === 'INCOME') move(r.account, r.idr);
    else if (r.type === 'TRANSFER') { move(r.account, -r.idr); move(r.to, r.idr); }
    else if (['EXPENSE', 'POCKET_SPEND', 'INVEST', 'BILL_PAYMENT', 'CARD_PAYMENT'].includes(r.type)) move(r.account, -r.idr);
  }
  const buffer = { bca: 4000000, mandiri: 900000, jago: 2500000, gopay: 150000 };
  for (const w of wallets) if (w.type !== 'CARD') w.opening = Math.ceil((-(low[w.id] || 0) + (buffer[w.id] || 0)) / 1000) * 1000;
  return { today, currentPeriod, periods, wallets, categories, contexts, budgets, pockets, investments, bills, projects, closedPeriods, transactions: rows, groupTargets: { needs: 50, wants: 30, savings: 20 } };
}

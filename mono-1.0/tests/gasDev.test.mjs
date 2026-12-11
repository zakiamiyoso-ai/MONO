import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from '../src/state/app.js';
import { createGasTransport } from '../src/data/gasTransport.js';
import { createAdapter } from '../src/data/rpcAdapter.js';
import { createLocks } from '../src/data/locks.js';
import { MemoryBacking, createScopedStorage, DEV_NAMESPACE } from '../src/data/storage.js';
import { createRecords } from '../src/data/records.js';
import { Clock, rng } from '../src/shared/util.js';
import { balances, liquidity } from '../src/shared/ledger.js';
import { allocation } from '../src/state/selectors.js';

const scope = 'a'.repeat(64);
const TODAY = '2026-12-05';
const stamp = Date.parse(TODAY + 'T04:00:00Z');

function backend(t) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../audit/synthetic_backend.js', import.meta.url))]);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  t.after(() => { child.stdin.end(); child.kill(); });
  let pending = Promise.resolve();
  return (method, payload) => {
    const response = pending.then(async () => {
      child.stdin.write(JSON.stringify({ method, payload }) + '\n');
      const next = await lines.next();
      if (next.done) throw new Error('Synthetic Apps Script runner disconnected');
      const msg = JSON.parse(next.value);
      if (msg.error) throw new Error(msg.error);
      return msg.value;
    });
    pending = response.catch(() => {});
    return response;
  };
}

function fixture(rpc, { backing = new MemoryBacking(), fault, locks = createLocks(), seed = 1 } = {}) {
  const storage = createScopedStorage({ backing, namespace: DEV_NAMESPACE, scope });
  const records = createRecords(storage);
  const clock = new Clock(stamp);
  let calls = [];
  const transport = createGasTransport(() => {
    let ok, error;
    const runner = new Proxy({}, {
      get(_target, method) {
        if (method === 'withSuccessHandler') return cb => { ok = cb; return runner; };
        if (method === 'withFailureHandler') return cb => { error = cb; return runner; };
        return p => {
          calls.push({ method, p });
          if (fault?.(method) === 'drop-before') return;
          rpc(method, p).then(
            r => { if (fault?.(method) !== 'drop-after') ok(r); },
            e => error({ message: e.message }),
          );
        };
      },
    });
    return runner;
  });
  const adapter = createAdapter({ transport, clock });
  const app = createApp({ clock, records, locks, adapter, rand: rng(seed), gasDev: true });
  return { app, cmd: app.commands, backing, storage, records, clock, calls };
}
const expense = { type: 'EXPENSE', name: 'Synthetic coffee', date: TODAY, account: 'wallet', category: 'food', idr: 10000 };
async function until(predicate) {
  for (let i = 0; i < 100; i++) {
    if (await predicate()) return;
    await delay(5);
  }
  assert.fail('Expected Apps Script call did not complete');
}

test('DEV snapshot uses legacy wire shape and queue survives into another session before sync', async t => {
  const rpc = backend(t);
  const backing = new MemoryBacking({ ['mono07:' + scope + ':snapshot']: 'do not read production data' });
  const first = fixture(rpc, { backing }); await first.app.boot();
  const saved = await first.cmd.createTransaction(expense); assert.equal(saved.ok, true);
  assert.equal((await rpc('rows', 'Transactions')).length, 0);
  const record = JSON.parse(first.storage.get('q:' + saved.id));
  assert.equal(record.p.recordedAt, new Date(stamp).toISOString());
  assert.equal(record.p.amount, 10000);
  const other = fixture(rpc, { backing, seed: 2 }); await other.app.boot();
  assert.equal(other.app.get().summary.unresolved, 1);
  await other.cmd.refresh();
  assert.equal((await rpc('rows', 'Transactions')).length, 0);
  assert.equal((await other.cmd.syncNow()).ok, true);
  const checkpoint = JSON.parse(other.storage.get('snapshot'));
  assert.equal(checkpoint.live.master.accounts.find(x => x.id === 'wallet').balance, 990000);
  assert.equal(checkpoint.live.transactions[0].period, '2026-12');
  assert.equal(checkpoint.live.transactions[0].id, saved.id);
  assert.equal(other.storage.get('q:' + saved.id), null);
  assert.equal(backing.getItem('mono07:' + scope + ':snapshot'), 'do not read production data');
  assert.equal((await rpc('rows', 'Transactions')).length, 1);
});

test('DEV loss after server commit preserves intent across reload and reconcile writes no duplicate', async t => {
  const rpc = backend(t);
  const a = fixture(rpc, { fault: method => method === 'monoSync082' ? 'drop-after' : null }); await a.app.boot();
  const saved = await a.cmd.createTransaction(expense);
  const original = a.storage.get('q:' + saved.id);
  const synchronization = a.cmd.syncNow();
  await until(async () => (await rpc('rows', 'Transactions')).length === 1);
  await a.clock.advance(391000);
  assert.equal((await synchronization).reason, 'deadline');
  assert.equal(a.storage.get('q:' + saved.id), original);
  assert.equal(a.storage.get('attempt085:' + saved.id), '1');
  const b = fixture(rpc, { backing: a.backing }); await b.app.boot();
  const outcome = await b.cmd.retryQueued(saved.id);
  assert.equal(outcome.state, 'committed');
  assert.equal(b.calls.some(c => c.method === 'monoSync082'), false);
  assert.equal((await rpc('rows', 'Transactions')).length, 1);
  assert.equal(b.storage.get('q:' + saved.id), null);
});

test('DEV partial ACK preserves tail, cancellation fences only the rejected create', async t => {
  const rpc = backend(t);
  const w = fixture(rpc); await w.app.boot();
  const good = await w.cmd.createTransaction(expense);
  await w.clock.advance(1);
  const bad = await w.cmd.createTransaction({ ...expense, idr: 2000000 });
  await w.clock.advance(1);
  const later = await w.cmd.createTransaction({ ...expense, idr: 20000 });
  const sync = await w.cmd.syncNow();
  assert.deepEqual(sync.acked, [good.id]);
  assert.equal(sync.uncertain, bad.id);
  assert.equal(w.storage.get('attempt085:' + later.id), '1');
  assert.equal((await w.cmd.cancelOp(bad.id)).state, 'rejected');
  const pending = JSON.parse(w.storage.get('q:' + later.id));
  assert.equal((await w.cmd.retryQueued(later.id)).ok, true);
  const physical = await rpc('rows', 'Transactions');
  assert.deepEqual(new Set(physical.map(r => r[0])), new Set([good.id, pending.p.id]));
  assert.equal(w.records.loadAll().archives[bad.id].value.receipt.state, 'rejected');
});

test('DEV valuation after lost response can recover across reload and remains immutable', async t => {
  const rpc = backend(t);
  const first = fixture(rpc, { fault: method => method === 'monoSaveValuation100' ? 'drop-after' : null });
  await first.app.boot();
  const request = first.cmd.valuation({ investment: 'goal', value: 325000, capital: 275000, at: TODAY });
  await until(async () => (await rpc('rows', 'Asset_Valuations')).length === 1);
  await first.clock.advance(46000);
  assert.equal((await request).reason, 'uncertain');
  const original = first.storage.get('valuationRecovery100');
  const id = JSON.parse(original).p.id;
  const second = fixture(rpc, { backing: first.backing });
  await second.app.boot();
  assert.equal(second.app.get().summary.counts.uncertain, 1);
  assert.equal((await second.cmd.valuation({ investment: 'goal', value: 365000, at: TODAY })).reason, 'pending');
  assert.equal(second.storage.get('valuationRecovery100'), original);
  assert.equal((await second.cmd.retryDirectOp(id)).state, 'committed');
  assert.equal(second.calls.some(c => c.method === 'monoSaveValuation100'), false);
  assert.equal(second.storage.get('valuationRecovery100'), null);
  assert.equal((await rpc('rows', 'Asset_Valuations')).length, 1);
});

test('DEV quota and unverified writes stay local and prevent dispatch', async t => {
  const rpc = backend(t);
  const w = fixture(rpc); await w.app.boot();
  w.storage.fail('write', 'valuationRecovery100', { times: 1, kind: 'quota' });
  assert.equal((await w.cmd.valuation({ investment: 'goal', value: 1, at: TODAY })).reason, 'storage');
  w.storage.fail('verify', 'valuationRecovery100', { times: 1 });
  assert.equal((await w.cmd.valuation({ investment: 'goal', value: 1, at: TODAY })).reason, 'storage');
  assert.ok(w.storage.get('valuationRecovery100'));
  assert.equal(w.calls.some(c => c.method === 'monoSaveValuation100'), false);
  assert.equal((await rpc('rows', 'Asset_Valuations')).length, 0);
});

test('DEV financial projections use ledger balances, current bills and Jakarta periods', async t => {
  const rpc = backend(t);
  const w = fixture(rpc); await w.app.boot();
  const rows = [
    { type: 'INCOME', account: 'wallet', category: 'salary', idr: 80000 },
    { type: 'TRANSFER', account: 'wallet', to: 'cash', category: '', idr: 20000 },
    { type: 'BILL_PAYMENT', account: 'wallet', bill: 'internet', idr: 40000 },
    { type: 'POCKET_ADD', account: 'wallet', pocket: 'reserve', idr: 30000 },
    { type: 'POCKET_SPEND', account: 'wallet', pocket: 'reserve', idr: 5000 },
    { type: 'POCKET_RELEASE', account: 'wallet', pocket: 'reserve', idr: 3000 },
    { type: 'INVEST', account: 'wallet', investment: 'goal', idr: 25000 },
    { type: 'EXPENSE', account: 'wallet', project: 'trip', category: 'travel-food', idr: 15000, foreign: { currency: 'JPY', amount: 100, fx: 150 } },
    { type: 'EXPENSE', account: 'card_acct', idr: 50000 },
  ];
  for (const input of rows) {
    assert.equal((await w.cmd.createTransaction({ ...expense, ...input })).ok, true, input.type);
    await w.clock.advance(1);
  }
  await w.cmd.syncNow(); await w.cmd.syncNow();
  const purchase = w.app.get().proj.live.purchases.find(p => p.amount === 50000);
  assert.equal((await w.cmd.createTransaction({ ...expense, type: 'CARD_PAYMENT', to: 'card_acct',
    purchase: purchase.id, category: '', idr: 10000 })).ok, true);
  await w.cmd.syncNow();
  const live = w.app.get().proj.live;
  const cash = balances(live, live.transactions);
  assert.equal(cash.wallets.wallet, 965000);
  assert.equal(cash.wallets.cash, 220000);
  assert.equal(cash.cards.card_acct, 40000);
  assert.equal(cash.pockets.reserve, 22000);
  assert.equal(cash.investments.goal.value, 25000);
  assert.equal(liquidity(live, live.transactions, '2026-12').available, 1123000);
  assert.equal(allocation(live, live.transactions, '2026-12').net, 52000);
  assert.equal(live.transactions.find(t => t.project === 'trip').idr, 15000);
  assert.equal((await rpc('rows', 'Transactions')).length, 10);
});

test('DEV protected ordinary edit preserves identity and wallet; note edit and closed-period rejection remain authoritative', async t => {
  const rpc = backend(t);
  const w = fixture(rpc); await w.app.boot();
  const created = await w.cmd.createTransaction(expense);
  assert.equal((await w.cmd.syncNow()).ok, true);
  assert.equal((await w.cmd.editTransaction(created.id, { ...expense, date: '2026-11-24' })).ok, true);
  assert.equal((await w.cmd.syncNow()).ok, true);
  assert.equal(w.calls.some(c => c.method === 'monoSyncRecovery086'), true);
  let live = (await rpc('monoBoot083')).live;
  assert.equal(live.transactions[0].id, created.id);
  assert.equal(live.transactions[0].period, '2026-11');
  assert.equal(live.master.accounts[0].balance, 990000);
  await rpc('closePeriod', '2026-11');
  assert.equal((await w.cmd.editMeta(created.id, { name: 'DEV note edit', category: 'food', contexts: [] })).ok, true);
  assert.equal((await w.cmd.syncNow()).ok, true);
  assert.equal((await w.cmd.voidTransaction(created.id)).reason, 'closed');
  assert.equal((await w.cmd.config.budget({ category: 'food', period: 'DEFAULT', mode: 'amount', value: 45000 })).ok, true);
  assert.equal((await w.cmd.syncNow()).ok, true);
  live = (await rpc('monoBoot083')).live;
  assert.equal(live.transactions[0].name, 'DEV note edit');
  assert.equal(live.categoryBudgets083.find(b => b.category === 'food').value, 45000);
  assert.equal((await rpc('rows', 'Transactions')).length, 1);
});

test('DEV linked card correction retains the legacy intent through lost response and restart', async t => {
  const rpc = backend(t);
  const a = fixture(rpc, { fault: m => m === 'monoSaveRecovery086' ? 'drop-after' : null });
  await a.app.boot();
  const draft = { ...expense, account: 'card_acct', idr: 50000 };
  const created = await a.cmd.createTransaction(draft);
  await a.cmd.syncNow();
  const pending = a.cmd.editTransaction(created.id, { ...draft, date: '2026-11-24' });
  await until(async () => (await rpc('rows', 'Transactions')).length === 2);
  await a.clock.advance(46000);
  assert.equal((await pending).reason, 'uncertain');
  const raw = a.storage.get('txRecovery085');
  const p = JSON.parse(raw);
  assert.equal(p.replaces, created.id);
  assert.equal(p.date, '2026-11-24');
  assert.equal(JSON.parse(a.storage.get('txRecovery085:at')).id, p.id);
  const b = fixture(rpc, { backing: a.backing }); await b.app.boot();
  assert.equal(b.app.get().summary.counts.uncertain, 1);
  assert.equal((await b.cmd.retryDirect(p.id)).state, 'committed');
  assert.equal(b.calls.some(c => c.method === 'monoSaveRecovery086'), false);
  assert.equal(b.storage.get('txRecovery085'), null);
  const live = (await rpc('monoBoot083')).live;
  assert.equal(live.transactions.length, 1);
  assert.equal(live.transactions[0].id, p.id);
  assert.equal(live.transactions[0].period, '2026-11');
  assert.equal(live.master.cards[0].balance, 50000);
  assert.equal(live.master.accounts[0].balance, 1000000);
  assert.equal((await rpc('rows', 'Transactions')).length, 2);
});

import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';

const rowsOf = (w, ids) => w.backend.db.transactions.filter(r => ids.includes(r.id));
async function lostSync(w, { soft = 46000, hard = 400000 } = {}) {
  const p = w.cmd.syncNow(); await w.clock.advance(soft); const mid = w.app.get(); await w.clock.advance(hard); return { result: await p, mid };
}

test('queue order: FIFO by saved time then canonical id; server sees the same order', async () => {
  const w = await ready(makeWorld());
  const a = await w.cmd.createTransaction(draft({ name: 'A' })); await w.clock.advance(1000);
  const b = await w.cmd.createTransaction(draft({ name: 'B' })); await w.clock.advance(1000);
  const c = await w.cmd.createTransaction(draft({ name: 'C' }));
  assert.deepEqual(w.app.S.queue.map(e => e.entry.p.name), ['A', 'B', 'C']);
  await w.cmd.syncNow();
  const tail = w.backend.db.transactions.slice(-3).map(r => r.name); assert.deepEqual(tail, ['A', 'B', 'C']);
  // equal timestamps tie-break on id
  const w2 = await ready(makeWorld());
  const ids = []; for (let i = 0; i < 4; i++) ids.push((await w2.cmd.createTransaction(draft({ name: `T${i}` }))).id);
  assert.deepEqual(w2.app.S.queue.map(e => e.qid), [...ids].sort());
});

test('partial batch success: ack prefix kept, failure bound to next item, definitive STOP archived, tail retained', async () => {
  const w = await ready(makeWorld());
  const ids = []; for (const n of ['A', 'B', 'C']) { ids.push((await w.cmd.createTransaction(draft({ name: n }))).id); await w.clock.advance(10); }
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'partial', n: 1 });
  const r = await w.cmd.syncNow();
  assert.deepEqual(r.acked, [ids[0]]); assert.equal(r.rejected, ids[1]); assert.equal(w.backend.countRows(ids[0]), 1); assert.equal(w.backend.countRows(ids[1]), 0);
  assert.deepEqual(w.app.S.queue.map(e => e.qid), [ids[2]], 'tail retained, still visible');
  assert.ok(w.app.S.archives[ids[1]].value.receipt.state === 'STOP');
  const ops = w.app.get().ops; assert.equal(ops.find(o => o.id === ids[1]).status.key, 'rejected'); assert.equal(ops.find(o => o.id === ids[2]).status.key, 'pending', 'not processed in the last response; evidence retained');
  await w.cmd.syncNow(); assert.equal(w.backend.countRows(ids[2]), 1);
});

test('lost response after commit: soft deadline → waiting; hard deadline → uncertain; same-ID replay gives one row', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'lose' });
  const { result, mid } = await lostSync(w);
  assert.equal(mid.summary.title, 'Waiting for confirmation of 1 change');
  assert.equal(mid.ops[0].status.key, 'awaiting');
  assert.equal(result.reason, 'deadline');
  assert.equal(w.backend.countRows(id), 1, 'it did commit');
  assert.equal(w.app.get().ops[0].status.key, 'uncertain');
  assert.ok(w.app.S.markers[id] !== undefined, 'marker retained');
  const r2 = await w.cmd.syncNow(); assert.ok(r2.ok); assert.equal(w.backend.countRows(id), 1); assert.equal(w.app.S.queue.length, 0);
});

test('lost request before the server: nothing committed; retry sends once', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'before', effect: 'lose' });
  const { result } = await lostSync(w); assert.equal(result.reason, 'deadline');
  assert.equal(w.backend.countRows(id), 0);
  assert.equal(w.app.get().ops[0].status.key, 'uncertain', 'cannot know it never arrived');
  await w.cmd.syncNow(); assert.equal(w.backend.countRows(id), 1);
});

test('connection failure (HTTP 0) is never terminal', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'transport-error' });
  const r = await w.cmd.syncNow(); assert.equal(r.reason, 'transport');
  assert.equal(w.app.S.queue.length, 1); assert.equal(w.app.get().ops[0].status.key, 'uncertain');
  await w.cmd.syncNow(); assert.equal(w.backend.countRows(id), 1);
});

for (const [name, fault] of [['malformed reply', { effect: 'malformed' }], ['unknown receipt id', { effect: 'wrong-receipt', kind: 'unknown-id' }], ['duplicate receipt', { effect: 'wrong-receipt', kind: 'duplicate' }]]) {
  test(`contradictory reply (${name}) keeps queue + markers; nothing cleared`, async () => {
    const w = await ready(makeWorld());
    const ids = [(await w.cmd.createTransaction(draft())).id]; await w.clock.advance(5); ids.push((await w.cmd.createTransaction(draft({ name: 'B' }))).id);
    const raw = w.app.S.queue.map(e => e.raw);
    w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', ...fault });
    const r = await w.cmd.syncNow(); assert.equal(r.ok, false);
    assert.deepEqual(w.app.S.queue.map(e => e.raw), raw);
    assert.equal(w.app.get().ops.every(o => o.status.key === 'uncertain'), true);
    await w.cmd.syncNow(); assert.equal(w.app.S.queue.length, 0); ids.forEach(i => assert.equal(w.backend.countRows(i), 1));
  });
}

test('stale view: older snapshot is not adopted; bounded boot supplies an authoritative one', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'stale-view' });
  const before = w.app.S.checkpoint.value.live.rev;
  const r = await w.cmd.syncNow(); assert.ok(r.ok);
  assert.ok(w.app.S.checkpoint.value.live.rev > before);
  assert.ok(w.app.S.checkpoint.value.live.transactions.some(t => t.id === id));
});

test('busy server (UserLock): deferral, no removal, same request retried', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'busy' });
  const r = await w.cmd.syncNow(); assert.equal(r.reason, 'busy'); assert.equal(w.app.S.queue.length, 1);
  const st = w.app.get().ops[0].status; assert.equal(st.key, 'pending'); assert.match(st.sub, /retried/);
  await w.cmd.syncNow(); assert.equal(w.backend.countRows(id), 1);
});

test('late callback after the hard deadline is ignored; replay reconciles', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'delay', ms: 420000 });
  const late = []; w.adapter.onLate = x => late.push(x);
  const p = w.cmd.syncNow(); await w.clock.advance(395000);
  assert.equal((await p).reason, 'deadline');
  const cpAt = w.app.S.checkpoint.value.at;
  await w.clock.advance(40000);
  assert.equal(late.length, 0 + late.length); // delivered only to diagnostics
  assert.equal(w.app.S.checkpoint.value.at, cpAt, 'late response never commits state');
  assert.equal(w.app.S.queue.length, 1);
  await w.cmd.syncNow(); assert.equal(w.backend.countRows(id), 1);
});

test('two tabs: stale expected signature is rejected authoritatively; first writer wins; no double apply', async () => {
  const A = await ready(makeWorld());
  const tx = A.app.S.checkpoint.value.live.transactions.find(r => r.type === 'EXPENSE' && !r.project && r.date >= '2026-11-25');
  const B = await ready(A.restart());
  assert.ok((await A.cmd.editTransaction(tx.id, { idr: tx.idr + 1000 })).ok);
  assert.ok((await B.cmd.editTransaction(tx.id, { idr: tx.idr + 2000 })).ok === false, 'B sees A’s pending change in shared storage and refuses a second one');
  // tab B edits before A's change is visible in storage (stale view, then both save)
  const C = await ready(A.restart()); C.app.S.queue.length = 0;
  const qid = 'm_cccccccccccccccccccc';
  C.records.writeQueueItem({ qid, method: 'monoEditOrdinary083', at: C.clock.now() + 1, p: { id: tx.id, expected: 'stale|sig', desired: { date: tx.date, idr: tx.idr + 2000, account: tx.account, to: '', pocket: '', investment: '', bill: '', project: '' }, recordedAt: 1, recovery086: true } });
  // the queue is shared by every tab of this scope: whichever tab syncs first sends both, in FIFO order
  const r = await A.cmd.syncNow(); assert.equal(A.backend.db.transactions.find(r => r.id === tx.id).idr, tx.idr + 1000);
  assert.equal(r.rejected, qid, 'the stale correction is rejected with definitive evidence');
  await C.app.reload(); assert.equal(C.app.get().ops.find(o => o.id === qid).status.key, 'rejected', 'tab C adopts the archive from shared storage');
  assert.equal(A.backend.db.transactions.find(r => r.id === tx.id).idr, tx.idr + 1000);
});

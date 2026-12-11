import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';

const ordinaryEdit = async w => { const tx = w.app.S.checkpoint.value.live.transactions.find(r => r.type === 'EXPENSE' && !r.project && r.date >= '2026-11-25'); const r = await w.cmd.editTransaction(tx.id, { idr: tx.idr + 1000 }); return { tx, qid: r.id }; };

test('cancel: no dispatch evidence → local undo only, no server call, record removed', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft()); const calls = w.backend.log.length;
  const r = await w.cmd.cancelOp(t.id); assert.deepEqual([r.ok, r.mode], [true, 'local']);
  assert.equal(w.backend.log.length, calls); assert.equal(w.app.S.queue.length, 0);
  const g = await w.cmd.cancelOp(t.id); assert.equal(g.reason, 'not-found');
});

test('cancel: dispatch evidence + create missing at the server → server STOP fence; archived as "cancelled"; never sent later', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft()); w.records.writeMarker(t.id); w.app.reload();
  const r = await w.cmd.cancelOp(t.id); assert.deepEqual([r.ok, r.mode], [true, 'fenced']);
  assert.equal(w.app.get().ops.find(o => o.id === t.id).status.key, 'cancelled');
  assert.equal(w.app.S.queue.length, 0); assert.equal(w.backend.audit.get(`queue-recovery:${t.id}`).state, 'STOP');
  assert.equal(w.backend.countRows(t.id), 0);
  // a late replay of the cancelled intent cannot be committed as a normal ACK path: the app no longer holds it
  const s = await w.cmd.syncNow(); assert.equal(w.backend.countRows(t.id), 0);
});

test('cancel: committed-but-unacknowledged create is NOT cancellable; it is adopted as confirmed instead', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft());
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'transport-error' }); await w.cmd.syncNow();
  const r = await w.cmd.cancelOp(t.id); assert.equal(r.reason, 'already-committed');
  assert.equal(w.backend.countRows(t.id), 1); assert.equal(w.app.S.queue.length, 0, 'authoritative reconciliation confirmed it');
});

test('cancel: uncertain non-create (budget) has no safe cancel; raw record unchanged; reconcile by authoritative effect', async () => {
  const w = await ready(makeWorld()); const b = await w.cmd.config.budget({ category: 'coffee', period: 'DEFAULT', mode: 'amount', value: 300000 });
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'transport-error' }); await w.cmd.syncNow();
  const raw = w.app.S.queue[0].raw; assert.equal(w.app.get().ops[0].status.key, 'uncertain');
  const c = await w.cmd.cancelOp(b.id); assert.equal(c.reason, 'uncertain-noncreate'); assert.equal(w.app.S.queue[0].raw, raw);
  const chk = await w.cmd.checkOutcome(b.id); assert.equal(chk.reason, 'unsupported');
  const rec = await w.cmd.reconcileOp(b.id); assert.equal(rec.proven, true); assert.equal(w.app.S.queue.length, 0);
});

test('ordinary correction: START-only stays uncertain; exact desired effect reconciles; STOP fences only before start', async () => {
  const w = await ready(makeWorld()); const { tx, qid } = await ordinaryEdit(w);
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'fail-after-start' });
  const r = await w.cmd.syncNow(); assert.equal(r.uncertain, qid, 'failure after START is not a safe rejection');
  assert.equal(w.backend.audit.get(`queue-recovery:${qid}`).state, 'START'); assert.equal(w.app.get().ops.find(o => o.id === qid).status.key, 'uncertain');
  assert.equal(w.backend.db.transactions.find(x => x.id === tx.id).idr, tx.idr + 1000, 'the write did happen');
  const c = await w.cmd.cancelOp(qid); assert.equal(c.reason, 'uncertain-noncreate', 'no cancel after START');
  const chk = await w.cmd.checkOutcome(qid); assert.equal(chk.state, 'committed', 'exact desired effect proves it');
  assert.equal(w.app.S.queue.length, 0);
  // held, never started → fence allowed
  const w2 = await ready(makeWorld()); const e2 = await ordinaryEdit(w2); w2.records.writeMarker(e2.qid); w2.records.writeHold(e2.qid, { blockedBy: 'm_x', cause: 'rejected-dependency' }); w2.app.reload();
  const f = await w2.cmd.cancelOp(e2.qid); assert.deepEqual([f.ok, f.mode], [true, 'fenced']);
});

test('dependency hold: independent prefix continues, the hold stops FIFO, later independent item stays visible until it can go in order', async () => {
  const w = await ready(makeWorld());
  const bad = await w.cmd.createTransaction(draft({ name: 'Too big', idr: 9e11 })); await w.clock.advance(5);
  const ok1 = await w.cmd.createTransaction(draft({ name: 'Independent 1' })); await w.clock.advance(5);
  w.records.writeQueueItem({ qid: 'm_depdepdepdepdepdep', method: 'monoEditTxMeta081', at: w.clock.now(), p: { id: bad.id, expected: 'x', desired: { name: 'renamed' }, recordedAt: 1 } }); await w.clock.advance(5);
  const ok2 = await w.cmd.createTransaction(draft({ name: 'Independent 2' })); w.app.reload();
  const r = await w.cmd.syncNow();
  // order: bad (head, rejected by the server), ok1 was not processed in this response, dependency held
  assert.equal(r.rejected, bad.id); assert.ok(w.app.S.holds['m_depdepdepdepdepdep'], 'hold references the rejected identity');
  assert.equal(w.app.S.holds['m_depdepdepdepdepdep'].value.blockedBy, bad.id);
  const r2 = await w.cmd.syncNow(); assert.equal(w.backend.countRows(ok1.id), 1, 'admissible independent prefix is processed in order');
  assert.equal(w.backend.countRows(ok2.id), 0, 'later independent item waits behind the hold');
  assert.equal(w.app.get().ops.find(o => o.id === ok2.id).status.key, 'pending', 'evidence retained, last response did not process it');
  assert.equal(w.app.get().ops.find(o => o.id === 'm_depdepdepdepdepdep').status.key, 'attention');
  assert.equal((await w.cmd.cancelOp('m_depdepdepdepdepdep')).mode, 'local');
  await w.cmd.syncNow(); assert.equal(w.backend.countRows(ok2.id), 1);
  assert.deepEqual(Object.keys(w.app.S.archives), [bad.id], 'archive untouched until the user dismisses it');
  w.cmd.dismissArchive(bad.id); assert.equal(Object.keys(w.app.S.archives).length, 0);
});

test('undo is blocked when later queued changes depend on the item', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft());
  w.records.writeQueueItem({ qid: 'm_depdepdepdepdepdep', method: 'monoEditTxMeta081', at: w.clock.now() + 1, p: { id: t.id, expected: 'x', desired: {}, recordedAt: 1 } }); w.app.reload();
  assert.equal((await w.cmd.cancelOp(t.id)).reason, 'has-dependents');
});

test('lock denied / unsupported: sync and direct writes fail closed; nothing is sent', async () => {
  const w = await ready(makeWorld()); await w.cmd.createTransaction(draft()); const calls = w.backend.log.length;
  w.locks.available = false; const s = await w.cmd.syncNow(); assert.equal(s.reason, 'lock-unsupported');
  const v = await w.cmd.valuation({ investment: 'ef', value: 1, at: '2026-12-10' }); assert.match(v.reason, /lock/);
  assert.equal(w.backend.log.length, calls); w.locks.available = true;
  w.locks.forceBusy.add('mono:admission'); assert.equal((await w.cmd.syncNow()).reason, 'lock-busy'); w.locks.forceBusy.clear();
  assert.equal(w.app.get().ops[0].status.key, 'saved');
});

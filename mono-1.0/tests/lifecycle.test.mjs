import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
import { Crash } from '../src/state/app.js';

const BAD = /server (is )?processing|syncing 0 changes/i;
const textOf = s => [s.summary.title, s.summary.detail, ...s.ops.flatMap(o => [o.status.label, o.status.sub])].join(' | ');

test('statuses move saved → preparing → sending → waiting → confirmed, never "server processing"', async () => {
  const w = await ready(makeWorld());
  const { id } = await w.cmd.createTransaction(draft());
  const seen = []; w.app.subscribe(() => { const o = w.app.get().ops.find(x => x.id === id); seen.push(o ? o.status.key : 'gone'); const t = textOf(w.app.get()); assert.doesNotMatch(t, BAD); });
  assert.equal(w.app.get().ops[0].status.key, 'saved');
  w.backend.addFault({ method: 'monoSyncRecovery086', point: 'after-commit', effect: 'delay', ms: 60000 });
  const p = w.cmd.syncNow(); await w.clock.advance(1000);
  assert.equal(w.app.get().ops[0].status.key, 'submitting');
  await w.clock.advance(46000); assert.equal(w.app.get().ops[0].status.key, 'awaiting');
  await w.clock.advance(20000); await p;
  const order = [...new Set(seen)].filter(x => x !== 'saved'); assert.deepEqual(order, ['pending', 'submitting', 'awaiting', 'gone']);
  assert.ok(seen.includes('pending') && seen.includes('submitting') && seen.includes('awaiting'));
  assert.equal(w.app.get().summary.title, 'All synced');
});

test('a dispatch marker alone is not server progress: after reload it is "uncertain", never "processing"', async () => {
  const w = await ready(makeWorld()); const { id } = await w.cmd.createTransaction(draft());
  w.records.writeMarker(id);
  const w2 = await ready(w.restart());
  const s = w2.app.get(); assert.equal(s.ops[0].status.key, 'uncertain'); assert.doesNotMatch(textOf(s), BAD);
  assert.equal(s.summary.level, 'warn');
});

test('A5: quota failure on a second marker → no RPC, first uncertain, second saved, nothing posted', async () => {
  const w = await ready(makeWorld());
  const a = await w.cmd.createTransaction(draft({ name: 'A' })); await w.clock.advance(5); const b = await w.cmd.createTransaction(draft({ name: 'B' }));
  w.storage.fail('write', s => s === `attempt085:${b.id}`, { kind: 'quota' });
  const before = w.backend.log.length;
  const r = await w.cmd.syncNow(); assert.equal(r.reason, 'storage-admission');
  assert.equal(w.backend.log.slice(before).filter(l => l.method.startsWith('monoSync')).length, 0, 'no sync RPC admitted');
  const ops = w.app.get().ops; assert.equal(ops.find(o => o.id === a.id).status.key, 'uncertain'); assert.equal(ops.find(o => o.id === b.id).status.key, 'saved');
  assert.equal(w.backend.countRows(a.id) + w.backend.countRows(b.id), 0);
});

test('Codex finding 1: committed valuation + lost response does not lock the app; conflicts are scoped and reconcilable', async () => {
  const w = await ready(makeWorld());
  w.backend.addFault({ method: 'monoValuationLive', point: 'after-commit', effect: 'lose' });
  const p = w.cmd.valuation({ investment: 'ef', value: 19000000, at: '2026-12-10' });
  await w.clock.advance(9000); assert.equal(w.app.get().ops.find(o => o.direct).status.key, 'awaiting', 'editor can be released at the soft deadline');
  await w.clock.advance(40000); const r = await p;
  assert.equal(r.reason, 'uncertain');
  assert.ok(w.backend.db.investments[0].valuations.some(v => v.at === '2026-12-10'), 'it committed');
  // not locked: a queued transaction still syncs
  const t = await w.cmd.createTransaction(draft()); const s = await w.cmd.syncNow(); assert.ok(s.ok && w.backend.countRows(t.id) === 1);
  // the conflicting family is gated until reconciled
  const again = await w.cmd.valuation({ investment: 'ef', value: 19500000, at: '2026-12-11' }); assert.equal(again.reason, 'conflict');
  const other = await w.cmd.startingPoint({ account: 'jago', newBalance: 9000000 + 1 });
  assert.notEqual(other.reason, 'conflict', 'unrelated direct operations are not gated');
  const rec = await w.cmd.reconcileDirect(w.app.get().ops.find(o => o.direct).id); assert.equal(rec.state, 'committed');
  const next = await w.cmd.valuation({ investment: 'ef', value: 19500000, at: '2026-12-11' }); assert.ok(next.ok);
});

test('direct retry with the same identity after a committed-but-lost valuation reconciles instead of duplicating', async () => {
  const w = await ready(makeWorld());
  w.backend.addFault({ method: 'monoValuationLive', point: 'after-commit', effect: 'transport-error' });
  const r = await w.cmd.valuation({ investment: 'ef', value: 19000000, at: '2026-12-10' }); assert.equal(r.reason, 'uncertain');
  const id = w.app.get().ops.find(o => o.direct).id;
  const rr = await w.cmd.retryDirectOp(id); assert.equal(rr.state, 'committed');
  assert.equal(w.backend.db.investments[0].valuations.filter(v => v.at === '2026-12-10').length, 1);
});

test('Codex finding 2: an empty refresh that never reached the server shows "Refreshing", not "Server still processing"', async () => {
  const A = await ready(makeWorld()); const B = await ready(A.restart());
  const c = await A.cmd.createTransaction(draft()); A.records.writeMarker(c.id);
  assert.equal((await A.cmd.cancelOp(c.id)).mode, 'fenced');          // a real server STOP, archived and displayed as cancelled
  A.backend.addFault({ method: 'monoBoot083', point: 'before', effect: 'lose' });
  const pr = A.cmd.refresh(); await A.clock.advance(1000);
  assert.equal(A.app.get().summary.title, 'Refreshing');
  assert.equal(A.app.S.active.opIds.length, 0, 'zero-work request');
  // tab B saves two independent pending operations in the same scope
  await B.cmd.createTransaction(draft({ name: 'X' })); await B.clock.advance(3); await B.cmd.createTransaction(draft({ name: 'Y' }));
  A.app.reload();
  const mid = A.app.get(); assert.equal(mid.summary.title, 'Refreshing'); assert.match(mid.summary.detail, /2 saved on this device/);
  assert.doesNotMatch(textOf(mid), BAD);
  await A.clock.advance(9000); assert.equal(A.app.get().summary.title, 'Refresh is taking longer than usual'); assert.doesNotMatch(textOf(A.app.get()), BAD);
  await A.clock.advance(70000); const res = await pr; assert.equal(res.ok, false);
  const fin = A.app.get(); assert.equal(fin.summary.level, 'pending'); assert.equal(fin.summary.title, '2 saved on this device'); assert.doesNotMatch(textOf(fin), BAD);
  assert.equal(A.backend.log.filter(l => l.method === 'monoBoot083' && l.outcome === 'lost-before').length, 1, 'the request never reached the server');
  assert.equal(fin.summary.counts.cancelled, 1); assert.equal(fin.summary.counts.attention, 0, 'the earlier cancellation does not contradict the pending count');
  assert.equal(fin.ops.filter(o => o.status.key === 'cancelled').length, 1, 'cancellation applies only to the cancelled request id');
});

test('aggregate: all-synced needs valid storage, verified checkpoint, zero unresolved; hidden tail stays visible', async () => {
  const w = await ready(makeWorld()); assert.equal(w.app.get().summary.title, 'All synced');
  const a = await w.cmd.createTransaction(draft({ name: 'A' })); await w.clock.advance(5); await w.cmd.createTransaction(draft({ name: 'B' }));
  w.records.writeMarker(a.id); w.app.reload();
  const s = w.app.get().summary; assert.notEqual(s.title, 'All synced'); assert.equal(s.counts.uncertain, 1); assert.equal(s.counts.saved, 1);
  const w2 = await ready(makeWorld()); w2.storage.fail('read', 'snapshot'); w2.app.reload();
  assert.equal(w2.app.get().summary.title, 'Storage unavailable'); assert.notEqual(w2.app.get().summary.level, 'ok');
});

test('unverified checkpoint is shown with provenance; queued work is kept', async () => {
  const w = await ready(makeWorld()); const { id } = await w.cmd.createTransaction(draft());
  w.storage.fail('write', 'snapshot', { times: 1 });
  const r = await w.cmd.syncNow(); assert.equal(r.persisted, false);
  assert.equal(w.app.S.checkpoint.provenance, 'unsaved');
  assert.equal(w.app.S.queue.length, 1, 'no cleanup before the checkpoint is durable');
  assert.notEqual(w.app.get().summary.title, 'All synced');
  const s = await w.cmd.syncNow(); assert.ok(s.ok); assert.equal(w.backend.countRows(id), 1); assert.equal(w.app.S.checkpoint.provenance, 'verified');
});

test('timeout then reload before dispatch / after dispatch: evidence decides, nothing is dropped', async () => {
  const w = await ready(makeWorld()); const { id } = await w.cmd.createTransaction(draft());
  w.app.hooks.crashAt = 'after-marker';
  await assert.rejects(w.cmd.syncNow(), Crash);
  const w2 = await ready(w.restart());
  assert.equal(w2.app.get().ops[0].status.key, 'uncertain', 'marker survived the crash; request may or may not have been sent');
  assert.equal(w2.backend.countRows(id), 0);
  const r = await w2.cmd.syncNow(); assert.ok(r.ok); assert.equal(w2.backend.countRows(id), 1);
});

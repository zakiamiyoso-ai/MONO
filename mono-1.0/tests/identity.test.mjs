import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
import { REQUEST_ID } from '../src/shared/util.js';

test('identity: qid === p.id, m_hex form, recordedAt stamped once and preserved across reload', async () => {
  const w = await ready(makeWorld());
  const r = await w.cmd.createTransaction(draft()); const e = w.app.S.queue[0];
  assert.equal(e.qid, r.id); assert.equal(e.entry.p.id, r.id); assert.match(r.id, REQUEST_ID);
  const stamped = e.entry.p.recordedAt;
  await w.clock.advance(60000);
  const w2 = await ready(w.restart());
  assert.equal(w2.app.S.queue[0].entry.p.recordedAt, stamped, 'immutable intent');
  assert.equal(w2.app.S.queue[0].raw, e.raw, 'raw record untouched by reload');
});
test('identity: identical details under distinct ids are distinct transactions', async () => {
  const w = await ready(makeWorld());
  const before = w.backend.db.transactions.length;
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await w.cmd.createTransaction(draft({ idr: 50000 }))).id);
  assert.equal(new Set(ids).size, 3);
  await w.cmd.syncNow();
  assert.equal(w.backend.db.transactions.length, before + 3);
  assert.equal(w.backend.db.transactions.filter(r => ids.includes(r.id)).length, 3);
});
test('identity: same id + same payload replays idempotently; changed payload is refused', async () => {
  const w = await ready(makeWorld());
  const r = await w.cmd.createTransaction(draft());
  const item = w.app.S.queue[0];
  const send = p => w.backend.transport('monoSyncRecovery086', { items: [{ qid: r.id, method: 'monoSaveLive', p, at: item.at }] });
  const a = await send(item.entry.p), b = await send(item.entry.p);
  assert.equal(a.acks.length, 1); assert.equal(b.acks.length, 1);
  assert.equal(w.backend.countRows(r.id), 1);
  const c = await send({ ...item.entry.p, idr: item.entry.p.idr + 1 });
  assert.equal(c.acks.length, 0); assert.equal(c.failed.code, 'IDENTITY'); assert.equal(c.failed.stop, false, 'identity conflict is not a safe cancellation');
  const d = await send({ ...item.entry.p, recordedAt: item.entry.p.recordedAt + 1 });
  assert.equal(d.failed.code, 'IDENTITY', 'recordedAt is part of the signature');
});
test('identity: Save & add another mints a fresh id only after the earlier draft is durable', async () => {
  const w = await ready(makeWorld());
  w.storage.fail('write', /^q:/, { times: 1, kind: 'quota' });
  const fail = await w.cmd.createTransaction(draft()); assert.equal(fail.ok, false); assert.equal(fail.reason, 'quota');
  assert.equal(w.app.S.queue.length, 0, 'nothing pretends to be saved');
  const ok = await w.cmd.createTransaction(draft()); assert.ok(ok.ok);
  const next = await w.cmd.createTransaction(draft()); assert.notEqual(next.id, ok.id);
});

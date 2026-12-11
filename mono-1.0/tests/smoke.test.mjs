import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
test('smoke: boot, create, sync, confirm', async () => {
  const w = await ready(makeWorld());
  assert.equal(w.app.S.boot.phase, 'ready');
  const r = await w.cmd.createTransaction(draft()); assert.ok(r.ok, JSON.stringify(r));
  assert.equal(w.app.get().summary.title, '1 saved on this device');
  const s = await w.cmd.syncNow(); assert.ok(s.ok, JSON.stringify(s));
  assert.deepEqual(w.app.S.queue, []);
  assert.equal(w.app.get().summary.title, 'All synced');
  assert.equal(w.backend.countRows(r.id), 1);
});

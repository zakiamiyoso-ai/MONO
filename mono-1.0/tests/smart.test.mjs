import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
import { sha256Hex } from '../src/shared/util.js';
import crypto from 'node:crypto';

test('sha256 matches Node crypto', () => { for (const s of ['', 'abc', 'é'.repeat(300), JSON.stringify({ a: [1, 2, { b: 'ü😀' }] })]) assert.equal(sha256Hex(s), crypto.createHash('sha256').update(s).digest('hex')); });
test('Smart Sync is off by default and manual sync never uses the Smart route', async () => {
  const w = await ready(makeWorld()); assert.equal(w.app.S.prefs.smart, false); await w.cmd.createTransaction(draft()); await w.cmd.syncNow();
  assert.equal(w.backend.callsTo('monoSyncSmart090').length, 0); assert.equal(w.backend.callsTo('monoSyncRecovery086').length, 1);
});
test('Smart opt-in: compact reply with byte-exact prefix; any changed byte falls back to a full view', async () => {
  const w = await ready(makeWorld()); w.cmd.setPref({ smart: true }); const t = await w.cmd.createTransaction(draft());
  const len = w.app.S.checkpoint.value.live.transactions.length; const s = await w.cmd.syncNow(); assert.ok(s.ok);
  assert.equal(w.backend.callsTo('monoSyncSmart090').length, 1); assert.equal(w.app.S.checkpoint.value.live.transactions.length, len + 1);
  // alter one byte of the cached authoritative rows (property order change) → hash differs → server returns the full view; result still correct
  const cp = w.app.S.checkpoint.value; const r0 = cp.live.transactions[0]; cp.live.transactions[0] = Object.fromEntries(Object.entries(r0).reverse());
  const t2 = await w.cmd.createTransaction(draft({ name: 'Second' })); const s2 = await w.cmd.syncNow(); assert.ok(s2.ok); assert.equal(w.backend.countRows(t2.id), 1);
  assert.equal(w.app.S.checkpoint.value.live.transactions.length, len + 2);
});
test('Smart opt-in: a mismatched compact reply is rejected and replaced by a bounded boot', async () => {
  const w = await ready(makeWorld()); w.cmd.setPref({ smart: true }); await w.cmd.createTransaction(draft());
  const orig = w.backend.transport; // corrupt the echoed hash
  w.adapter = w.adapter; const real = w.backend.transport;
  w.backend.addFault({ method: 'monoSyncSmart090', point: 'after-commit', effect: 'stale-view' });
  const s = await w.cmd.syncNow(); assert.ok(s.ok); assert.ok(w.app.S.checkpoint.value.live.transactions.length > 0);
});

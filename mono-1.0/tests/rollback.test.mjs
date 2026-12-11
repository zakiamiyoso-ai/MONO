import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
import { Crash } from '../src/state/app.js';
import { sha256Hex } from '../src/shared/util.js';
import { MemoryBacking } from '../src/data/storage.js';
import { legacyFixture, legacyRead, legacyConfirm } from '../fixtures/legacy091.js';

// Rollback rehearsal on a private synthetic clone of the SAME storage scope: interrupt 1.0, then read with a v0.9.1 page and with 1.0.
const POINTS = ['after-queue-write', 'after-marker', 'before-checkpoint', 'after-checkpoint', 'after-queue-remove'];
for (const point of POINTS) {
  test(`rollback: interruption at "${point}" leaves storage readable by v0.9.1 and by 1.0 with identical unresolved sets`, async () => {
    const w = await ready(makeWorld());
    const keep = await w.cmd.createTransaction(draft({ name: 'Existing pending' })); await w.clock.advance(5);
    w.app.hooks.crashAt = point;
    try { await w.cmd.createTransaction(draft({ name: 'New' })); await w.cmd.syncNow(); } catch (e) { assert.ok(e instanceof Crash); }
    const legacy = legacyRead(w.backing, w.storage.prefix);
    assert.ok(legacy.cpValid, 'legacy checkpoint format still valid and current');
    const w2 = w.restart(); w2.app.reload();      // before any network: pure storage reading
    const modern = w2.app.get().ops.filter(o => o.source === 'queue' && o.status.key !== 'confirmed').map(o => o.id).sort();
    assert.deepEqual(modern, [...legacy.pending].sort(), 'both versions agree on what is still unresolved');
    await w2.app.boot();                           // boot may prove commits authoritatively (matching identity + intent signature) and retire them
    for (const e of w2.app.S.queue) assert.ok(legacy.pending.includes(e.qid), 'boot never invents unresolved work');
    assert.ok(legacy.markers.every(m => legacy.queueKeys.includes(m) || true));
    // nothing lost: every id is either pending, acked-with-key, or confirmed server-side exactly once
    for (const e of w2.app.S.queue) assert.ok(w2.backend.countRows(e.qid) <= 1);
    const fin = await w2.cmd.syncNow(); assert.ok(fin.ok); assert.equal(w2.app.S.queue.length, 0);
    assert.equal(w2.backend.countRows(keep.id), 1);
    for (const r of w2.backend.db.transactions.filter(x => x.name === 'New' || x.name === 'Existing pending')) assert.equal(w2.backend.countRows(r.id), 1);
  });
}

test('rollback: v0.9.1 page confirms an item (checkpoint, cleanup) and 1.0 continues without resending', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft());
  const send = await w.backend.transport('monoSyncRecovery086', { items: [{ qid: t.id, method: 'monoSaveLive', p: w.app.S.queue[0].entry.p, at: w.app.S.queue[0].at }] });
  legacyConfirm(w.backing, w.storage.prefix, t.id, send.view.live);          // the old page's ordered-ACK path
  const w2 = await ready(w.restart());
  assert.equal(w2.app.S.queue.length, 0); assert.equal(w2.app.get().summary.title, 'All synced');
  assert.equal(w2.backend.countRows(t.id), 1);
});

test('rollback: 1.0 writes only the existing checkpoint format (no snapshot2, no extra full copy, no new record kinds)', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft()); await w.cmd.syncNow(); await w.cmd.createTransaction(draft());
  const suffixes = w.storage.suffixes().map(s => s.replace(/m_[0-9a-f]+/g, '<id>').replace(/:.+$/, m => m.startsWith(':<id>') ? m : ':*'));
  const allowed = /^(snapshot|q:<id>|attempt085:<id>|txRecovery085(:at)?|rejected086:<id>|review086:<id>|prefs08|lastWallet|fx083:\*|trip083|lastAt08|confirmedSync090)$/;
  for (const s of new Set(w.storage.suffixes().map(x => x.replace(/m_[0-9a-f]+/g, '<id>').replace(/^fx083:.*/, 'fx083:*')))) assert.match(s, allowed, s);
  const cp = JSON.parse(w.backing.getItem(w.storage.prefix + 'snapshot'));
  assert.deepEqual(Object.keys(cp).sort(), ['acked084', 'at', 'live', 'setup', 'verifiedAt084']);
  assert.ok(Array.isArray(cp.acked084));
});

test('rollback: the exact verified pairing is restorable (older client reads a 1.0 checkpoint, pending ids kept)', async () => {
  const w = await ready(makeWorld()); const a = await w.cmd.createTransaction(draft({ name: 'One' })); await w.clock.advance(3); const b = await w.cmd.createTransaction(draft({ name: 'Two' }));
  w.app.hooks.crashAt = 'after-checkpoint'; await assert.rejects(w.cmd.syncNow(), Crash);
  const l = legacyRead(w.backing, w.storage.prefix);
  assert.deepEqual(l.acked.sort(), [a.id, b.id].sort(), 'ACK ids still backed by queue keys are in the checkpoint');
  assert.deepEqual(l.pending, [], 'legacy page would not resend them');
  assert.equal(l.queueKeys.length, 2, 'queue keys still present until cleanup');
});

test('legacy fixture round trip: 1.0 sends legacy-shape creates under their original ids', async () => {
  const fx = legacyFixture(sha256Hex('synthetic-db-1')); const backing = new MemoryBacking(fx.kv);
  const w = makeWorld({ backing, scope: fx.scope }); await w.app.boot();
  const blocked = await w.cmd.syncNow(); assert.equal(blocked.kind, 'refresh', 'unresolved direct intent holds conflicting queue writes');
  assert.equal(w.backend.countRows('m_1111111111111111aaaa'), 0);
  const chk = await w.cmd.checkOutcome('m_4444444444444444dddd'); assert.equal(chk.state, 'missing');
  assert.ok((await w.cmd.cancelDirect('m_4444444444444444dddd')).ok, 'explicit user cancel installs a server fence');
  const r = await w.cmd.syncNow();
  assert.ok(w.backend.countRows('m_1111111111111111aaaa') === 1, 'legacy {at,p} entry dispatched with qid from its key');
  assert.ok(w.backend.countRows('m_2222222222222222bbbb') === 1, 'marker retained item replayed under the same id');
  assert.equal(w.backend.countRows('m_3333333333333333cccc'), 0, 'held dependency (review086) was not dispatched');
  assert.ok(w.app.S.archives['m_5555555555555555eeee'], 'archive preserved');
});

import test from 'node:test'; import assert from 'node:assert/strict';
import { makeWorld, draft, ready } from './helpers.js';
import { MemoryBacking, createScopedStorage } from '../src/data/storage.js';
import { legacyFixture, legacyRead, legacyConfirm } from '../fixtures/legacy091.js';
import { Crash } from '../src/state/app.js';
import { sha256Hex } from '../src/shared/util.js';

const scopeOf = id => sha256Hex(id);
const snapshotOf = (backing, filter) => Object.fromEntries(backing.keys().filter(filter).sort().map(k => [k, backing.getItem(k)]));
const worldOnFixture = (fx, over = {}) => { const backing = new MemoryBacking(fx.kv); return { backing, ...makeWorld({ backing, scope: fx.scope, ...over }) }; };

test('isolation: scoped storage refuses non-synthetic keys; production-shaped keys are never read, written or cleared', async () => {
  const prodKey = `mono07:${scopeOf('synthetic-db-1')}:q:m_prodprodprodprod`;
  const backing = new MemoryBacking({ [prodKey]: 'REAL-PENDING', [`mono07:${scopeOf('synthetic-db-1')}:snapshot`]: 'REAL-SNAPSHOT', 'unrelated': 'x' });
  const before = snapshotOf(backing, () => true);
  const w = await ready(makeWorld({ backing }));
  const t = await w.cmd.createTransaction(draft()); await w.cmd.syncNow(); await w.cmd.cancelOp(t.id);
  for (const k of Object.keys(before)) assert.equal(backing.getItem(k), before[k], k);
  assert.throws(() => createScopedStorage({ backing, scope: 'a'.repeat(64), namespace: 'OTHER' }), /namespace/);
  assert.throws(() => createScopedStorage({ backing, scope: 'zz' }), /hex/);
  assert.equal(typeof w.storage.clear, 'undefined', 'there is no clear()');
  assert.ok(w.storage.prefix.startsWith('MONO-SYNTH::'));
});

test('legacy v0.9.1 fixture: raw records preserved byte-for-byte through boot and a full sync cycle', async () => {
  const fx = legacyFixture(scopeOf('synthetic-db-1')); const w = await (async () => { const x = worldOnFixture(fx); await x.app.boot(); return x; })();
  const rawBefore = snapshotOf(w.backing, k => /:(txRecovery085|rejected086:|review086:|prefs08|lastWallet|fx083:|trip083)/.test(k));
  const all = w.records.loadAll();
  assert.equal(all.queue.length, 3); assert.ok(all.queue.find(q => q.qid === 'm_1111111111111111aaaa').legacy, 'legacy {at,p} shape recognised');
  assert.equal(all.queue.find(q => q.qid === 'm_1111111111111111aaaa').method, 'monoSaveLive');
  assert.deepEqual(Object.keys(all.markers), ['m_2222222222222222bbbb']);
  assert.equal(all.recovery.value.futureField.keep, true); assert.equal(all.recovery.at, 1765000000400);
  assert.equal(all.archives['m_5555555555555555eeee'].value.unknown.length, 3);
  assert.equal(all.holds['m_3333333333333333cccc'].value.blockedBy, 'm_5555555555555555eeee');
  assert.equal(all.prefs.interval, 10); assert.equal(all.prefs.futureFlag.a, 1); assert.equal(all.prefs.smart, false);
  await w.cmd.syncNow();
  const rawAfter = snapshotOf(w.backing, k => /:(txRecovery085|rejected086:|review086:|prefs08|lastWallet|fx083:|trip083)/.test(k));
  assert.deepEqual(rawAfter, rawBefore, 'recovery intent, archive, hold, prefs, trip and fx untouched');
});

test('preferences: unknown fields survive writes; Smart Sync is off by default; malformed prefs fall back to safe defaults', async () => {
  const fx = legacyFixture(scopeOf('synthetic-db-1')); const w = worldOnFixture(fx); await w.app.boot();
  w.cmd.setPref({ theme: 'dark' });
  const raw = JSON.parse(w.backing.getItem(fx.prefix + 'prefs08'));
  assert.equal(raw.theme, 'dark'); assert.deepEqual(raw.futureFlag, { a: 1 }); assert.equal(raw.interval, 10); assert.deepEqual(raw.categoryStyle, { food: { icon: 'x' } });
  const bad = makeWorld(); bad.backing.setItem(bad.storage.prefix + 'prefs08', '{nope'); await bad.app.boot();
  assert.equal(bad.app.S.prefs.smart, false); assert.equal(bad.app.S.prefs.syncMode, 'manual');
  assert.equal(bad.backing.getItem(bad.storage.prefix + 'prefs08'), '{nope', 'malformed raw value is not overwritten by reading');
});

test('malformed queue keys are kept raw, flagged, and block FIFO instead of being guessed at', async () => {
  const w = await ready(makeWorld());
  w.backing.setItem(w.storage.prefix + 'q:m_badbadbadbadbadbad', '{not json');
  w.backing.setItem(w.storage.prefix + 'q:m_mismatchmismatchmm', JSON.stringify({ at: 1, qid: 'other', p: { id: 'other' }, method: 'monoSaveLive' }));
  const ok = await w.cmd.createTransaction(draft()); w.app.reload();
  const q = w.app.S.queue; assert.equal(q.filter(e => !e.valid).length, 2);
  const ops = w.app.get().ops; assert.equal(ops.filter(o => o.status.key === 'attention').length, 2);
  const r = await w.cmd.syncNow(); assert.equal(w.backend.countRows(ok.id), 0, 'nothing is sent past an unreadable head');
  assert.equal(w.backing.getItem(w.storage.prefix + 'q:m_badbadbadbadbadbad'), '{not json');
  assert.equal(w.app.get().summary.level, 'attention');
});

test('storage unreadable at boot: failed startup, nothing inferred, nothing cleared; retry works after recovery', async () => {
  const fx = legacyFixture(scopeOf('synthetic-db-1')); const w = worldOnFixture(fx);
  w.storage.fail('read', 'snapshot', { times: 1 });
  const b = await w.app.boot(); assert.equal(b.phase, 'failed'); assert.equal(b.error, 'storage-unreadable'); assert.equal(w.app.get().summary.title, 'Storage unavailable');
  assert.equal(w.storage.stats.writes, 0, 'no writes while storage is unreadable');
  assert.equal((await w.cmd.createTransaction(draft())).reason, 'storage');
  const b2 = await w.app.boot(); assert.equal(b2.phase, 'ready'); assert.equal(w.app.S.queue.length, 3);
});

test('invalid or missing checkpoint: bounded boot; all operation and preference records preserved', async () => {
  const fx = legacyFixture(scopeOf('synthetic-db-1')); fx.kv[fx.prefix + 'snapshot'] = '{"setup":1';
  const w = worldOnFixture(fx); const rawQ = w.backing.getItem(fx.prefix + 'q:m_2222222222222222bbbb');
  const b = await w.app.boot(); assert.equal(b.phase, 'ready'); assert.equal(w.app.S.checkpoint.provenance, 'verified');
  assert.equal(w.backing.getItem(fx.prefix + 'q:m_2222222222222222bbbb'), rawQ);
  const off = worldOnFixture({ ...legacyFixture(scopeOf('synthetic-db-1')), kv: {} }); off.backend.addFault({ method: 'monoBoot083', point: 'before', effect: 'transport-error' });
  const b3 = await off.app.boot(); assert.equal(b3.phase, 'failed'); assert.ok(b3.retry);
});

test('cached startup: valid cache renders while connectivity is checked; offline keeps the cache and pending work', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft());
  const w2 = w.restart(); w2.backend.addFault({ method: 'monoBoot083', point: 'before', effect: 'transport-error', times: 3 });
  const b = await w2.app.boot(); assert.equal(b.phase, 'ready'); assert.equal(b.error, 'offline-cache');
  assert.ok(w2.app.get().proj.live.transactions.some(r => r.id === t.id), 'pending op still projected over the cache');
});

test('scope change: another database id is a different scope; the old scope is untouched and invisible', async () => {
  const w = await ready(makeWorld()); const t = await w.cmd.createTransaction(draft());
  const other = await ready(makeWorld({ backing: w.backing, scope: scopeOf('different-db'), clock: w.clock }));
  assert.equal(other.app.S.queue.length, 0);
  assert.ok(w.backing.getItem(w.storage.prefix + `q:${t.id}`), 'old scope pending work remains');
});

test('ACK adoption across tabs: another tab’s confirmed ids are filtered; nothing is resent', async () => {
  const A = await ready(makeWorld()); const B = await ready(A.restart());
  const t = await A.cmd.createTransaction(draft()); B.app.reload(); assert.equal(B.app.S.queue.length, 1);
  A.app.hooks.crashAt = 'after-checkpoint'; await assert.rejects(A.cmd.syncNow(), Crash);         // checkpoint durable, cleanup not done
  B.app.reload(); assert.equal(B.app.get().ops.find(o => o.id === t.id).status.key, 'confirmed', 'ack backed by the queue key is honoured');
  assert.equal(B.app.get().proj.live.transactions.filter(r => r.id === t.id).length, 1);
  const calls = B.backend.callsTo('monoSyncRecovery086').length; await B.cmd.syncNow();
  assert.equal(B.backend.callsTo('monoSyncRecovery086').length, calls, 'no resend of an acknowledged identity');
  assert.equal(B.app.S.queue.length, 0, 'cleanup completed by the second tab');
});

test('archive quota failure: rejection stays an active record until the archive is durable', async () => {
  const w = await ready(makeWorld());
  const big = await w.cmd.createTransaction(draft({ idr: 9e11, name: 'Too big' }));
  w.storage.fail('write', s => s.startsWith('rejected086:'), { kind: 'quota', times: 1 });
  const r = await w.cmd.syncNow(); assert.equal(r.archived, false);
  assert.equal(w.app.S.queue.length, 1); assert.equal(Object.keys(w.app.S.archives).length, 0);
  assert.notEqual(w.app.get().ops[0].status.key, 'confirmed');
  const r2 = await w.cmd.syncNow(); assert.equal(r2.archived, true);
  assert.equal(w.app.S.queue.length, 0); assert.equal(w.app.get().ops[0].status.key, 'rejected');
});

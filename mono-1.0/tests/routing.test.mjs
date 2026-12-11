import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path';
import { ROUTES, FORBIDDEN, validateRequest, validateResponse, ContractViolation } from '../src/data/rpcAdapter.js';
import { makeWorld, draft, ready } from './helpers.js';
const ID = 'm_0123456789abcdef0123';
const create = (o = {}) => ({ qid: ID, method: 'monoSaveLive', at: 1, p: { id: ID, type: 'EXPENSE', idr: 1, recordedAt: 5, ...o } });

test('routes: restricted table; legacy monoSync08/monoBatch07 and setup/reset routes are not callable', () => {
  for (const m of ['monoSync08', 'monoBatch07', 'initializeDatabase', 'monoResetOpening', 'monoSaveSetup', 'monoFinishSetup', 'monoSaveLive'])
    assert.throws(() => validateRequest(m, {}), ContractViolation, m);
  assert.throws(() => validateRequest('monoNotARoute', {}), ContractViolation);
  for (const m of Object.keys(ROUTES)) assert.ok(!FORBIDDEN.has(m), m);
});
test('routes: only Data modules name google.script.run (View/State never call transport)', () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const offenders = walk('src').filter(f => /\.js$/.test(f) && /google\.script|\.transport\(/.test(fs.readFileSync(f, 'utf8')) && !/data\/(rpcAdapter|gasTransport|syntheticBackend)\.js$/.test(f));
  assert.deepEqual(offenders, []);
});
test('payload validators: create identity, recordedAt, batch cap, duplicates, non-queued methods, smart descriptor', () => {
  assert.ok(validateRequest('monoSyncRecovery086', { items: [create()] }));
  assert.throws(() => validateRequest('monoSyncRecovery086', { items: [{ ...create(), qid: 'm_aaaaaaaaaaaaaaaaaaaa' }] }), /qid === p.id/);
  assert.throws(() => validateRequest('monoSyncRecovery086', { items: [create({ recordedAt: undefined })] }), /recordedAt/);
  assert.throws(() => validateRequest('monoSyncRecovery086', { items: Array.from({ length: 7 }, (_, i) => ({ ...create(), qid: `m_${String(i).padStart(20, '0')}`, p: { id: `m_${String(i).padStart(20, '0')}`, recordedAt: 1 } })) }), /capped at 6/);
  assert.throws(() => validateRequest('monoSyncRecovery086', { items: [create(), create()] }), /Duplicate/);
  assert.throws(() => validateRequest('monoSyncRecovery086', { items: [{ qid: 'x', method: 'monoValuationLive', p: {} }] }), /not a queued method/);
  assert.throws(() => validateRequest('monoSyncSmart090', { items: [create()] }), /prefix/);
  assert.throws(() => validateRequest('monoValuationLive', { investment: 'ef' }), /identity/);
});
test('response validators: ack prefix, order, duplicates, unknown ids, failure bound to next item', () => {
  const sent = { items: [create(), { ...create(), qid: 'm_bbbbbbbbbbbbbbbbbbbb', p: { id: 'm_bbbbbbbbbbbbbbbbbbbb', recordedAt: 1 } }] };
  const ack = (qid) => ({ qid, method: 'monoSaveLive', status: 'OK' });
  const ok = acks => ({ ok: true, busy: false, acks, failed: null, view: {} });
  assert.ok(validateResponse('monoSyncRecovery086', ok([ack(ID)]), sent).ok);
  assert.equal(validateResponse('monoSyncRecovery086', ok([ack('m_bbbbbbbbbbbbbbbbbbbb')]), sent).reason, 'ack-not-in-order-prefix');
  assert.equal(validateResponse('monoSyncRecovery086', ok([ack(ID), ack(ID)]), sent).reason, 'duplicate-ack');
  assert.equal(validateResponse('monoSyncRecovery086', ok([ack('m_ffffffffffffffffffff')]), sent).reason, 'unknown-ack-id');
  assert.equal(validateResponse('monoSyncRecovery086', { ok: true }, sent).reason, 'missing-acks');
  assert.equal(validateResponse('monoSyncRecovery086', { ...ok([ack(ID)]), failed: { qid: ID } }, sent).reason, 'failure-not-bound-to-next-item');
  assert.ok(validateResponse('monoSyncRecovery086', { ...ok([ack(ID)]), failed: { qid: 'm_bbbbbbbbbbbbbbbbbbbb' } }, sent).ok);
});
test('capability 86 gate: protected corrections never go to the legacy writer', async () => {
  const w = await ready(makeWorld());
  const tx = w.app.S.checkpoint.value.live.transactions.find(r => r.type === 'EXPENSE' && !r.project && r.date >= '2026-11-25');
  const r = await w.cmd.editTransaction(tx.id, { idr: tx.idr + 1000 }); assert.ok(r.ok);
  w.app.S.caps = { recovery: 0 };
  const s = await w.cmd.syncNow(); assert.equal(s.reason, 'needs-recovery-86');
  assert.equal(w.backend.callsTo('monoSync082').length + w.backend.callsTo('monoSyncRecovery086').length, 0);
  assert.equal(Object.keys(w.app.S.markers).length, 0, 'no dispatch evidence written when nothing could be sent');
});

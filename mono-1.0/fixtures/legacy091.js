// Synthetic v0.9.1-format storage fixtures and a minimal "legacy page" reader/confirmer used to rehearse rollback.
// Legacy rules reproduced (from MONO_VALIDATED_CONTRACT.md): FIFO by `at` then id; acked084 filters queue keys; any
// attempt085 marker is "possibly dispatched"; legacy entries are {at,p} (qid = key); checkpoint = {setup,live,at,verifiedAt084,acked084}.
export const NS = 'MONO-SYNTH::';
export function legacyFixture(scopeHex = 'a'.repeat(64)) {
  const prefix = `${NS}mono07:${scopeHex}:`;
  const p = id => ({ id, type: 'EXPENSE', date: '2026-12-09', name: 'Legacy coffee', account: 'bca', category: 'coffee', contexts: [], idr: 45000, recordedAt: 1765000000000 });
  const kv = {
    [`${prefix}q:m_1111111111111111aaaa`]: JSON.stringify({ at: 1765000000100, p: p('m_1111111111111111aaaa') }),                                  // legacy {at,p}
    [`${prefix}q:m_2222222222222222bbbb`]: JSON.stringify({ at: 1765000000200, p: p('m_2222222222222222bbbb'), qid: 'm_2222222222222222bbbb', method: 'monoSaveLive' }),
    [`${prefix}q:m_3333333333333333cccc`]: JSON.stringify({ at: 1765000000300, p: { id: 'm_3333333333333333cccc', expected: 'x', desired: { void: true }, recordedAt: 1765000000300, recovery086: true }, qid: 'm_3333333333333333cccc', method: 'monoEditOrdinary083' }),
    [`${prefix}attempt085:m_2222222222222222bbbb`]: '1',
    [`${prefix}txRecovery085`]: JSON.stringify({ id: 'm_4444444444444444dddd', kind: 'create', label: 'Legacy direct', tx: { ...p('m_4444444444444444dddd'), type: 'CARD_PAYMENT', to: 'card' }, futureField: { keep: true } }),
    [`${prefix}txRecovery085:at`]: '1765000000400',
    [`${prefix}rejected086:m_5555555555555555eeee`]: JSON.stringify({ kind: 'queued', method: 'monoSaveLive', p: p('m_5555555555555555eeee'), receipt: { state: 'STOP', error: 'Legacy rejection' }, at: 1765000000500, unknown: [1, 2, 3] }),
    [`${prefix}review086:m_3333333333333333cccc`]: JSON.stringify({ blockedBy: 'm_5555555555555555eeee', cause: 'rejected-dependency' }),
    [`${prefix}prefs08`]: JSON.stringify({ lang: 'en', syncMode: 'manual', interval: 10, futureFlag: { a: 1 }, categoryStyle: { food: { icon: 'x' } } }),
    [`${prefix}lastWallet`]: 'bca', [`${prefix}fx083:trip-tokyo:JPY`]: JSON.stringify({ rate: 108 }), [`${prefix}trip083`]: JSON.stringify({ active: 'trip-tokyo' }),
    [`${prefix}lastAt08`]: '1765000000000', [`${prefix}confirmedSync090`]: '1764999000000',
  };
  return { prefix, kv, scope: scopeHex };
}
// What a v0.9.1 page derives from the same keys.
export function legacyRead(backing, prefix) {
  const get = s => backing.getItem(prefix + s);
  const keys = backing.keys().filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
  let cp = null; try { cp = JSON.parse(get('snapshot')); } catch { cp = null; }
  const cpValid = !!(cp && cp.setup && cp.live && Array.isArray(cp.live.transactions));
  const acked = new Set(cpValid ? cp.acked084 || [] : []);
  const queue = keys.filter(k => k.startsWith('q:')).map(k => { try { const v = JSON.parse(get(k)); return { qid: k.slice(2), at: Number(v.at) || 0, p: v.p, method: v.method || 'monoSaveLive' }; } catch { return { qid: k.slice(2), at: 0, malformed: true }; } })
    .sort((a, b) => (a.at - b.at) || (a.qid < b.qid ? -1 : 1));
  const markers = keys.filter(k => k.startsWith('attempt085:')).map(k => k.slice(11));
  return { cpValid, acked: [...acked], pending: queue.filter(q => !acked.has(q.qid)).map(q => q.qid), queueKeys: queue.map(q => q.qid), markers, recovery: get('txRecovery085') != null, archives: keys.filter(k => k.startsWith('rejected086:')).map(k => k.slice(12)), holds: keys.filter(k => k.startsWith('review086:')).map(k => k.slice(10)), prefs: JSON.parse(get('prefs08') || '{}') };
}
// What a v0.9.1 page does after an ordered ACK: persist checkpoint (acked kept while the key remains), then clean up.
export function legacyConfirm(backing, prefix, qid, live) {
  const cp = JSON.parse(backing.getItem(prefix + 'snapshot') || '{"setup":{"completed":true},"acked084":[]}');
  const next = { setup: cp.setup, live, at: Date.now(), verifiedAt084: Date.now(), acked084: [...new Set([...(cp.acked084 || []), qid])] };
  backing.setItem(prefix + 'snapshot', JSON.stringify(next));
  backing.removeItem(prefix + 'q:' + qid); backing.removeItem(prefix + 'attempt085:' + qid);
  next.acked084 = next.acked084.filter(id => id !== qid); backing.setItem(prefix + 'snapshot', JSON.stringify(next));
  return next;
}

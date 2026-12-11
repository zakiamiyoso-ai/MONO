// One unresolved valuation per browser scope. A stored intent remains immutable
// until a matching server receipt and its durable checkpoint or rejection archive.
import { LOCK_ADMISSION } from '../data/locks.js';
import { REQUEST_ID } from '../shared/util.js';

export function decodeValuation(stored) {
  const record = stored?.value;
  return stored?.ok && record && Number.isFinite(record.at) && valid(record.p) ? record : null;
}
const valid = p => p && REQUEST_ID.test(p.id) && typeof p.goal === 'string' && p.goal &&
  /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isSafeInteger(p.value) && p.value >= 0 && p.value <= 1e14 &&
  (p.capital === '' || (Number.isSafeInteger(p.capital) && p.capital >= 0 && p.capital <= 1e14));
const result = (reason, message) => ({ ok: false, reason, message });

export function createGasValuation({ S, records, locks, adapter, clock, newId, reload, emit, commit, currentLive }) {
  async function locked(action) {
    let lock;
    try { lock = await locks.run(LOCK_ADMISSION, action); }
    catch (_) { reload(); return result('uncertain', 'Could not complete reconciliation. The valuation intent was retained.'); }
    return lock.acquired ? lock.value : result('lock', 'Safe browser coordination is unavailable or another tab is busy.');
  }

  async function valuation({ investment, at, value, capital }) {
    return locked(async () => {
      const all = reload();
      if (S.health !== 'ok' || !S.checkpoint.verified) return result('checkpoint', 'A verified checkpoint and writable storage are required.');
      if (S.active || all.valuation || S.queue.length || S.recovery) return result('pending', 'Check unresolved changes before starting another valuation.');
      if (!currentLive().investments.some(i => i.id === investment)) return result('validation', 'Choose a valid investment.');
      const p = { id: newId(), goal: investment, date: at, value, capital: capital ?? '' };
      if (!valid(p)) return result('validation', 'Enter a valid date and whole IDR values.');
      const intent = { p, at: clock.now() };
      const stored = records.writeValuation(intent);
      if (!stored.ok || !stored.verified) {
        reload();
        return result('storage', 'Could not verify local persistence. Nothing was sent.');
      }
      reload();
      return run(intent, 'monoSaveValuation100');
    });
  }

  async function run(intent, method) {
    const { p } = intent;
    const raw = records.loadAll().valuation?.raw;
    if (raw !== JSON.stringify(intent)) return result('storage', 'The stored valuation could not be verified.');
    const token = `valuation:${p.id}`;
    const d = S.directs[p.id];
    d.phase = 'awaiting'; d.token = token;
    emit();
    const response = await adapter.call(method, method === 'monoCheckValuation100' ? { p } : p, { owner: token, opIds: [p.id] });
    d.phase = 'uncertain'; d.soft = false;
    const r = response.kind === 'response' && response.value;
    if (!r || r.id !== p.id) { reload(); return result('uncertain', 'No matching confirmation. Your original valuation was retained.'); }
    if (r.state === 'confirmed' && ['goal', 'date', 'value', 'capital'].every(k => r.valuation?.[k] === p[k])) {
      const c = commit('direct', { live: r.live });
      if (c.persisted && records.removeValuation(raw).ok) { reload(); return { ok: true, state: 'committed' }; }
      reload(); return result('checkpoint', 'Sheets confirmed the valuation. Keep the intent until this device can checkpoint it.');
    }
    if (r.state === 'rejected' && typeof r.message === 'string') {
      const a = records.writeArchive(p.id, { kind: 'valuation', p, label: 'Investment valuation', at: intent.at,
        method: 'monoSaveValuation100', receipt: { id: p.id, state: 'rejected', message: r.message, error: r.message } });
      if (a.ok && a.verified && records.removeValuation(raw).ok) {
        reload(); return { ok: method === 'monoCheckValuation100', state: 'rejected', reason: 'rejected', message: r.message };
      }
      reload(); return result('storage', 'The rejection receipt could not be saved. The valuation intent was retained.');
    }
    reload();
    if (r.state === 'missing' && method === 'monoCheckValuation100') {
      return { ok: true, state: 'missing', message: 'No valuation row observed. An earlier request could still arrive.' };
    }
    return result('uncertain', 'Sheets could not verify the original valuation. The intent was retained.');
  }

  function reconcile(id, retry = false) {
    return locked(async () => {
      const all = reload();
      if (S.health !== 'ok' || S.active) return result('busy', 'Wait for the current operation and check storage.');
      const intent = decodeValuation(all.valuation);
      if (!intent || intent.p.id !== id) return result('not-found', 'The original valuation is unavailable.');
      const check = await run(intent, 'monoCheckValuation100');
      return retry && check.state === 'missing' ? run(intent, 'monoSaveValuation100') : check;
    });
  }

  return { valuation, reconcileDirect: id => reconcile(id), retryDirectOp: id => reconcile(id, true) };
}

// Protected linked corrections retain the exact v0.9.1 txRecovery085 payload.
import { LOCK_ADMISSION } from '../data/locks.js';
import { gasCreate, isGasLive } from '../data/gasWire.js';
import { REQUEST_ID } from '../shared/util.js';

const error = (reason, message) => ({ ok: false, reason, message });
const bare = p => !!p && REQUEST_ID.test(p.id) && typeof p.date === 'string' && typeof p.amount === 'number' && typeof p.type === 'string';
export function createGasProtected({ S, records, locks, adapter, clock, newId, reload, emit, commit, currentLive }) {
  async function locked(action) {
    const lock = await locks.run(LOCK_ADMISSION, action);
    return lock.acquired ? lock.value : error('lock', 'Safe browser coordination is unavailable or another tab is busy.');
  }
  async function send(id, draft, remove) {
    return locked(async () => {
      reload();
      if (S.active || S.health !== 'ok' || !S.checkpoint.verified || S.recovery || S.valuation || S.queue.length) {
        return error('pending', 'Finish pending work and verify storage before a linked correction.');
      }
      if ((await adapter.capabilities()).recovery < 86) return error('protocol', 'The versioned recovery backend is required.');
      const base = S.checkpoint.value.live.transactions.find(t => t.id === id);
      if (!base) return error('not-found', 'The original transaction was not found in the verified checkpoint.');
      const at = clock.now();
      const request = newId();
      const p = remove ? { ...base, id: request, replaces: id, void: true } :
        { ...gasCreate(draft, currentLive(), request, at), replaces: id };
      if (!bare(p)) return error('validation', 'Check the date, amount and transaction linkage.');
      const saved = records.writeRecovery(p, at, { legacy: true });
      reload();
      if (!saved.ok || !saved.verified) return error('storage', 'The original correction could not be verified locally. Nothing was sent.');
      return invoke(p, 'write');
    });
  }

  async function invoke(p, type) {
    const raw = S.recovery?.raw;
    if (!raw || records.storage.get('txRecovery085') !== raw) return error('storage', 'Stored correction changed. Nothing was sent.');
    const token = `direct:${p.id}`;
    S.active = { kind: 'direct', phase: 'awaiting', opIds: [p.id], token, startedAt: clock.now() };
    emit();
    const method = type === 'write' ? 'monoSaveRecovery086' : 'monoCheckTxRecovery085';
    let reply;
    try {
      const r = await adapter.call(method, type === 'write' ? p : { p }, { owner: token, opIds: [p.id] });
      reply = r.kind === 'response' && r.value;
    } catch { reply = null; } finally { S.active = null; emit(); }
    if (!reply || reply.id !== p.id) { reload(); return error('uncertain', 'The original request was retained. Check its outcome before making another change.'); }
    if (reply.state === 'confirmed' || reply.state === 'superseded') {
      if (!isGasLive(reply.live) || (reply.state === 'confirmed' &&
        (p.void ? reply.live.transactions.some(t => t.id === p.replaces) :
          !reply.live.transactions.some(t => t.id === p.id && t.replaces === p.replaces && t.date === p.date && t.type === p.type && t.amount === p.amount && t.account === p.account)))) {
        return error('uncertain', 'The effective transaction could not be verified.');
      }
      const c = commit('direct', { live: reply.live });
      if (!c.persisted || !records.removeRecovery(raw).ok) { reload(); return error('checkpoint', 'The original request was retained until the checkpoint can be saved.'); }
      reload(); return { ok: true, route: 'direct', state: 'committed', superseded: reply.state === 'superseded',
        message: reply.state === 'superseded' ? 'The request posted earlier. Review the latest transaction in Activity.' : 'Confirmed in DEV Sheets.' };
    }
    if (reply.state === 'rejected' && typeof reply.message === 'string') {
      const a = records.writeArchive(p.id, { kind: 'linked', p, method: 'monoSaveRecovery086',
        at: S.recovery.at || clock.now(), label: p.name, receipt: { id: p.id, state: 'rejected', message: reply.message } });
      if (a.ok && a.verified && records.removeRecovery(raw).ok) {
        reload(); return { ok: type === 'check', reason: 'rejected', state: 'rejected', message: reply.message };
      }
      reload(); return error('storage', 'The rejection evidence could not be saved. The original correction was retained.');
    }
    reload();
    if (type === 'check' && reply.state === 'missing') return { ok: true, state: 'missing', message: 'Request was not observed. An earlier call may still arrive.' };
    return error('uncertain', 'Could not verify the original operation. Its intent remains on this device.');
  }

  function reconcile(id, retry = false) {
    return locked(async () => {
      reload();
      const p = S.recovery?.value;
      if (S.health !== 'ok' || S.active || !bare(p) || p.id !== id) return error('pending', 'The original protected payload is unavailable.');
      const checked = await invoke(p, 'check');
      return retry && checked.state === 'missing' ? invoke(p, 'write') : checked;
    });
  }
  return { send, check: id => reconcile(id), retry: id => reconcile(id, true) };
}

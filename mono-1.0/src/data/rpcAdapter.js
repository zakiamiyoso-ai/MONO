// Data layer · restricted RPC adapter. The ONLY module that talks to a transport (google.script.run in production,
// the synthetic backend here). Routes outside the table are refused; monoSync08 and monoBatch07 are never callable.
import { REQUEST_ID } from '../shared/util.js';
import { QUEUED_METHODS } from './syntheticBackend.js';

export class ContractViolation extends Error { constructor(m) { super(m); this.name = 'ContractViolation'; } }

// cls decides deadlines and which gates apply. mutates=true means possible server mutation (even for "check" routes).
export const ROUTES = {
  monoBoot083: { cls: 'read', mutates: false },
  monoReadLive: { cls: 'read', mutates: false, blockedByQueue: true },
  monoReadProject: { cls: 'read', mutates: false },
  monoRecoveryCapabilities086: { cls: 'read', mutates: false },
  monoSync082: { cls: 'queue', mutates: true, max: 6 },
  monoSyncRecovery086: { cls: 'queue', mutates: true, max: 6, needsRecovery86: true },
  monoSyncSmart090: { cls: 'queue', mutates: true, max: 6, smartOnly: true, needsRecovery86: true },
  monoSaveRecovery086: { cls: 'direct-recovery', mutates: true, needsRecovery86: true },
  monoCheckTxRecovery085: { cls: 'check', mutates: false, cancelMutates: true },
  monoCheckQueueRecovery086: { cls: 'check', mutates: true, needsRecovery86: true }, // “check” may write a STOP fence
  monoValuationLive: { cls: 'direct', mutates: true },
  monoSaveValuation100: { cls: 'direct', mutates: true },
  monoCheckValuation100: { cls: 'check', mutates: false },
  monoCoverLive: { cls: 'direct', mutates: true },
  monoStarting07: { cls: 'direct', mutates: true },
  monoSaveProject: { cls: 'direct', mutates: true },
};
export const FORBIDDEN = new Set(['monoSync08', 'monoBatch07', 'monoSaveLive', 'monoEditOrdinary083', 'monoEditTxMeta081', 'initializeDatabase', 'monoResetOpening', 'monoSaveSetup', 'monoFinishSetup']);

export const DEADLINES = { // virtual ms: [progress, hard]
  read: [8000, 60000], check: [8000, 45000], direct: [8000, 45000], 'direct-recovery': [8000, 45000], queue: [45000, 390000],
};

// ---- table-driven request validators (no transport involved) ----
export function validateRequest(method, payload) {
  const r = ROUTES[method];
  if (!r) throw new ContractViolation(FORBIDDEN.has(method) ? `Route ${method} is not callable from the rewrite` : `Unknown route ${method}`);
  if (r.cls === 'queue') {
    const items = payload?.items;
    if (!Array.isArray(items) || !items.length) throw new ContractViolation('Queue request needs items');
    if (items.length > r.max) throw new ContractViolation(`Guarded sync is capped at ${r.max}`);
    const seen = new Set();
    for (const it of items) {
      if (!it || !QUEUED_METHODS.includes(it.method)) throw new ContractViolation(`Method ${it && it.method} is not a queued method`);
      if (!it.p || typeof it.p !== 'object') throw new ContractViolation('Queue item needs a payload');
      if (seen.has(it.qid)) throw new ContractViolation('Duplicate queue id');
      seen.add(it.qid);
      if (it.method === 'monoSaveLive' && (it.qid !== it.p.id || !REQUEST_ID.test(it.qid))) throw new ContractViolation('Create must satisfy qid === p.id and m_<hex> identity');
      if (it.method === 'monoSaveLive' && !Number.isFinite(Number(it.p.recordedAt)) && !(typeof it.p.recordedAt === 'string' && Number.isFinite(Date.parse(it.p.recordedAt)))) throw new ContractViolation('Create must carry its stamped recordedAt');
    }
  }
  if (r.smartOnly && !payload?.smart) throw new ContractViolation('Smart route requires prefix descriptor');
  if (method === 'monoSaveRecovery086' && !REQUEST_ID.test(payload?.id || '')) throw new ContractViolation('Direct recovery needs a request identity');
  if (method === 'monoValuationLive' && !REQUEST_ID.test(payload?.id || '')) throw new ContractViolation('Valuation needs a request identity');
  return r;
}

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
// ---- response validators: return {ok:true} or {ok:false, reason}. Shape only; semantics belong to State.
export function validateResponse(method, v, sent) {
  const r = ROUTES[method];
  if (!isObj(v)) return { ok: false, reason: 'not-an-object' };
  if (r.cls === 'queue') {
    if (v.ok === false) return { ok: true, serverError: v.error || 'rejected' };
    if (!Array.isArray(v.acks) || typeof v.busy !== 'boolean') return { ok: false, reason: 'missing-acks' };
    if (!v.busy && !isObj(v.view)) return { ok: false, reason: 'missing-view' };
    const ids = sent.items.map(i => i.qid);
    let prev = -1; const seen = new Set();
    for (const a of v.acks) {
      const idx = ids.indexOf(a && a.qid);
      if (idx < 0) return { ok: false, reason: 'unknown-ack-id' };
      if (seen.has(a.qid)) return { ok: false, reason: 'duplicate-ack' };
      seen.add(a.qid);
      if (idx !== prev + 1) return { ok: false, reason: 'ack-not-in-order-prefix' };
      if (a.status !== 'OK' || a.method !== sent.items[idx].method) return { ok: false, reason: 'ack-mismatch' };
      prev = idx;
    }
    if (v.failed) { const nextId = ids[v.acks.length]; if (!v.failed.qid || v.failed.qid !== nextId) return { ok: false, reason: 'failure-not-bound-to-next-item' }; }
    return { ok: true };
  }
  if (method === 'monoRecoveryCapabilities086') return Number.isFinite(Number(v.recovery)) ? { ok: true } : { ok: false, reason: 'no-recovery-field' };
  return { ok: true };
}

// Tickets bind a call to its operation ids, base generation and (optionally) an editor owner. Late callbacks are
// delivered to `onLate` for diagnostics only; they never mutate state.
export function createAdapter({ transport, clock, onLate, trace }) {
  let seq = 0;
  const caps = { value: null };
  const api = {
    caps, onProgress: null,
    async capabilities() { // cached per page session
      if (caps.value) return caps.value;
      const out = await this.call('monoRecoveryCapabilities086', {}, {});
      caps.value = out.kind === 'response' ? { recovery: Number(out.value.recovery) || 0 } : { recovery: 0, unknown: true };
      return caps.value;
    },
    // Resolves to {kind:'response',value,ticket} | {kind:'transport-error',error,ticket} | {kind:'deadline',ticket} | {kind:'malformed',reason,ticket}
    call(method, payload, { opIds = [], base = null, owner = null } = {}) {
      const route = validateRequest(method, payload);
      if (route.needsRecovery86 && caps.value && caps.value.recovery < 86) throw new ContractViolation('Versioned recovery routes require capability 86');
      const ticket = { id: ++seq, method, opIds, base, owner, startedAt: clock.now(), state: 'live', progressed: false };
      trace && trace({ ev: 'invoke', method, ticket: ticket.id, opIds });
      const [soft, hard] = DEADLINES[route.cls] || DEADLINES.read;
      return new Promise(resolve => {
        const done = r => { if (ticket.state !== 'live') return; ticket.state = r.kind === 'response' ? 'done' : r.kind; clock.clearTimeout(t1); clock.clearTimeout(t2); resolve({ ...r, ticket }); };
        const t1 = clock.setTimeout(() => { if (ticket.state === 'live') { ticket.progressed = true; api.onProgress && api.onProgress(ticket); } }, soft);
        const t2 = clock.setTimeout(() => done({ kind: 'deadline' }), hard);
        Promise.resolve().then(() => transport(method, payload)).then(
          value => {
            if (ticket.state !== 'live') { onLate && onLate({ ticket, value }); trace && trace({ ev: 'late', ticket: ticket.id }); return; }
            const check = validateResponse(method, value, payload);
            done(check.ok ? { kind: 'response', value } : { kind: 'malformed', reason: check.reason });
          },
          error => { if (ticket.state !== 'live') return; done({ kind: 'transport-error', error }); });
      });
    },
  };
  return api;
}

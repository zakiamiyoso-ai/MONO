// State layer · operation-level model. ONE status per operation is derived from durable evidence + transport facts.
// The View and the aggregate sync summary read only this; nothing is inferred from "a marker exists" alone.

export const STATUS = {
  saved: { key: 'saved', label: 'Saved on this device', sub: 'Not yet sent to Sheets', tone: 'neutral' },
  pending: { key: 'pending', label: 'Preparing to send', sub: 'Queued on this device', tone: 'neutral' },
  submitting: { key: 'submitting', label: 'Sending', sub: 'Request sent, no response yet', tone: 'active' },
  awaiting: { key: 'awaiting', label: 'Waiting for confirmation', sub: 'No response yet. This is a client timer, not proof of progress', tone: 'warn' },
  confirmed: { key: 'confirmed', label: 'Confirmed by Sheets', sub: '', tone: 'ok' },
  rejected: { key: 'rejected', label: 'Rejected', sub: 'Sheets refused this change', tone: 'bad' },
  cancelled: { key: 'cancelled', label: 'Cancelled before posting', sub: 'Sheets fenced this request', tone: 'neutral' },
  uncertain: { key: 'uncertain', label: 'Outcome uncertain', sub: 'It may have been recorded. Check before retrying', tone: 'warn' },
  attention: { key: 'attention', label: 'Needs your attention', sub: '', tone: 'bad' },
};
export const PRIORITY = ['attention', 'rejected', 'uncertain', 'awaiting', 'submitting', 'pending', 'saved', 'cancelled', 'confirmed'];

const FAMILY = {
  monoSaveLive: 'Transaction', monoEditOrdinary083: 'Correction', monoEditTxMeta081: 'Details change', monoBudget083: 'Budget', monoProjectPlan083: 'Project plan',
  monoCategory071: 'Category', monoAddMaster: 'Wallet', monoContext06: 'Context', monoEditLiveMaster: 'Wallet change', monoEditPocket081: 'Pocket change', monoConfigLive: 'Group targets',
};
export const familyOf = method => FAMILY[method] || 'Change';

// Per-method terminal capabilities (Q6). 'fence' = server can install a pre-start STOP; 'reconcile' = compare effect to authoritative state.
export const TERMINAL = {
  monoSaveLive: { check: true, fence: true, retrySameId: true, localUndo: true },
  monoEditOrdinary083: { check: true, fence: 'held-only', retrySameId: true, localUndo: true, reconcile: 'exact-effect' },
  monoEditTxMeta081: { check: false, fence: false, retrySameId: true, localUndo: true },
  monoBudget083: { check: false, fence: false, retrySameId: false, localUndo: true, reconcile: 'budget' },
  monoProjectPlan083: { check: false, fence: false, retrySameId: false, localUndo: true },
  monoCategory071: { check: false, fence: false, retrySameId: false, localUndo: true },
  monoAddMaster: { check: false, fence: false, retrySameId: false, localUndo: true },
  monoContext06: { check: false, fence: false, retrySameId: false, localUndo: true },
  monoEditLiveMaster: { check: false, fence: false, retrySameId: false, localUndo: true },
  monoEditPocket081: { check: false, fence: false, retrySameId: false, localUndo: true },
  monoConfigLive: { check: false, fence: false, retrySameId: false, localUndo: true },
};

function describe(e) {
  const p = e.entry && e.entry.p || {};
  if (e.method === 'monoSaveLive') return p.name || p.type || 'Transaction';
  if (e.method === 'monoEditOrdinary083') return p.desired && p.desired.void ? 'Void transaction' : 'Edit transaction';
  if (e.method === 'monoEditTxMeta081') return 'Edit note and tags';
  if (e.method === 'monoBudget083') return p.remove ? 'Remove budget' : 'Set budget';
  return familyOf(e.method);
}

// ctx: {acked:Set, holds, markers, archives, active (transport.active), deferred:Set, health, uncertainIds:Set}
export function deriveOps(ctx) {
  const ops = [];
  for (const e of ctx.queue) {
    const id = e.qid; const marker = Object.prototype.hasOwnProperty.call(ctx.markers, id);
    const op = { id, source: 'queue', method: e.method, family: familyOf(e.method), label: describe(e), at: e.at, amount: e.entry?.p?.idr, target: e.entry?.p?.id, hasMarker: marker, held: ctx.holds[id] || null, issues: e.issues, legacy: !!e.legacy, valid: e.valid };
    const inflight = ctx.active && ctx.active.opIds.includes(id);
    let key; let reason = '';
    if (!e.valid) { key = 'attention'; reason = `Unreadable queue record (${e.issues.join(', ')}). The raw record is preserved`; }
    else if (ctx.acked.has(id)) { key = 'confirmed'; reason = 'Confirmed. Local cleanup pending'; }
    else if (op.held) { key = 'attention'; reason = `On hold: depends on rejected request ${op.held.value?.blockedBy || ''}`.trim(); }
    else if (inflight) { key = ctx.active.phase === 'preparing' ? 'pending' : (ctx.active.soft ? 'awaiting' : 'submitting'); }
    else if (marker) { key = ctx.deferred.has(id) ? 'pending' : 'uncertain'; reason = ctx.deferred.has(id) ? 'The last response did not process this one. The same request will be retried' : 'A request may already have been sent'; }
    else key = 'saved';
    op.status = { ...STATUS[key], sub: reason || STATUS[key].sub };
    op.terminal = TERMINAL[e.method] || {};
    ops.push(op);
  }
  for (const [id, a] of Object.entries(ctx.archives)) {
    const v = a.value || {}; const stop = v.receipt && v.receipt.state === 'STOP';
    const cancelled = v.reason === 'user-cancel';
    const key = a.value ? (cancelled ? 'cancelled' : 'rejected') : 'attention';
    ops.push({ id, source: 'archive', method: v.method || 'monoSaveLive', family: familyOf(v.method || 'monoSaveLive'), label: v.label || 'Archived request', at: v.at || 0, amount: v.p?.idr, status: { ...STATUS[key], sub: a.value ? (v.receipt?.error || (stop ? 'Server fence installed before posting' : '')) : 'Unreadable archive record. Raw evidence kept' }, archived: true, draftable: !!(v.kind === 'direct'), valid: !!a.value });
  }
  for (const d of Object.values(ctx.directs || {})) {
    const key = d.phase === 'awaiting' ? (d.soft ? 'awaiting' : 'submitting') : d.phase === 'uncertain' ? 'uncertain' : d.phase === 'rejected' ? 'rejected' : d.phase === 'confirmed' ? 'confirmed' : 'saved';
    ops.push({ id: d.id, source: 'direct', method: d.method, family: d.family, label: d.label, at: d.at, amount: d.amount, status: { ...STATUS[key], sub: d.note || STATUS[key].sub }, direct: true, valid: true, terminal: { check: false, fence: false, retrySameId: d.phase === 'uncertain', reconcile: 'authoritative-read' } });
  }
  if (ctx.recovery && ctx.recovery.value) {
    const v = ctx.recovery.value;
    const inflight = ctx.active?.opIds.includes(v.id);
    const phase = inflight ? (ctx.active.soft ? 'awaiting' : 'submitting') : 'uncertain';
    ops.push({ id: v.id || 'direct-recovery', source: 'recovery', method: 'monoSaveRecovery086', family: 'Direct transaction',
      label: v.label || v.name || 'Direct transaction', at: ctx.recovery.at || 0, amount: v.tx?.idr ?? (v.amount && Math.round(v.amount * (v.rate || 1))),
      status: inflight ? STATUS[phase] : { ...STATUS.uncertain, sub: 'Direct intent saved before sending. Check outcome before retrying' },
      valid: true, terminal: { check: true, fence: !v.replaces, retrySameId: true } });
  }
  return ops;
}

export function worst(ops) {
  let best = null;
  for (const o of ops) { const i = PRIORITY.indexOf(o.status.key); if (best === null || i < best) best = i; }
  return best === null ? null : PRIORITY[best];
}

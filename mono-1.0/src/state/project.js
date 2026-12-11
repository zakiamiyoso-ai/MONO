// State layer · deterministic projection: project(checkpoint, queue) = authoritative rows + ordered replay of the validated queue.
// Never writes anything. Replay stops at the first fault; the unprojected tail stays visible to the caller.
import { deepClone, stable } from '../shared/util.js';
import { ordSig, metaSig } from '../shared/effects.js';

export const isCreate = e => e.method === 'monoSaveLive';

export function projectQueue(live, entries, ackedSet = new Set()) {
  const out = deepClone(live);
  const applied = []; const tail = []; let fault = null;
  const hasConfirmedElsewhere = id => out.transactions.some(r => r.id === id);
  for (const e of entries) {
    if (ackedSet.has(e.qid)) continue;                       // already confirmed; cleanup may be pending
    if (!e.valid) { fault = fault || { opId: e.qid, reason: 'unreadable-record' }; tail.push(e.qid); continue; }
    if (fault) { tail.push(e.qid); continue; }
    const p = e.entry.p;
    const rows = out.transactions;
    try {
      switch (e.method) {
        case 'monoSaveLive':
          if (hasConfirmedElsewhere(p.id)) { applied.push(e.qid); break; }       // adopted from another tab / authoritative
          rows.push({ id: p.id, date: p.date, type: p.type, name: p.name || '', account: p.account, to: p.to || '', category: p.category || '', contexts: [...(p.contexts || [])], project: p.project || '', pocket: p.pocket || '', investment: p.investment || '', bill: p.bill || '', idr: p.idr, foreign: p.foreign || null, flags: p.flags || {}, status: 'ACTIVE', recordedAt: p.recordedAt, _pending: e.qid });
          applied.push(e.qid); break;
        case 'monoEditOrdinary083': {
          const row = rows.find(r => r.id === p.id);
          if (!row) throw new Error('target-missing');
          const d = p.desired || {};
          const cand = { ...row, ...(d.void ? { status: 'VOID' } : { ...d, status: 'ACTIVE' }) };
          if (ordSig(cand) !== ordSig(row) && ordSig(row) !== p.expected) throw new Error('stale-expected-signature');
          Object.assign(row, d.void ? { status: 'VOID' } : { ...d, status: 'ACTIVE' }, { _pending: e.qid }); applied.push(e.qid); break; }
        case 'monoEditTxMeta081': {
          const row = rows.find(r => r.id === p.id); if (!row) throw new Error('target-missing');
          const d = p.desired || {};
          const cand = { ...row, name: d.name ?? row.name, category: d.category ?? row.category, contexts: d.contexts ?? row.contexts };
          if (metaSig(cand) !== metaSig(row) && metaSig(row) !== p.expected) throw new Error('stale-expected-signature');
          Object.assign(row, { name: cand.name, category: cand.category, contexts: [...cand.contexts], _pending: e.qid }); applied.push(e.qid); break; }
        case 'monoBudget083': {
          const per = p.period || 'DEFAULT';
          out.budgets = out.budgets.filter(b => !(b.category === p.category && b.period === per));
          out.budgets.push(p.remove ? { category: p.category, period: per, removed: true } : { category: p.category, period: per, mode: p.mode || 'amount', value: Number(p.value) }); applied.push(e.qid); break; }
        case 'monoContext06': {
          const c = out.contexts.find(x => x.id === p.id);
          if (p.op === 'add') { if (!c) out.contexts.push({ id: p.id, name: p.name, archived: false }); } else if (c) { if (p.op === 'rename') c.name = p.name; if (p.op === 'archive') c.archived = true; if (p.op === 'restore') c.archived = false; } applied.push(e.qid); break; }
        case 'monoCategory071': {
          const c = out.categories.find(x => x.id === p.id);
          if (p.op === 'add') { if (!c) out.categories.push({ id: p.id, name: p.name, parent: p.parent || '', type: p.type || 'EXPENSE', archived: false }); } else if (c) { if (p.op === 'archive') c.archived = true; if (p.op === 'restore') c.archived = false; if (p.op === 'rename') c.name = p.name; } applied.push(e.qid); break; }
        case 'monoAddMaster': if (!out.wallets.find(w => w.id === p.id)) out.wallets.push({ id: p.id, name: p.name, brand: p.brand || 'Other', type: p.type || 'BANK', opening: Number(p.opening) || 0, archived: false }); applied.push(e.qid); break;
        case 'monoEditLiveMaster': { const w = out.wallets.find(x => x.id === p.id); if (w && p.name) w.name = p.name; applied.push(e.qid); break; }
        case 'monoEditPocket081': { const k = out.pockets.find(x => x.id === p.id); if (k) Object.assign(k, { ...(p.name ? { name: p.name } : {}), ...(p.target != null ? { target: Number(p.target) } : {}), ...(p.archived != null ? { archived: !!p.archived } : {}) }); applied.push(e.qid); break; }
        case 'monoConfigLive': if (p.targets) out.groupTargets = { ...p.targets }; applied.push(e.qid); break;
        case 'monoProjectPlan083': { const pr = out.projects.find(x => x.id === p.project); const l = pr && pr.plan.find(x => x.id === p.line); if (l) l.amount = Number(p.amount); else if (pr) pr.plan.push({ id: p.line, label: p.label || 'Item', amount: Number(p.amount), expected: 'new' }); applied.push(e.qid); break; }
        default: throw new Error('unknown-method');
      }
    } catch (err) { fault = { opId: e.qid, reason: err.message }; tail.push(e.qid); }
  }
  return { live: out, applied, tail, fault };
}

// Create rows carry `req` on the server; compare to the local intent's signature to prove an authoritative commit.
export const sameCreate = (row, sigOfIntent) => !!row && row.req === sigOfIntent;
export { stable };

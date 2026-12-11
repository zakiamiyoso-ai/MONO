// Synthetic backend: follows MONO_VALIDATED_CONTRACT.md shapes and sequencing using in-memory "sheets".
// It is NOT the production server. It does not turn every failure into a safe rejection; faults are explicit:
//   point 'before'        – request never reaches the server (no effect)         effects: lose | transport-error | delay
//   point 'after-commit'  – server committed, the response is lost or altered     effects: lose | transport-error | delay | malformed |
//                                                                                  wrong-receipt(kind) | stale-view | fail-after-start
//   point 'busy'          – UserLock contention: {busy:true, acks:[]}, nothing processed
//   partial               – effect 'partial' with n: process only n items then a validation failure on the next
// Rules: { method?, qid?, nth?, point, effect, ms?, n?, kind?, times=1 }.
import { sha256Hex, stable, deepClone, REQUEST_ID } from '../shared/util.js';
import { periodForDate } from '../shared/period.js';
import { TYPES, effectOf, requestFields, ordSig, metaSig, periodOf, isCardAccount } from '../shared/effects.js';
import { balances, active, periodRows } from '../shared/ledger.js';

export class TransportError extends Error { constructor(m = 'HTTP 0: connection failed') { super(m); this.name = 'TransportError'; } }
class ServerError extends Error { constructor(msg, o = {}) { super(msg); Object.assign(this, o); } }

export const QUEUED_METHODS = ['monoSaveLive', 'monoEditOrdinary083', 'monoEditTxMeta081', 'monoBudget083', 'monoProjectPlan083', 'monoCategory071', 'monoAddMaster', 'monoContext06', 'monoEditLiveMaster', 'monoEditPocket081', 'monoConfigLive'];
const INTENT_BOUND = new Set(['monoSaveLive', 'monoEditOrdinary083', 'monoEditTxMeta081']);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validIso = s => { if (typeof s !== 'string' || !ISO.test(s)) return false; const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === s; };

export function createBackend({ clock, seed, restore = null, latency = 0, legacyBackend = false }) {
  const db = restore ? deepClone(restore.db) : deepClone(seed);
  if (!restore) db.rev = 1;
  const audit = new Map(restore ? restore.audit : []);       // Audit_Log, first-write-wins on id
  const journal = new Map(restore ? restore.journal : []);   // SYNC08 journal for non-create operations
  const log = [];                // observable call log for tests
  const faults = [];
  const hist = new Map();        // rev -> view (for stale-view faults)
  const state = { userLockBusy: false, latency, legacyBackend, mutations: 0 };

  const appendAudit = (id, st) => { if (!audit.has(id)) { audit.set(id, { id, state: st, at: clock.now() }); return true; } return false; };
  const bump = () => { db.rev += 1; state.mutations += 1; };
  const live = () => ({ rev: db.rev, serverAt: clock.now(), wallets: db.wallets, categories: db.categories, contexts: db.contexts, budgets: db.budgets, groupTargets: db.groupTargets, pockets: db.pockets, investments: db.investments, bills: db.bills, projects: db.projects.map(({ coverRef, ...p }) => p), closedPeriods: db.closedPeriods, transactions: db.transactions, today: clock.today() });
  const view = () => { const v = { mode: 'full', setup: { completed: true, database: 'synthetic' }, live: deepClone(live()) }; hist.set(db.rev, v); return v; };

  // ---------- validation (pre-write; failures are definitive and may write a STOP) ----------
  function fail(msg, o) { throw new ServerError(msg, { stop: true, code: 'VALIDATION', ...o }); }
  function periodClosed(date) { return db.closedPeriods.includes(periodOf(date)); }
  function rowBalances(except) { return balances(db, db.transactions.filter(r => r.id !== except)); }
  function validateTx(p, { replacing } = {}) {
    if (!TYPES[p.type]) fail('Unknown transaction type');
    if (!Number.isInteger(p.idr) || p.idr <= 0 || p.idr > 1e12) fail('Amount must be a positive whole number');
    if (!validIso(p.date)) fail('Invalid date');
    if (periodClosed(p.date)) fail(`Period ${periodOf(p.date)} is closed`);
    const acct = id => db.wallets.find(w => w.id === id && !w.archived);
    if (!acct(p.account)) fail('Unknown or archived account');
    for (const c of p.contexts || []) if (!db.contexts.find(x => x.id === c && !x.archived)) fail(`Unknown context ${c}`);
    if (p.category) { const c = db.categories.find(x => x.id === p.category && !x.archived); if (!c) fail('Unknown category'); if (p.type === 'INCOME' && c.type !== 'INCOME') fail('Category does not match type'); if (['EXPENSE', 'POCKET_SPEND', 'BILL_PAYMENT'].includes(p.type) && c.type !== 'EXPENSE') fail('Category does not match type'); }
    if (['EXPENSE', 'INCOME'].includes(p.type) && !p.category) fail('Category is required');
    const bal = rowBalances(replacing);
    const isCard = isCardAccount(db.wallets, p.account);
    if (isCard && p.type !== 'EXPENSE') fail('A card can only be used for purchases');
    switch (p.type) {
      case 'TRANSFER': if (!acct(p.to) || p.to === p.account || isCardAccount(db.wallets, p.to) || isCard) fail('Transfer needs two different wallets'); break;
      case 'POCKET_ADD': case 'POCKET_RELEASE': case 'POCKET_SPEND': {
        const pk = db.pockets.find(x => x.id === p.pocket && !x.archived); if (!pk) fail('Unknown pocket'); if (pk.accountId !== p.account) fail('Pocket belongs to another wallet');
        if (p.type !== 'POCKET_ADD' && p.idr > (bal.pockets[pk.id] || 0)) fail('Amount exceeds pocket balance'); break; }
      case 'INVEST': if (!db.investments.find(x => x.id === p.investment)) fail('Unknown investment'); if (isCard) fail('Invest from a wallet'); break;
      case 'CARD_PAYMENT': { if (!isCardAccount(db.wallets, p.to)) fail('Settlement target must be a card'); if (p.idr > (bal.cards[p.to] || 0)) fail('Settlement cannot exceed remaining liability'); break; }
      case 'BILL_PAYMENT': {
        const b = db.bills.find(x => x.id === p.bill); if (!b) fail('Unknown bill');
        const per = periodOf(p.date);
        if (periodRows(db.transactions.filter(r => r.id !== replacing), per).some(r => r.type === 'BILL_PAYMENT' && r.bill === p.bill)) fail('Bill already paid for this period'); break; }
      default: break;
    }
    if (p.type === 'EXPENSE' && !isCard && !p.flags?.historical && !p.flags?.budgetOnly && p.idr > (bal.wallets[p.account] ?? 0)) fail('Insufficient wallet balance');
    if (p.project) {
      const pr = db.projects.find(x => x.id === p.project && x.status === 'ACTIVE'); if (!pr) fail('Unknown or inactive project');
      if (pr.currency !== 'IDR') {
        const f = p.foreign; if (!f || f.currency !== pr.currency || !(Number(f.amount) > 0) || !(Number(f.fx) > 0)) fail('Travel project needs a foreign amount and FX rate');
        if (p.idr !== Math.round(Number(f.amount) * Number(f.fx))) fail('Converted amount does not match FX');
        if (p.date < pr.start || p.date > pr.end) fail('Date is outside the trip');
      }
    }
  }

  // ---------- per-method handlers ----------
  function startStop(qid, ctx) { if (ctx.protect) appendAudit(`queue-recovery:${qid}`, 'START'); }
  const handlers = {
    monoSaveLive(item, ctx) {
      const p = item.p; if (p.id !== item.qid || !REQUEST_ID.test(p.id)) fail('Identity mismatch', { stop: false });
      const sig = sha256Hex(stable(requestFields(p)));
      const existing = db.transactions.find(r => r.id === p.id);
      if (existing) { if (existing.req === sig) return { receipt: { id: p.id, duplicate: true, bound: true } }; throw new ServerError('Request identity reused with a different payload', { code: 'IDENTITY', stop: false }); }
      validateTx(p);
      db.transactions.push({ id: p.id, date: p.date, type: p.type, name: p.name || '', account: p.account, to: p.to || '', category: p.category || '', contexts: [...(p.contexts || [])], project: p.project || '', pocket: p.pocket || '', investment: p.investment || '', bill: p.bill || '', idr: p.idr, foreign: p.foreign || null, flags: p.flags || {}, status: 'ACTIVE', recordedAt: p.recordedAt, req: sig });
      bump(); return { receipt: { id: p.id, bound: true } };
    },
    monoEditOrdinary083(item, ctx) {
      const p = item.p; const row = db.transactions.find(r => r.id === p.id); if (!row) fail('Transaction not found');
      const desired = p.desired || {};
      const cand = { ...row, ...(desired.void ? { status: 'VOID' } : { ...desired, status: 'ACTIVE' }) };
      if (ordSig(cand) === ordSig(row)) return { receipt: { id: p.id, noop: true, bound: true } };      // exact desired effect already present
      if (ordSig(row) !== p.expected) fail('Transaction changed since it was loaded', { code: 'STALE' });
      if (periodClosed(row.date) || (!desired.void && periodClosed(cand.date))) fail('Closed period');
      if (!desired.void) validateTx(cand, { replacing: row.id });
      startStop(item.qid, ctx);
      if (ctx.failAfterStart) { Object.assign(row, desired.void ? { status: 'VOID' } : desired); bump(); throw new ServerError('Journal write failed after mutation', { started: true, committed: true, code: 'POST_START' }); }
      Object.assign(row, desired.void ? { status: 'VOID' } : { ...desired, status: 'ACTIVE' }); bump();
      return { receipt: { id: p.id, bound: true } };
    },
    monoEditTxMeta081(item) {
      const p = item.p; const row = db.transactions.find(r => r.id === p.id); if (!row) fail('Transaction not found');
      const d = p.desired || {};
      const cand = { ...row, name: d.name ?? row.name, category: d.category ?? row.category, contexts: d.contexts ?? row.contexts };
      if (metaSig(cand) === metaSig(row)) return { receipt: { id: p.id, noop: true, bound: true } };
      if (metaSig(row) !== p.expected) fail('Details changed since they were loaded', { code: 'STALE' });
      const noteOnly = cand.category === row.category && stable(cand.contexts) === stable(row.contexts);
      if (periodClosed(row.date) && !noteOnly) fail('Closed period: only the note can change');
      if (cand.category && !db.categories.find(c => c.id === cand.category && !c.archived)) fail('Unknown category');
      for (const c of cand.contexts) if (!db.contexts.find(x => x.id === c)) fail('Unknown context');
      Object.assign(row, { name: cand.name, category: cand.category, contexts: [...cand.contexts] }); bump();
      return { receipt: { id: p.id, bound: true } };
    },
    monoBudget083(item) {
      const p = item.p;
      if (p.period && p.period !== 'DEFAULT' && db.closedPeriods.includes(p.period)) fail('Closed period');
      if (!db.categories.find(c => c.id === p.category)) fail('Unknown category');
      if (!p.remove && !(Number(p.value) >= 0)) fail('Invalid budget');
      if (!p.remove && p.mode === 'percent' && Number(p.value) > 100) fail('Percent budget cannot exceed 100');
      const per = p.period || 'DEFAULT';
      db.budgets = db.budgets.filter(b => !(b.category === p.category && b.period === per));
      if (p.remove) db.budgets.push({ category: p.category, period: per, removed: true }); else db.budgets.push({ category: p.category, period: per, mode: p.mode || 'amount', value: Number(p.value) });
      bump(); return { receipt: { bound: false } };
    },
    monoContext06(item) {
      const p = item.p; const c = db.contexts.find(x => x.id === p.id);
      if (p.op === 'add') { if (c) return { receipt: {} }; if (!p.name) fail('Name required'); db.contexts.push({ id: p.id, name: p.name, archived: false }); }
      else if (!c) fail('Unknown context'); else if (p.op === 'rename') c.name = p.name; else if (p.op === 'archive') c.archived = true; else if (p.op === 'restore') c.archived = false;
      bump(); return { receipt: {} };
    },
    monoCategory071(item) {
      const p = item.p; const c = db.categories.find(x => x.id === p.id);
      if (p.op === 'add') { if (c) return { receipt: {} }; if (p.parent && !db.categories.find(x => x.id === p.parent && !x.parent)) fail('Parent must be a top-level category'); db.categories.push({ id: p.id, name: p.name, parent: p.parent || '', type: p.type || 'EXPENSE', archived: false }); }
      else if (!c) fail('Unknown category'); else if (p.op === 'archive') c.archived = true; else if (p.op === 'restore') c.archived = false; else if (p.op === 'rename') c.name = p.name;
      bump(); return { receipt: {} };
    },
    monoAddMaster(item) { const p = item.p; if (db.wallets.find(w => w.id === p.id)) return { receipt: {} }; if (!p.name) fail('Name required'); db.wallets.push({ id: p.id, name: p.name, brand: p.brand || 'Other', type: p.type || 'BANK', opening: Number(p.opening) || 0, archived: false }); bump(); return { receipt: {} }; },
    monoEditLiveMaster(item) { const p = item.p; const w = db.wallets.find(x => x.id === p.id); if (!w) fail('Unknown wallet'); if (p.archive) fail('Archive uses a separate route'); if (p.name) w.name = p.name; bump(); return { receipt: {} }; },
    monoEditPocket081(item) { const p = item.p; const k = db.pockets.find(x => x.id === p.id); if (!k) fail('Unknown pocket'); if (p.archived === true && (balances(db).pockets[k.id] || 0) !== 0) fail('Archive requires a zero balance'); Object.assign(k, { ...(p.name ? { name: p.name } : {}), ...(p.target != null ? { target: Number(p.target) } : {}), ...(p.archived != null ? { archived: !!p.archived } : {}) }); bump(); return { receipt: {} }; },
    monoProjectPlan083(item) { const p = item.p; const pr = db.projects.find(x => x.id === p.project); if (!pr) fail('Unknown project'); const line = pr.plan.find(l => l.id === p.line); if (line && line.expected !== p.expected && p.expected !== undefined) fail('Plan line changed', { code: 'STALE' }); if (line) { line.amount = Number(p.amount); line.expected = sha256Hex(`${line.id}|${line.amount}`).slice(0, 8); } else pr.plan.push({ id: p.line, label: p.label || 'Item', amount: Number(p.amount), expected: 'new' }); pr.revision += 1; bump(); return { receipt: {} }; },
    monoConfigLive(item) { const t = item.p.targets; if (!t || Object.values(t).reduce((s, v) => s + Number(v), 0) !== 100) fail('Group targets must total 100'); db.groupTargets = { ...t }; bump(); return { receipt: {} }; },
  };

  function applyItem(item, ctx) {
    const h = handlers[item.method]; if (!h) throw new ServerError('Method not accepted by the queue', { code: 'METHOD' });
    if (item.method !== 'monoSaveLive' && journal.has(item.qid)) return { receipt: { replay: true, bound: INTENT_BOUND.has(item.method) } };
    const before = state.mutations;
    const res = h(item, ctx);
    if (item.method !== 'monoSaveLive') journal.set(item.qid, { qid: item.qid, method: item.method, at: clock.now() });
    res.mutated = state.mutations > before; return res;
  }

  function syncBatch(req, { smart } = {}, f) {
    if (state.userLockBusy || f?.point === 'busy') return { ok: true, busy: true, acks: [], failed: null, view: null, protocol: 86 };
    const items = req.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > 6) return { ok: false, error: 'Batch must contain 1 to 6 items', protocol: 86 };
    const seen = new Set();
    for (const it of items) { if (!it || typeof it.qid !== 'string' || !QUEUED_METHODS.includes(it.method) || !it.p || seen.has(it.qid)) return { ok: false, error: 'Malformed queue item', protocol: 86 }; seen.add(it.qid); }
    const acks = []; let failed = null; const limit = f?.effect === 'partial' ? Math.max(0, f.n ?? 1) : Infinity;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (i >= limit) { failed = { qid: it.qid, error: 'Server validation failed for this item', stop: true, code: 'VALIDATION', injected: true }; appendAudit(`queue-recovery:${it.qid}`, 'STOP'); break; }
      try { applyItem(it, { protect: req.protected && it.method === 'monoEditOrdinary083', failAfterStart: f?.effect === 'fail-after-start' && (!f.qid || f.qid === it.qid) });
        acks.push({ qid: it.qid, method: it.method, status: 'OK', bound: INTENT_BOUND.has(it.method) }); }
      catch (e) {
        if (!(e instanceof ServerError)) throw e;
        if (e.stop && !e.started) appendAudit(`queue-recovery:${it.qid}`, 'STOP');
        failed = { qid: it.qid, error: e.message, stop: !!e.stop && !e.started && audit.get(`queue-recovery:${it.qid}`)?.state === 'STOP', started: !!e.started, code: e.code || 'ERROR' }; break;
      }
    }
    const out = { ok: true, busy: false, acks, failed, protocol: 86 };
    const full = view();
    if (smart && smart.len >= 0) {
      const prefix = db.transactions.slice(0, smart.len);
      if (prefix.length === smart.len && sha256Hex(JSON.stringify(prefix)) === smart.hash) out.view = { mode: 'compact', setup: full.setup, base: { len: smart.len, hash: smart.hash }, rows: deepClone(db.transactions.slice(smart.len)), live: { ...full.live, transactions: undefined } };
      else out.view = full;
    } else out.view = full;
    return out;
  }

  // Direct operations -------------------------------------------------------
  const direct = {
    monoValuationLive(p) {
      const inv = db.investments.find(i => i.id === p.investment); if (!inv) fail('Unknown investment');
      if (!validIso(p.at) || !(Number(p.value) >= 0)) fail('Invalid valuation');
      const last = [...inv.valuations].sort((a, b) => (a.at < b.at ? 1 : -1))[0];
      if (last && p.at <= last.at) fail('Valuation date must be later than the latest valuation');
      inv.valuations.push({ id: p.id, at: p.at, value: Number(p.value) }); bump(); return { ok: true, id: p.id, view: view() };
    },
    monoStarting07(p) {
      const w = db.wallets.find(x => x.id === p.account); if (!w || w.type === 'CARD') fail('Unknown wallet');
      const cur = balances(db).wallets[w.id]; if (cur !== p.expected) fail('Balance changed since it was loaded', { code: 'STALE' });
      w.opening += Number(p.newBalance) - cur; bump(); return { ok: true, view: view() };
    },
    monoSaveProject(p) {
      const pr = db.projects.find(x => x.id === p.id); if (!pr) fail('Unknown project'); if (p.revision !== pr.revision) fail('Project changed since it was loaded', { code: 'STALE' });
      Object.assign(pr, { ...(p.name ? { name: p.name } : {}), ...(p.budget != null ? { budget: Number(p.budget) } : {}), ...(p.status ? { status: p.status } : {}) }); pr.revision += 1; bump(); return { ok: true, view: view() };
    },
    monoCoverLive(p) { const pr = db.projects.find(x => x.id === p.id); if (!pr) fail('Unknown project'); if (!/^image\/(png|jpeg|webp)$/.test(p.type || '') || !(p.size > 0 && p.size <= 1.5e6)) fail('Cover must be PNG, JPEG or WebP up to 1.5 MB'); pr.coverRef = `cover:${p.id}:${p.size}`; bump(); return { ok: true, id: p.id }; },
    monoSaveRecovery086(p) { // protected direct create / correction. Intent id = p.id
      const kind = p.kind || 'create';
      const item = kind === 'create' ? { qid: p.id, method: 'monoSaveLive', p: p.tx } : { qid: p.id, method: 'monoEditOrdinary083', p: p.edit };
      try { appendAudit(`direct:${p.id}`, 'START'); applyItem(item, { protect: false }); return { ok: true, receipt: { id: p.id, state: 'ACK' }, view: view() }; }
      catch (e) { if (!(e instanceof ServerError)) throw e; if (e.stop) appendAudit(`direct:${p.id}`, 'STOP'); return { ok: false, error: e.message, receipt: { id: p.id, state: e.stop ? 'STOP' : 'START' } }; }
    },
    monoCheckTxRecovery085({ p, cancel }) {
      const id = p.id; const row = db.transactions.find(r => r.id === id);
      if (row) return { state: 'committed', id, sig: row.req, view: view() };
      const a = audit.get(`direct:${id}`);
      if (a && a.state === 'STOP') return { state: 'cancelled', id, view: view() };
      if (cancel) { if (a && a.state === 'START' && !row) { /* START without a row: the write could still be in flight; fence anyway only before START */ } audit.set(`direct:${id}`, { id, state: 'STOP', at: clock.now() }); return { state: 'cancelled', id, view: view() }; }
      return { state: 'missing', id };
    },
    monoCheckQueueRecovery086({ item, held }) {
      const id = item.qid;
      if (item.method === 'monoSaveLive') {
        const row = db.transactions.find(r => r.id === id); if (row) return { state: 'committed', id, view: view() };
        const a = audit.get(`queue-recovery:${id}`); if (a?.state === 'STOP') return { state: 'cancelled', id, view: view() };
        appendAudit(`queue-recovery:${id}`, 'STOP'); return { state: 'cancelled', id, view: view() };   // mutating "check": fences a missing create
      }
      if (item.method === 'monoEditOrdinary083') {
        if (journal.has(id)) return { state: 'committed', id, view: view() };
        const a = audit.get(`queue-recovery:${id}`);
        if (a?.state === 'STOP') return { state: 'cancelled', id, view: view() };
        if (a?.state === 'START') { // exact desired effect or existing VOID can be reconciled
          const row = db.transactions.find(r => r.id === item.p.id); const d = item.p.desired || {};
          const cand = row && { ...row, ...(d.void ? { status: 'VOID' } : { ...d, status: 'ACTIVE' }) };
          if (row && ordSig(cand) === ordSig(row)) return { state: 'committed', id, view: view() };
          return { state: 'uncertain', id };
        }
        if (held) { appendAudit(`queue-recovery:${id}`, 'STOP'); return { state: 'cancelled', id, view: view() }; }
        return { state: 'uncertain', id };
      }
      return { state: 'uncertain', id }; // no generic non-create terminal route; writes nothing
    },
    monoReadProject({ id }) { const pr = db.projects.find(x => x.id === id); if (!pr) fail('Unknown project'); return { project: deepClone(pr), cover: pr.coverRef || null }; },
    monoRecoveryCapabilities086() { return state.legacyBackend ? { recovery: 0 } : { recovery: 86 }; },
    monoBoot083() { return { release: '0.8.3', setup: { completed: true, database: 'synthetic' }, live: view().live, protocol: state.legacyBackend ? 0 : 86 }; },
    monoReadLive() { return { live: view().live }; },
  };

  // ---------- transport ----------
  function matchFault(method, qids, point, nth) {
    for (const r of faults) {
      if (r.times <= 0 || (r.method && r.method !== method) || r.point !== point) continue;
      if (r.qid && !qids.includes(r.qid)) continue;
      if (r.nth && r.nth !== nth) continue;
      r.times -= 1; return r;
    }
    return null;
  }
  let callNo = 0;
  async function transport(method, payload) {
    const n = ++callNo;
    const qids = (payload?.items || []).map(i => i.qid).concat(payload?.p?.id ? [payload.p.id] : [], payload?.item?.qid ? [payload.item.qid] : []);
    const entry = { n, method, qids, at: clock.now(), reached: false, committed: false, outcome: 'pending', mutationsBefore: state.mutations };
    log.push(entry);
    const pre = matchFault(method, qids, 'before', n);
    if (pre) { if (pre.effect === 'lose') { entry.outcome = 'lost-before'; return new Promise(() => {}); } if (pre.effect === 'transport-error') { entry.outcome = 'error-before'; throw new TransportError(); } if (pre.effect === 'delay') await clock.sleep(pre.ms || 1000); }
    if (state.latency) await clock.sleep(state.latency);
    entry.reached = true;
    const busy = matchFault(method, qids, 'busy', n);
    let result;
    const post = matchFault(method, qids, 'after-commit', n);
    const partial = post && post.effect === 'partial' ? post : null;
    const eff = busy || partial || post;
    try {
      if (method === 'monoSync082' || method === 'monoSyncRecovery086' || method === 'monoSyncSmart090') {
        if (method === 'monoSyncRecovery086' && state.legacyBackend) throw new ServerError('Unknown function monoSyncRecovery086');
        result = syncBatch({ ...payload, protected: method !== 'monoSync082' }, { smart: method === 'monoSyncSmart090' ? payload.smart : null }, eff);
      } else if (direct[method]) result = direct[method](payload);
      else throw new ServerError(`Unknown function ${method}`);
    } catch (e) { entry.outcome = 'server-error'; entry.committed = state.mutations > entry.mutationsBefore; if (e instanceof ServerError) return { ok: false, error: e.message, code: e.code }; throw e; }
    entry.committed = state.mutations > entry.mutationsBefore;
    entry.outcome = 'responded';
    if (post && post.effect !== 'partial') {
      if (post.effect === 'lose') { entry.outcome = 'lost-after-commit'; return new Promise(() => {}); }
      if (post.effect === 'transport-error') { entry.outcome = 'error-after-commit'; throw new TransportError(); }
      if (post.effect === 'delay') await clock.sleep(post.ms || 1000);
      if (post.effect === 'malformed') return { ok: true };
      if (post.effect === 'wrong-receipt' && result.acks) {
        const a = result.acks.slice();
        if (post.kind === 'unknown-id' && a[0]) a[0] = { ...a[0], qid: 'm_ffffffffffffffff' };
        else if (post.kind === 'duplicate' && a[0]) a.push({ ...a[0] });
        else if (post.kind === 'out-of-order') a.reverse();
        result = { ...result, acks: a };
      }
      if (post.effect === 'stale-view' && result.view) { const old = hist.get(Math.max(1, db.rev - 1)) || result.view; result = { ...result, view: deepClone(old) }; }
    }
    return result;
  }

  return {
    transport, db, audit, journal, log, faults, state, view,
    serialize: () => JSON.stringify({ db, audit: [...audit], journal: [...journal], t: clock.now() }),
    addFault(rule) { faults.push({ times: 1, ...rule }); return rule; },
    clearFaults() { faults.length = 0; },
    // Another device/session changes data underneath this client.
    external: {
      edit(id, patch) { const r = db.transactions.find(x => x.id === id); Object.assign(r, patch); bump(); },
      add(row) { db.transactions.push({ to: '', pocket: '', investment: '', bill: '', project: '', contexts: [], status: 'ACTIVE', foreign: null, flags: {}, ...row, recordedAt: row.recordedAt || clock.now(), req: 'external' }); bump(); },
      closePeriod(p) { if (!db.closedPeriods.includes(p)) db.closedPeriods.push(p); bump(); },
    },
    countRows: id => db.transactions.filter(r => r.id === id).length,
    callsTo: m => log.filter(l => l.method === m),
  };
}

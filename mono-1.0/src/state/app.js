// State layer · financial state, typed commands, sync orchestration and recovery.
// Owns: verified checkpoint, queue/recovery evidence (read from Data), projection, operation statuses.
// Does NOT own: DOM, navigation, drafts, motion. Views read selectors and dispatch commands by stable id.
import { sha256Hex, stable, newRequestId, byQueueOrder, deepClone } from '../shared/util.js';
import { requestFields, ordSig, metaSig, periodOf } from '../shared/effects.js';
import { projectQueue } from './project.js';
import { deriveOps, TERMINAL, familyOf } from './ops.js';
import { summarize } from './syncModel.js';
import { LOCK_ADMISSION } from '../data/locks.js';
import { balances } from '../shared/ledger.js';
import { gasCreate, gasMetaSignature, gasOrdinary, gasOrdinarySignature, gasSupportedQueue, isGasLive, mapGasLive, stripGasCheckpoint } from '../data/gasWire.js';
import { createGasProtected } from './gasProtected.js';
import { createGasValuation, decodeValuation } from './gasValuation.js';

export class Crash extends Error { constructor(point) { super(`simulated crash at ${point}`); this.point = point; } }
const DIRECT_CREATE_TYPES = new Set(['CARD_PAYMENT', 'BILL_PAYMENT']);
const FRESH_MS = 2 * 60 * 1000;

export function createApp({ clock, records, locks, adapter, rand, gasDev = false }) {
  const S = {
    boot: { phase: 'idle', error: null }, health: 'ok',
    checkpoint: { status: 'missing', value: null, verified: false, provenance: 'none', raw: null },
    queue: [], markers: {}, holds: {}, archives: {}, recovery: null, prefs: null, lastAt: null, confirmedSync: null,
    active: null, deferred: new Set(), directs: {}, gen: 0, notices: [], recent: [], caps: null,
  };
  const hooks = { crashAt: null };
  const listeners = new Set();
  let version = 0; let memo = null;
  const crash = point => { if (hooks.crashAt === point) { hooks.crashAt = null; throw new Crash(point); } };
  const emit = () => { version++; memo = null; for (const f of listeners) f(); };
  const notice = (text, tone = 'info') => { S.notices.push({ id: ++version, text, tone, at: clock.now() }); if (S.notices.length > 30) S.notices.shift(); };
  adapter.onProgress = t => { if (S.active && t.owner === S.active.token) { S.active.soft = true; emit(); } else { const d = Object.values(S.directs).find(x => x.token === t.owner); if (d) { d.soft = true; emit(); } } };

  const acked = () => new Set((S.checkpoint.value && S.checkpoint.value.acked084) || []);
  const strip = live => { if (gasDev) return stripGasCheckpoint(live); const o = deepClone(live); for (const p of o.projects || []) delete p.cover; return o; };

  // ---------- load / reload from durable storage (never mutates it) ----------
  function reload() {
    const all = records.loadAll();
    S.health = all.health;
    if (all.health === 'unreadable') { S.checkpoint = { ...S.checkpoint, status: 'unreadable' }; emit(); return all; }
    S.queue = all.queue; S.markers = all.markers; S.holds = all.holds; S.archives = all.archives; S.recovery = all.recovery; S.prefs = all.prefs; S.lastAt = all.lastAt; S.confirmedSync = all.confirmedSync;
    if (gasDev) {
      S.valuation = all.valuation;
      const rec = decodeValuation(all.valuation);
      const existing = rec && S.directs[rec.p.id];
      S.directs = rec ? { [rec.p.id]: existing || { id: rec.p.id, phase: 'uncertain', family: 'Valuation',
        method: 'monoSaveValuation100', key: `valuation:${rec.p.goal}`, label: 'Investment valuation', amount: rec.p.value, at: rec.at } } :
        all.valuation ? { unreadable: { id: 'unreadable', phase: 'uncertain', label: 'Unreadable valuation intent' } } : {};
      if ((all.valuation && !rec) || (all.recovery && !all.recovery.value)) S.health = 'unreadable';
    }
    const durable = all.checkpoint;
    if (gasDev && durable.status === 'ok' && !isGasLive(durable.value.live)) {
      S.checkpoint = { status: 'invalid', value: null, verified: false, raw: durable.raw };
      emit(); return all;
    }
    const mem = S.checkpoint;
    // An unsaved in-memory checkpoint that is newer than the durable one is kept (displayed with provenance), never lost.
    if (!(mem.provenance === 'unsaved' && mem.value && (!durable.value || mem.value.verifiedAt084 > durable.value.verifiedAt084))) {
      S.checkpoint = { status: durable.status, value: durable.value, raw: durable.raw, verified: durable.status === 'ok' && !!durable.value.verifiedAt084, provenance: durable.status === 'ok' ? 'verified' : 'none' };
    }
    emit(); return all;
  }

  // ---------- the single commit function for every authoritative snapshot source ----------
  // source: boot | refresh | sync | direct | check | adoption. Returns {ok, persisted, reason?}.
  function commitAuthoritative(source, view, { ackQids = [] } = {}) {
    if (!view || !view.live || !(gasDev ? isGasLive(view.live) : Array.isArray(view.live.transactions))) return { ok: false, reason: 'invalid-view' };
    const cur = S.checkpoint.value;
    if (cur && Number(view.live.rev) < Number(cur.live.rev)) return { ok: false, reason: 'stale-view' };
    const live = strip(view.live);
    S.connectionError = null;
    const queueIds = new Set(S.queue.map(e => e.qid));
    const set = new Set([...acked()].filter(id => queueIds.has(id)));
    for (const id of ackQids) set.add(id);
    // authoritative reconciliation of creates: same identity AND same immutable intent signature
    for (const e of S.queue) {
      if (gasDev || !e.valid || e.method !== 'monoSaveLive' || set.has(e.qid)) continue;
      const row = live.transactions.find(r => r.id === e.qid);
      if (row && row.req === sha256Hex(stable(requestFields(e.entry.p)))) set.add(e.qid);
    }
    const now = clock.now();
    const stamp = gasDev ? new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : now;
    const cp = { setup: view.setup || (cur && cur.setup) || { completed: true }, live, at: stamp, verifiedAt084: now, acked084: [...set] };
    crash('before-checkpoint');
    const w = records.writeCheckpoint(cp);
    let persisted = w.ok && w.verified;
    if (w.ok && !w.verified) { // write may have landed; safe reread
      const again = records.loadAll().checkpoint; persisted = again.status === 'ok' && again.raw === JSON.stringify(cp);
    }
    S.gen++;
    if (!persisted) {
      S.checkpoint = { status: 'ok', value: cp, raw: null, verified: false, provenance: 'unsaved' };
      notice('Could not save the latest checkpoint on this device. Showing it with unsaved provenance; queued changes were kept.', 'warn');
      emit(); return { ok: true, persisted: false, acked: [...set] };
    }
    S.checkpoint = { status: 'ok', value: cp, raw: null, verified: true, provenance: 'verified' };
    crash('after-checkpoint');
    cleanupAcked([...set].filter(id => queueIds.has(id)), cp);
    if (source === 'sync' || source === 'refresh' || source === 'boot') { records.writeScalar('lastAt08', now); S.lastAt = now; }
    if (ackQids.length) { records.writeScalar('confirmedSync090', now); S.confirmedSync = now; }
    emit(); return { ok: true, persisted: true, acked: [...set] };
  }

  function cleanupAcked(ids, cp) {
    let all = true;
    for (const id of ids) {
      const entry = S.queue.find(e => e.qid === id);
      // recheck the same scoped durable entry is still the one we dispatched/reconciled (raw unchanged) before removal
      if (!entry) continue;
      const r = records.removeQueueItem(id, entry.raw); crash('after-queue-remove');
      if (!r.ok) { all = false; continue; }
      const m = records.removeMarker(id); if (!m.ok) all = false;
      if (entry) S.recent.unshift({ id, label: (entry.entry?.p?.name || familyOf(entry.method)), at: clock.now() });
    }
    S.recent = S.recent.slice(0, 20);
    S.queue = S.queue.filter(e => !ids.includes(e.qid));
    // prune acked084 to ids still backed by queue keys (best effort; failure is harmless)
    const left = new Set(records.loadAll().queue.map(e => e.qid));
    const pruned = { ...cp, acked084: (cp.acked084 || []).filter(id => left.has(id)) };
    if (!gasDev && pruned.acked084.length !== (cp.acked084 || []).length) { const w = records.writeCheckpoint(pruned); if (w.ok && w.verified) S.checkpoint.value = pruned; }
    const fresh = records.loadAll(); S.queue = fresh.queue; S.markers = fresh.markers;
    return all;
  }

  // ---------- derived state ----------
  function derived() {
    if (memo && memo.v === version) return memo;
    const base = S.checkpoint.value && S.checkpoint.value.live;
    const proj = base ? (gasDev ? { live: mapGasLive(base), applied: [], tail: [], fault: null } : projectQueue(base, S.queue, acked())) : null;
    const ops = deriveOps({ queue: S.queue, acked: acked(), holds: S.holds, markers: S.markers, archives: S.archives, active: S.active, deferred: S.deferred, directs: S.directs, recovery: S.recovery });
    const summary = summarize({ ops, active: S.active, health: S.health, checkpoint: S.checkpoint, now: clock.now(), error: gasDev ? S.connectionError : null, lastVerifiedAt: S.checkpoint.value?.verifiedAt084, smart: !!S.prefs?.smart });
    memo = { v: version, proj, ops, summary };
    return memo;
  }

  // ---------- boot ----------
  async function boot() {
    if (!gasDev) return bootUnderLock();
    const r = await locks.run(LOCK_ADMISSION, () => bootUnderLock());
    if (r.acquired) return r.value;
    reload();
    S.boot = S.checkpoint.verified ? { phase: 'ready', error: 'storage-lock' } : { phase: 'failed', error: 'storage-lock', retry: true };
    emit(); return S.boot;
  }

  async function bootUnderLock() {
    S.boot = { phase: 'loading', error: null }; emit();
    const all = reload();
    if (S.health === 'unreadable') { S.boot = { phase: 'failed', error: 'storage-unreadable', retry: true }; emit(); return S.boot; }
    const cached = S.checkpoint.status === 'ok';
    if (cached) { S.boot = { phase: 'cache', error: null }; emit(); }
    const fresh = cached && !S.queue.length && clock.now() - S.checkpoint.value.verifiedAt084 < FRESH_MS;
    S.caps = await adapter.capabilities();
    if (fresh) { S.boot = { phase: 'ready', error: null }; emit(); return S.boot; }
    const res = await adapter.call('monoBoot083', {}, { owner: 'boot' });
    if (res.kind === 'response' && res.value && res.value.live) {
      const c = commitAuthoritative('boot', { setup: res.value.setup, live: res.value.live });
      S.boot = c.ok ? { phase: 'ready', error: null } : (cached ? { phase: 'ready', error: 'stale-boot' } : { phase: 'failed', error: c.reason, retry: true });
    } else S.boot = cached ? { phase: 'ready', error: 'offline-cache' } : { phase: 'failed', error: res.kind, retry: true };
    if (cached && S.boot.error) {
      if (gasDev) S.connectionError = 'Could not verify the latest data with Sheets.';
      notice('Could not reach Sheets. Showing the saved copy from this device.', 'warn');
    }
    emit(); return S.boot;
  }

  // ---------- local preflight (display only; the server stays authoritative) ----------
  function preflight(d, { replacing } = {}) {
    const errors = {}; const live = derived().proj?.live || S.checkpoint.value?.live;
    if (!live) return { boot: 'No data loaded yet' };
    const amt = Number(d.idr);
    if (!Number.isInteger(amt) || amt <= 0) errors.amount = 'Enter a whole number above zero';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') || Number.isNaN(Date.parse(d.date))) errors.date = 'Choose a valid date';
    else if (live.closedPeriods.includes(periodOf(d.date))) errors.date = `Period ${periodOf(d.date)} is closed`;
    if (!live.wallets.find(w => w.id === d.account && !w.archived)) errors.account = 'Choose an account';
    if (['EXPENSE', 'INCOME'].includes(d.type) && !d.category) errors.category = 'Choose a category';
    if (d.type === 'TRANSFER' && (!d.to || d.to === d.account)) errors.to = 'Choose a different destination';
    if (d.type?.startsWith('POCKET') && !d.pocket) errors.pocket = 'Choose a pocket';
    if (d.type === 'INVEST' && !d.investment) errors.investment = 'Choose an investment';
    if (d.type === 'CARD_PAYMENT' && !d.to) errors.to = 'Choose a card';
    if (d.type === 'BILL_PAYMENT' && !d.bill) errors.bill = 'Choose a bill';
    return errors;
  }

  const newQid = () => newRequestId(rand);
  const txFields = d => ({ type: d.type, date: d.date, name: (d.name || '').trim(), account: d.account, to: d.to || '', category: d.category || '', contexts: [...(d.contexts || [])], project: d.project || '', pocket: d.pocket || '', investment: d.investment || '', bill: d.bill || '', idr: Number(d.idr), foreign: d.foreign || null, flags: d.flags || {} });

  function persistQueueItem(entry) {
    const w = records.writeQueueItem(entry);
    if (!w.ok) return { ok: false, reason: w.error === 'quota' ? 'quota' : 'storage' };
    if (!w.verified) {
      if (!gasDev) records.removeQueueItem(entry.qid);
      else reload();
      return { ok: false, reason: 'verify' };
    }
    crash('after-queue-write');
    reload();
    return { ok: true };
  }

  // ---------- commands: creates ----------
  const blockedDev = () => ({ ok: false, reason: 'dev-scope', message: 'This operation remains disabled in the Apps Script DEV build.' });
  async function saveGasCreate(draft) {
    const r = await locks.run(LOCK_ADMISSION, () => {
      reload();
      if (S.health !== 'ok' || !S.checkpoint.verified || S.active || S.recovery || S.valuation) {
        return { ok: false, reason: 'blocked', message: 'Check unresolved changes and storage before saving.' };
      }
      const live = derived().proj.live;
      const at = clock.now();
      const p = gasCreate(draft, live, newQid(), at);
      if (!p || !/^\d{4}-\d{2}-\d{2}$/.test(p.date) || !Number.isFinite(Date.parse(p.date)) || p.date > clock.today() || live.closedPeriods.includes(periodOf(p.date))) {
        return { ok: false, reason: 'validation', message: 'Check transaction date, amount and linked records.' };
      }
      if (['EXPENSE', 'BILL', 'INCOME'].includes(p.type) && !live.categories.some(c =>
        c.id === p.category && !c.archived && c.type === (p.type === 'INCOME' ? 'INCOME' : 'EXPENSE') && (c.project || '') === p.project)) {
        return { ok: false, reason: 'validation', message: 'Choose an eligible category in the selected workspace.' };
      }
      const saved = persistQueueItem({ qid: p.id, method: 'monoSaveLive', p, at });
      return saved.ok ? { ok: true, id: p.id, route: 'queue' } : {
        ok: false, reason: 'storage', message: 'Could not verify local persistence. Check Sync Center before entering the same transaction again.',
      };
    });
    return r.acquired ? r.value : { ok: false, reason: 'lock', message: 'Storage coordination is unavailable or another tab is busy.' };
  }
  async function createTransaction(draft) {
    if (gasDev) return saveGasCreate(draft);
    if (S.health === 'unreadable') return { ok: false, reason: 'storage', message: 'Storage is unreadable. Nothing was saved.' };
    const errors = preflight(draft); if (Object.keys(errors).length) return { ok: false, reason: 'validation', errors };
    if (DIRECT_CREATE_TYPES.has(draft.type)) return directCreate(draft);
    const id = newQid(); const at = clock.now();
    const p = { id, ...txFields(draft), recordedAt: at };
    const r = persistQueueItem({ qid: id, method: 'monoSaveLive', at, p });
    if (!r.ok) return { ok: false, reason: r.reason, message: r.reason === 'quota' ? 'This device has no space left. The input was kept; nothing was saved.' : 'Could not save on this device. The input was kept.' };
    return { ok: true, id, route: 'queue' };
  }

  function targetBusy(id) { return S.queue.some(e => e.entry?.p?.id === id && e.method !== 'monoSaveLive') || S.queue.some(e => e.qid === id); }
  async function editTransaction(id, desired) {
    reload();
    const base = S.checkpoint.value?.live.transactions.find(r => r.id === id);
    if (!base) return { ok: false, reason: 'not-confirmed', message: 'This transaction is not confirmed in Sheets yet. Undo it, then enter it again.' };
    if (targetBusy(id)) return { ok: false, reason: 'pending-change', message: 'Another change to this transaction is still pending.' };
    const cand = { ...base, ...desired };
    const errors = preflight({ ...cand }); if (Object.keys(errors).length) return { ok: false, reason: 'validation', errors };
    if (S.checkpoint.value.live.closedPeriods.includes(periodOf(base.date))) return { ok: false, reason: 'closed', message: 'This period is closed. Only the note can change.' };
    const qid = newQid(); const at = clock.now();
    const d = { date: cand.date, idr: Number(cand.idr), account: cand.account, to: cand.to || '', pocket: cand.pocket || '', investment: cand.investment || '', bill: cand.bill || '', project: cand.project || '' };
    return finishQueued({ qid, method: 'monoEditOrdinary083', at, p: { id, expected: ordSig(base), desired: d, recordedAt: at, recovery086: true } });
  }
  async function voidTransaction(id) {
    reload();
    const base = S.checkpoint.value?.live.transactions.find(r => r.id === id);
    if (!base) return { ok: false, reason: 'not-confirmed', message: 'This transaction is not confirmed in Sheets yet. Undo it instead.' };
    if (targetBusy(id)) return { ok: false, reason: 'pending-change', message: 'Another change to this transaction is still pending.' };
    const qid = newQid(); const at = clock.now();
    return finishQueued({ qid, method: 'monoEditOrdinary083', at, p: { id, expected: ordSig(base), desired: { void: true }, recordedAt: at, recovery086: true } });
  }
  async function editMeta(id, desired) {
    reload();
    const base = S.checkpoint.value?.live.transactions.find(r => r.id === id);
    if (!base) return { ok: false, reason: 'not-confirmed' };
    if (targetBusy(id)) return { ok: false, reason: 'pending-change', message: 'Another change to this transaction is still pending.' };
    const closed = S.checkpoint.value.live.closedPeriods.includes(periodOf(base.date));
    if (closed && (desired.category !== undefined && desired.category !== base.category || desired.contexts !== undefined && stable([...desired.contexts].sort()) !== stable([...(base.contexts || [])].sort()))) return { ok: false, reason: 'closed', message: 'Closed period: only the note can change.' };
    const qid = newQid(); const at = clock.now();
    return finishQueued({ qid, method: 'monoEditTxMeta081', at, p: { id, expected: metaSig(base), desired: { name: desired.name ?? base.name, category: desired.category ?? base.category, contexts: desired.contexts ?? base.contexts }, recordedAt: at } });
  }
  function finishQueued(entry) { const r = persistQueueItem(entry); return r.ok ? { ok: true, id: entry.qid, route: 'queue' } : { ok: false, reason: r.reason, message: 'Could not save on this device. Nothing was changed.' }; }
  function queueConfig(method, p) { return finishQueued({ qid: newQid(), method, at: clock.now(), p }); }
  const config = {
    budget: p => queueConfig('monoBudget083', p),
    context: p => queueConfig('monoContext06', { id: p.id || `ctx_${newQid().slice(2, 10)}`, ...p }),
    category: p => queueConfig('monoCategory071', { id: p.id || `cat_${newQid().slice(2, 10)}`, ...p }),
    addWallet: p => queueConfig('monoAddMaster', { id: p.id || `w_${newQid().slice(2, 10)}`, ...p }),
    editWallet: p => queueConfig('monoEditLiveMaster', p),
    editPocket: p => queueConfig('monoEditPocket081', p),
    groupTargets: targets => queueConfig('monoConfigLive', { targets }),
    projectPlan: p => queueConfig('monoProjectPlan083', p),
  };

  // ---------- direct protected create (linked settlements): intent persisted before dispatch ----------
  async function directCreate(draft) {
    if (S.recovery) return { ok: false, reason: 'recovery-pending', message: 'Another direct request is unresolved. Resolve it first.' };
    const id = newQid(); const at = clock.now();
    const tx = { id, ...txFields(draft), recordedAt: at };
    const label = tx.name || (tx.type === 'CARD_PAYMENT' ? 'Card settlement' : 'Bill payment');
    const w = records.writeRecovery({ id, kind: 'create', tx, label }, at);
    if (!w.ok || !w.verified) { records.removeRecovery(); return { ok: false, reason: 'storage', message: 'Could not save the request on this device before sending. Nothing was sent.' }; }
    reload();
    const adm = await locks.run(LOCK_ADMISSION, async () => true);
    if (!adm.acquired) { records.removeRecovery(); reload(); return { ok: false, reason: 'lock-' + adm.reason, message: 'Coordination unavailable. Nothing was sent.' }; }
    return runDirectCreate(id);
  }
  async function runDirectCreate(id) {
    const rec = S.recovery?.value; if (!rec || rec.id !== id) return { ok: false, reason: 'no-intent' };
    const token = `direct:${id}`;
    S.active = { kind: 'direct', opIds: [], phase: 'awaiting', soft: false, token, startedAt: clock.now() }; emit();
    const res = await adapter.call('monoSaveRecovery086', { id, kind: 'create', tx: rec.tx }, { owner: token, opIds: [id] });
    S.active = null;
    if (res.kind === 'response') {
      const v = res.value;
      if (v.ok && v.receipt?.id === id && v.receipt.state === 'ACK' && v.view?.live?.transactions?.some(r => r.id === id)) {
        const c = commitAuthoritative('direct', v.view);
        if (c.persisted) { records.removeRecovery(); S.recent.unshift({ id, label: rec.label, at: clock.now() }); reload(); return { ok: true, id, confirmed: true }; }
        return { ok: true, id, confirmed: false, reason: 'checkpoint-unsaved' };
      }
      if (v.ok === false && v.receipt?.state === 'STOP') {
        const a = records.writeArchive(id, { kind: 'direct', method: 'monoSaveRecovery086', p: rec.tx, label: rec.label, at: clock.now(), receipt: { state: 'STOP', error: v.error }, reason: 'rejected' });
        if (a.ok && a.verified) { records.removeRecovery(); reload(); return { ok: false, reason: 'rejected', message: v.error, draft: rec.tx }; }
        notice('Rejection could not be archived on this device. The request was kept.', 'warn'); reload(); return { ok: false, reason: 'archive-failed' };
      }
    }
    notice('The outcome of a direct request is uncertain. It was kept on this device.', 'warn'); emit();
    return { ok: false, reason: 'uncertain', id, message: 'Outcome uncertain. It may already be recorded.' };
  }

  // ---------- sync orchestration ----------
  function pickPrefix() {
    const ac = acked(); const items = [];
    for (const e of S.queue) {
      if (ac.has(e.qid)) continue;
      if (!e.valid || S.holds[e.qid]) break;
      if (gasDev && !gasSupportedQueue(e)) break;
      const marked = Object.prototype.hasOwnProperty.call(S.markers, e.qid);
      if (gasDev && marked) break;
      if (marked && !(TERMINAL[e.method] || {}).retrySameId) break;     // uncertain non-create: no generic replay
      items.push(e); if (items.length === 6) break;
    }
    return items;
  }

  async function syncNow(options = {}) {
    if (!gasDev) return syncUnderLock(options);
    let r;
    try { r = await locks.run(LOCK_ADMISSION, () => syncUnderLock(options)); }
    catch {
      S.active = null;
      S.connectionError = 'Could not finish this sync. Pending work and dispatch evidence were kept.';
      reload();
      return { ok: false, reason: 'uncertain', message: S.connectionError };
    }
    return r.acquired ? r.value : { ok: false, reason: 'lock', message: 'Storage coordination is unavailable or another tab is busy.' };
  }

  async function syncUnderLock({ source = 'manual' } = {}) {
    if (S.active) return { ok: false, reason: 'already-running' };
    if (S.health === 'unreadable') return { ok: false, reason: 'storage' };
    if (!['ready', 'cache'].includes(S.boot.phase)) return { ok: false, reason: 'boot' };
    const token = `sync:${++version}`;
    S.active = { kind: 'prepare', opIds: [], phase: 'preparing', soft: false, token, startedAt: clock.now() }; emit();
    let plan;
    try {
      const adm = gasDev ? { acquired: true, value: await prepare(token, source === 'refresh') } : await locks.run(LOCK_ADMISSION, () => prepare(token));
      if (!adm.acquired) { S.active = null; notice(adm.reason === 'busy' ? 'Another tab is syncing. Nothing was sent.' : 'Browser coordination is unavailable. Nothing was sent.', 'warn'); emit(); return { ok: false, reason: `lock-${adm.reason}` }; }
      plan = adm.value;
    } catch (e) { S.active = null; emit(); throw e; }
    if (plan.blocked) { S.active = null; emit(); return { ok: false, reason: plan.blocked }; }
    return dispatch(plan, source);
  }

  async function prepare(token, refreshOnly = false) {
    reload();
    if (S.health === 'unreadable') return { blocked: 'storage' };
    const caps = S.caps || (S.caps = await adapter.capabilities());
    if (S.recovery || S.valuation || refreshOnly) { S.active = { kind: 'refresh', opIds: [], phase: 'preparing', soft: false, token, startedAt: clock.now() }; return { kind: 'refresh', token, note: 'recovery-pending' }; }
    const items = pickPrefix();
    if (!items.length) { S.active = { kind: 'refresh', opIds: [], phase: 'preparing', soft: false, token, startedAt: clock.now() }; return { kind: 'refresh', token }; }
    const needs86 = items.some(e => e.entry.p.recovery086);
    if (needs86 && caps.recovery < 86) return { blocked: 'needs-recovery-86' };
    S.active = { kind: 'sync', opIds: items.map(i => i.qid), phase: 'preparing', soft: false, token, startedAt: clock.now() }; emit();
    for (const e of items) {   // persist + read back dispatch evidence BEFORE any RPC; stop everything if one cannot be proven
      const m = records.writeMarker(e.qid);
      crash('after-marker');
      if (!m.ok || !m.verified) { notice('Could not record dispatch evidence on this device. Nothing was sent.', 'warn'); reload(); return { blocked: 'storage-admission' }; }
    }
    reload();
    const payloadItems = items.map(e => ({ qid: e.qid, method: e.method, p: e.entry.p, at: e.at }));
    let method = (gasDev ? needs86 : caps.recovery >= 86) ? 'monoSyncRecovery086' : 'monoSync082'; let smart = null;
    const cp = S.checkpoint.value;
    if (!gasDev && S.prefs.smart && caps.recovery >= 86 && cp) { method = 'monoSyncSmart090'; smart = { len: cp.live.transactions.length, hash: sha256Hex(JSON.stringify(cp.live.transactions)) }; }
    S.active.phase = 'awaiting';
    return { kind: 'sync', token, items, payload: { items: payloadItems, ...(smart ? { smart } : {}) }, method, smart };
  }

  async function dispatch(plan, source) {
    emit();
    if (plan.kind === 'refresh') {
      const res = await adapter.call('monoBoot083', {}, { owner: plan.token, opIds: [], base: S.gen });
      S.active = null;
      if (res.kind === 'response' && res.value.live) { const c = commitAuthoritative('refresh', { setup: res.value.setup, live: res.value.live }); emit(); return { ok: c.ok, kind: 'refresh', persisted: c.persisted }; }
      if (gasDev) S.connectionError = 'Could not verify the latest data with Sheets.';
      notice(res.kind === 'deadline' ? 'The refresh did not respond. Nothing was changed.' : 'Could not refresh from Sheets.', 'warn'); emit();
      return { ok: false, kind: 'refresh', reason: res.kind };
    }
    const baseGen = S.gen;
    const res = await adapter.call(plan.method, plan.payload, { owner: plan.token, opIds: plan.items.map(i => i.qid), base: baseGen });
    return onQueueResponse(plan, res);
  }

  async function onQueueResponse(plan, res) {
    const finishNo = (reason, text) => { S.active = null; if (text) notice(text, 'warn'); reload(); return { ok: false, reason }; };
    if (res.kind === 'transport-error') return finishNo('transport', 'Connection failed. Requests that may have been sent are marked uncertain.');
    if (res.kind === 'deadline') return finishNo('deadline', 'No response. Requests that may have been sent are marked uncertain; nothing was cancelled.');
    if (res.kind === 'malformed') return finishNo('malformed', 'The response was not valid. Outcomes are uncertain; nothing was cleared.');
    const v = res.value;
    if (v.ok === false) return finishNo('server-error', `Sheets refused the whole request: ${v.error}. Outcomes are uncertain.`);
    if (v.busy) { for (const i of plan.items) S.deferred.add(i.qid); S.active = null; notice('Sheets was busy and processed nothing. The same requests will be retried.', 'info'); reload(); return { ok: false, reason: 'busy' }; }
    for (const i of plan.items) S.deferred.delete(i.qid);
    // resolve the authoritative view (compact → rebuild; stale or inconsistent → bounded boot)
    let view = v.view; const cp = S.checkpoint.value;
    if (view.mode === 'compact') {
      const rows = cp && cp.live.transactions;
      const ok = rows && plan.smart && view.base.len === plan.smart.len && view.base.hash === plan.smart.hash && sha256Hex(JSON.stringify(rows.slice(0, view.base.len))) === view.base.hash;
      view = ok ? { setup: view.setup, live: { ...view.live, transactions: rows.slice(0, view.base.len).concat(view.rows) } } : null;
    }
    const ackedCreateMissing = view && plan.items.some(i => i.method === 'monoSaveLive' && v.acks.some(a => a.qid === i.qid) && !view.live.transactions.some(r => r.id === i.qid));
    const stale = view && ((cp && Number(view.live.rev) < Number(cp.live.rev)) || ackedCreateMissing);
    if (!view || stale) {
      const fb = await adapter.call('monoBoot083', {}, { owner: plan.token, opIds: [] });
      if (fb.kind !== 'response' || !fb.value.live) return finishNo('no-authoritative-view', 'Sheets answered but the snapshot could not be verified. Outcomes stay uncertain.');
      view = { setup: fb.value.setup, live: fb.value.live };
    }
    const ackQids = v.acks.map(a => a.qid);
    // items after the first failed one were not attempted by the server in this response; they keep their evidence but are not "uncertain"
    const failedIdx = v.failed ? plan.items.findIndex(i => i.qid === v.failed.qid) : -1;
    if (failedIdx >= 0) for (const i of plan.items.slice(failedIdx + 1)) S.deferred.add(i.qid);
    const c = commitAuthoritative('sync', view, { ackQids });
    if (!c.ok) return finishNo('commit-refused', 'The returned snapshot was not accepted.');
    if (!c.persisted) { S.active = null; emit(); return { ok: true, partial: true, acked: ackQids, persisted: false }; }
    let outcome = { ok: true, acked: ackQids, persisted: true };
    if (v.failed) {
      const item = plan.items.find(i => i.qid === v.failed.qid);
      if (v.failed.stop && item) { const a = archiveRejected(item, { state: 'STOP', error: v.failed.error, code: v.failed.code }, 'rejected'); outcome = { ...outcome, rejected: v.failed.qid, archived: a }; }
      else { notice(`Request ${v.failed.qid.slice(0, 8)}… failed without a server fence (${v.failed.error}). Outcome is uncertain.`, 'warn'); outcome = { ...outcome, uncertain: v.failed.qid }; }
    }
    S.active = null; reload(); return outcome;
  }

  function dependentsOf(entry) {
    return S.queue.filter(e => e.qid !== entry.qid && e.at >= entry.at && e.entry?.p?.id === entry.qid && e.method !== 'monoSaveLive');
  }
  function archiveRejected(entry, receipt, reason) {
    const id = entry.qid; const e = S.queue.find(x => x.qid === id) || entry;
    const p = e.entry?.p ?? e.p;
    const rec = { kind: 'queued', method: e.method, p, label: p?.name || familyOf(e.method), at: clock.now(), receipt, reason };
    const a = records.writeArchive(id, rec);
    if (!a.ok || !a.verified) { notice('The rejection could not be archived on this device, so the request was kept.', 'warn'); return false; }
    crash('after-archive');
    for (const d of dependentsOf({ qid: id, at: e.at })) { const h = records.writeHold(d.qid, { blockedBy: id, cause: 'rejected-dependency', at: clock.now() }); if (!h.ok || !h.verified) { notice('A dependency hold could not be saved, so the rejected request was kept.', 'warn'); return false; } }
    records.removeQueueItem(id); records.removeMarker(id);
    return true;
  }

  async function refresh() { return syncNow({ source: 'refresh' }); }

  // ---------- recovery commands ----------
  function findOp(id) { return derived().ops.find(o => o.id === id); }
  function laterDependents(id) { return S.queue.filter(e => e.entry?.p?.id === id && e.qid !== id); }

  // Local undo: only for unsent work with no dispatch evidence; unsent non-create included. Server fence for marked creates.
  async function cancelOp(id) {
    reload();
    const e = S.queue.find(x => x.qid === id);
    if (!e) return { ok: false, reason: 'not-found' };
    if (S.active && S.active.opIds.includes(id)) return { ok: false, reason: 'in-flight', message: 'It is being sent right now.' };
    if (acked().has(id)) return { ok: false, reason: 'confirmed', message: 'Already confirmed by Sheets.' };
    if (laterDependents(id).length) return { ok: false, reason: 'has-dependents', message: 'Later changes depend on this one. Undo them first.' };
    const marked = Object.prototype.hasOwnProperty.call(S.markers, id);
    // A held dependent whose target create was fenced by a server STOP can never have been applied: provably safe to drop locally.
    const heldByStop = !!S.holds[id] && S.archives[S.holds[id].value?.blockedBy]?.value?.receipt?.state === 'STOP';
    if (!marked || heldByStop) { const r = records.removeQueueItem(id); if (!r.ok) return { ok: false, reason: 'storage' }; records.removeMarker(id); records.removeHold(id); reload(); return { ok: true, mode: 'local' }; }
    if (e.method === 'monoSaveLive' || (e.method === 'monoEditOrdinary083' && S.holds[id])) {
      const res = await adapter.call('monoCheckQueueRecovery086', { item: { qid: id, method: e.method, p: e.entry.p }, held: !!S.holds[id] }, { opIds: [id] });
      if (res.kind !== 'response') { notice('Could not reach Sheets to cancel. Nothing was changed.', 'warn'); return { ok: false, reason: res.kind }; }
      const st = res.value.state;
      if (st === 'cancelled') { const ok = archiveRejected(e, { state: 'STOP', error: 'Cancelled by you before posting' }, 'user-cancel'); reload(); return ok ? { ok: true, mode: 'fenced' } : { ok: false, reason: 'archive-failed' }; }
      if (st === 'committed') { commitAuthoritative('check', res.value.view, { ackQids: [id] }); reload(); return { ok: false, reason: 'already-committed', message: 'It was already recorded in Sheets.' }; }
      return { ok: false, reason: 'uncertain', message: 'Sheets could not prove it is safe to cancel.' };
    }
    return { ok: false, reason: 'uncertain-noncreate', message: 'A request may already have been sent and Sheets has no safe cancel for this kind of change. Export or reconcile instead.' };
  }

  async function checkOutcome(id) {
    reload();
    if (S.recovery?.value?.id === id) {
      const rec = S.recovery.value;
      const res = await adapter.call('monoCheckTxRecovery085', { p: { id } }, { opIds: [id] });
      if (res.kind !== 'response') return { ok: false, reason: res.kind };
      if (res.value.state === 'committed') { const c = commitAuthoritative('check', res.value.view); if (c.persisted) { records.removeRecovery(); S.recent.unshift({ id, label: rec.label, at: clock.now() }); } reload(); return { ok: true, state: 'committed' }; }
      return { ok: true, state: res.value.state, note: 'Not found. This is not proof it was cancelled. Retry the same request or cancel it explicitly.' };
    }
    const e = S.queue.find(x => x.qid === id);
    if (!e) return { ok: false, reason: 'not-found' };
    if (!(TERMINAL[e.method] || {}).check) return { ok: false, reason: 'unsupported', message: 'Sheets has no per-request check for this kind of change.' };
    const res = await adapter.call('monoCheckQueueRecovery086', { item: { qid: id, method: e.method, p: e.entry.p }, held: !!S.holds[id] }, { opIds: [id] });
    if (res.kind !== 'response') return { ok: false, reason: res.kind };
    const st = res.value.state;
    if (st === 'committed') { commitAuthoritative('check', res.value.view, { ackQids: [id] }); reload(); return { ok: true, state: 'committed' }; }
    if (st === 'cancelled') { archiveRejected(e, { state: 'STOP', error: 'Sheets fenced this request before posting' }, 'rejected'); reload(); return { ok: true, state: 'cancelled' }; }
    return { ok: true, state: 'uncertain' };
  }

  async function cancelDirect(id) {
    const rec = S.recovery?.value; if (!rec || rec.id !== id) return { ok: false, reason: 'no-intent' };
    const res = await adapter.call('monoCheckTxRecovery085', { p: { id }, cancel: true }, { opIds: [id] });
    if (res.kind !== 'response') return { ok: false, reason: res.kind };
    if (res.value.state === 'committed') { commitAuthoritative('check', res.value.view); records.removeRecovery(); reload(); return { ok: false, reason: 'already-committed' }; }
    const a = records.writeArchive(id, { kind: 'direct', method: 'monoSaveRecovery086', p: rec.tx, label: rec.label, at: clock.now(), receipt: { state: 'STOP', error: 'Cancelled by you before posting' }, reason: 'user-cancel' });
    if (a.ok && a.verified) { records.removeRecovery(); reload(); return { ok: true }; }
    return { ok: false, reason: 'archive-failed' };
  }
  async function retryDirect(id) { return runDirectCreate(id); }

  function dismissArchive(id) { const r = records.removeArchive(id); reload(); return r.ok ? { ok: true } : { ok: false, reason: 'storage' }; }   // acts on the archive only
  function reopenDraft(id) { const a = S.archives[id]?.value; if (!a || a.kind !== 'direct') return { ok: false, reason: 'not-eligible' }; return { ok: true, draft: a.p }; }

  // Explicit authoritative reconciliation for unsupported terminal cases (budget): compare effect with a fresh snapshot.
  async function reconcileOp(id) {
    const e = S.queue.find(x => x.qid === id); if (!e) return { ok: false, reason: 'not-found' };
    const res = await adapter.call('monoBoot083', {}, { opIds: [] });
    if (res.kind !== 'response') return { ok: false, reason: res.kind };
    const live = res.value.live; let proven = false;
    if (e.method === 'monoBudget083') { const p = e.entry.p; const b = live.budgets.find(x => x.category === p.category && x.period === (p.period || 'DEFAULT')); proven = p.remove ? !!b?.removed : !!b && !b.removed && Number(b.value) === Number(p.value) && (b.mode || 'amount') === (p.mode || 'amount'); }
    const c = commitAuthoritative('check', { setup: res.value.setup, live }, { ackQids: proven ? [id] : [] });
    reload(); return { ok: true, proven, persisted: c.persisted };
  }

  // ---------- direct generic operations (valuation, starting point, project) ----------
  // Visual ownership (editor) is separate from the conflict gate. A lost response never leaves the app locked: the editor is
  // released at the soft deadline, the typed uncertainty stays and gates only conflicting writes until reconciled.
  async function runDirect({ family, method, key, label, amount, payload, verify }) {
    if (!['ready', 'cache'].includes(S.boot.phase)) return { ok: false, reason: 'boot' };
    if (Object.values(S.directs).some(d => d.key === key && d.phase === 'uncertain')) return { ok: false, reason: 'conflict', message: 'An earlier request for this item is unresolved. Reconcile it first.' };
    if (Object.values(S.directs).some(d => d.key === key && d.phase === 'awaiting')) return { ok: false, reason: 'busy' };
    if (S.recovery) return { ok: false, reason: 'recovery-pending', message: 'Resolve the unresolved direct request first.' };
    const adm = await locks.run(LOCK_ADMISSION, async () => true);
    if (!adm.acquired) return { ok: false, reason: `lock-${adm.reason}`, message: 'Coordination unavailable. Nothing was sent.' };
    const id = payload.id || newQid(); const token = `direct:${id}`;
    const d = { id, family, method, key, label, amount, payload: { ...payload, id }, verify, phase: 'awaiting', soft: false, token, at: clock.now() };
    S.directs[id] = d; emit();
    const res = await adapter.call(method, d.payload, { owner: token, opIds: [id], base: S.gen });
    if (res.kind === 'response') {
      const v = res.value;
      if (v.ok === false) { d.phase = 'rejected'; d.note = v.error; emit(); setTimeout0(() => { delete S.directs[id]; emit(); }); return { ok: false, reason: 'rejected', message: v.error, code: v.code }; }
      if (v.ok && v.view && verify(v.view.live)) {
        const c = commitAuthoritative('direct', v.view); d.phase = 'confirmed'; delete S.directs[id]; S.recent.unshift({ id, label, at: clock.now() }); emit();
        return { ok: true, id, persisted: c.persisted };
      }
    }
    d.phase = 'uncertain'; d.note = res.kind === 'response' ? 'Response did not match the request' : (res.kind === 'deadline' ? 'No response' : 'Connection failed'); d.soft = false;
    notice(`${label}: outcome uncertain. You can keep using MONO; conflicting changes to the same item are paused.`, 'warn'); emit();
    return { ok: false, reason: 'uncertain', id };
  }
  const setTimeout0 = fn => clock.setTimeout(fn, 4000);

  async function reconcileDirect(id) {
    const d = S.directs[id]; if (!d) return { ok: false, reason: 'not-found' };
    const res = await adapter.call('monoBoot083', {}, { opIds: [] });
    if (res.kind !== 'response') return { ok: false, reason: res.kind };
    const present = d.verify(res.value.live);
    const c = commitAuthoritative('check', { setup: res.value.setup, live: res.value.live });
    if (present) { delete S.directs[id]; S.recent.unshift({ id, label: d.label, at: clock.now() }); emit(); return { ok: true, state: 'committed', persisted: c.persisted }; }
    return { ok: true, state: 'not-observed', note: 'Not seen in Sheets. A missing read is not proof it was cancelled.' };
  }
  async function retryDirectOp(id) {
    const d = S.directs[id]; if (!d) return { ok: false, reason: 'not-found' };
    const r = await reconcileDirect(id); if (r.state === 'committed') return { ok: true, state: 'committed' };
    delete S.directs[id];
    return runDirect({ family: d.family, method: d.method, key: d.key, label: d.label, amount: d.amount, payload: d.payload, verify: d.verify });   // same identity, same payload
  }
  const valuation = ({ investment, value, at }) => runDirect({ family: 'Valuation', method: 'monoValuationLive', key: `valuation:${investment}`, label: 'Investment valuation', amount: value, payload: { id: newQid(), investment, value: Number(value), at }, verify: live => live.investments.find(i => i.id === investment)?.valuations.some(v => v.at === at && v.value === Number(value)) });
  function startingPoint({ account, newBalance }) {
    const expected = bal(S.checkpoint.value.live, account); // the authoritative balance the server compares against
    return runDirect({ family: 'Starting point', method: 'monoStarting07', key: `starting:${account}`, label: 'Starting point', amount: newBalance, payload: { id: newQid(), account, expected, newBalance: Number(newBalance) }, verify: l => bal(l, account) === Number(newBalance) });
  }
  const saveProject = patch => { const pr = S.checkpoint.value.live.projects.find(p => p.id === patch.id); return runDirect({ family: 'Project', method: 'monoSaveProject', key: `project:${patch.id}`, label: 'Project settings', payload: { ...patch, revision: pr.revision }, verify: l => l.projects.find(p => p.id === patch.id)?.revision === pr.revision + 1 }); };
  function bal(live, account) { return balances(live, live.transactions).wallets[account]; }

  function setPref(patch) { const r = records.writePrefs(patch); reload(); return r; }

  async function gasEdit(method, id, draft = {}) {
    if (method !== 'meta') {
      reload();
      const base = S.checkpoint.value?.live.transactions.find(t => t.id === id);
      const card = derived().proj?.live.wallets.some(w => w.id === draft.account && w.type === 'CARD');
      if (base && (!gasOrdinary(base) || card || draft.pocket)) return devProtected.send(id, draft, method === 'void');
    }
    const lock = await locks.run(LOCK_ADMISSION, () => {
      reload();
      if (S.active || S.health !== 'ok' || !S.checkpoint.verified || S.recovery || S.valuation || targetBusy(id)) return blockedDev();
      const base = S.checkpoint.value.live.transactions.find(t => t.id === id);
      if (!base) return { ok: false, reason: 'not-confirmed', message: 'This transaction is missing from the verified checkpoint.' };
      const at = clock.now();
      const qid = newQid();
      let p;
      if (method === 'meta') {
        p = { id, name: String(draft.name || '').trim(), category: draft.category, tags: draft.contexts, expected: gasMetaSignature(base) };
        if (!p.name || !Array.isArray(p.tags)) return { ok: false, reason: 'validation', message: 'Choose valid note and category details.' };
        return finishQueued({ method: 'monoEditTxMeta081', p, at, qid });
      }
      const live = derived().proj.live;
      const next = method === 'void' ? { ...base } : gasCreate(draft, live, id, at);
      if (!gasOrdinary(base) || !gasOrdinary(next) || live.wallets.some(w => w.id === next.account && w.type === 'CARD')) {
        return { ok: false, reason: 'dev-scope', message: 'Linked financial corrections require their online recovery path, which is still gated in DEV.' };
      }
      if (live.closedPeriods.includes(base.period) || live.closedPeriods.includes(periodOf(next.date))) {
        return { ok: false, reason: 'closed', message: 'The original or destination period is closed.' };
      }
      p = { id, expected: gasOrdinarySignature(base), next: { ...next, recordedAt: base.recordedAt || base.createdAt },
        void: method === 'void', recovery086: true };
      return finishQueued({ method: 'monoEditOrdinary083', p, at, qid });
    });
    return lock.acquired ? lock.value : { ok: false, reason: 'lock', message: 'Another tab or storage coordination prevented this edit.' };
  }
  async function gasBudget(change) {
    const lock = await locks.run(LOCK_ADMISSION, () => {
      reload();
      if (S.active || S.health !== 'ok' || !S.checkpoint.verified || S.recovery || S.valuation ||
          S.queue.some(e => e.method === 'monoBudget083' && e.entry?.p?.category === change.category && e.entry?.p?.period === change.period)) return blockedDev();
      const live = derived().proj.live;
      if (live.closedPeriods.includes(change.period) || !live.categories.some(c => c.id === change.category && c.scope === 'PERSONAL' && c.type === 'EXPENSE' && !c.archived)) {
        return { ok: false, reason: 'validation', message: 'Choose an active personal category and an open budget period.' };
      }
      const old = live.budgets.find(b => b.category === change.category && b.period === change.period);
      const p = { ...change, mode: change.remove ? 'remove' : change.mode, expected: old ? JSON.stringify([old.mode, old.value]) : '' };
      return finishQueued({ method: 'monoBudget083', qid: newQid(), at: clock.now(), p });
    });
    return lock.acquired ? lock.value : { ok: false, reason: 'lock', message: 'Another tab or storage coordination prevented saving this budget.' };
  }

  async function gasQueueOutcome(id, action) {
    const lock = await locks.run(LOCK_ADMISSION, async () => {
      reload();
      if (S.active || S.health !== 'ok' || !S.checkpoint.value?.setup || S.valuation || S.recovery) return blockedDev();
      const e = S.queue.find(x => x.qid === id);
      if (!e || !gasSupportedQueue(e) || acked().has(id) || S.holds[id] || laterDependents(id).length) return blockedDev();
      if (e.method !== 'monoSaveLive' && action === 'cancel' && !Object.hasOwn(S.markers, id)) {
        const r = records.removeQueueItem(id, e.raw); reload();
        return { ok: r.ok, message: r.ok ? 'Unsent change removed from this device.' : 'Could not verify local removal.' };
      }
      if (e.method !== 'monoSaveLive') return blockedDev();
      const p = e.entry.p;
      const method = action === 'cancel' ? 'monoCheckQueueRecovery086' : 'monoCheckTxRecovery085';
      const payload = action === 'cancel' ? { item: { qid: id, method: e.method, p } } : { p };
      const response = await adapter.call(method, payload, { opIds: [id] });
      const r = response.kind === 'response' && response.value;
      if (!r || r.id !== id) return { ok: false, reason: 'uncertain', message: 'Nothing was removed. Check the outcome again.' };
      if (r.state === 'confirmed' || r.state === 'superseded') {
        const c = commitAuthoritative('check', { live: r.live }, { ackQids: [id] });
        reload();
        return { ok: action !== 'cancel' && c.persisted, state: 'committed',
          message: c.persisted ? 'The original request reached Sheets.' : 'The checkpoint could not be verified. The request was retained.' };
      }
      if (r.state === 'rejected') {
        if (!isGasLive(r.live)) return { ok: false, reason: 'rejected', message: r.message || 'Use Cancel to archive the fenced entry.' };
        const record = { kind: 'queued', p, item: e.entry, method: e.method, receipt: { id, state: 'rejected', message: r.message },
          label: p.name || p.type, at: e.at, reason: action === 'cancel' ? 'user-cancel' : 'rejected' };
        const a = records.writeArchive(id, record);
        if (a.ok && a.verified && commitAuthoritative('check', { live: r.live }).persisted && records.removeQueueItem(id, e.raw).ok) {
          records.removeMarker(id); reload(); return { ok: true, state: 'rejected', message: r.message };
        }
        reload(); return { ok: false, reason: 'storage', message: 'Rejection could not be fully saved. The original record was retained.' };
      }
      if (action === 'retry' && r.state === 'missing' && S.queue.find(x => !acked().has(x.qid)) === e) {
        const token = `sync:${++version}`;
        const marker = records.writeMarker(id);
        if (!marker.ok || !marker.verified) return { ok: false, reason: 'storage', message: 'Dispatch evidence could not be verified.' };
        S.active = { kind: 'sync', opIds: [id], phase: 'awaiting', soft: false, token, startedAt: clock.now() };
        return dispatch({ kind: 'sync', token, items: [e], method: 'monoSync082', payload: { items: [{ qid: id, method: e.method, p }] } });
      }
      return { ok: r.state === 'missing' && action === 'check', state: r.state,
        message: r.message || 'No confirmed effect observed. The original intent was kept.' };
    });
    return lock.acquired ? lock.value : { ok: false, reason: 'lock', message: 'Another tab or storage coordination prevented this action.' };
  }

  const devProtected = gasDev ? createGasProtected({ S, records, locks, adapter, clock, newId: newQid, reload, emit,
    commit: commitAuthoritative, currentLive: () => derived().proj?.live }) : null;
  const devValuation = gasDev ? createGasValuation({ S, records, locks, adapter, clock, newId: newQid, reload, emit,
    commit: commitAuthoritative, currentLive: () => derived().proj?.live }) : null;
  const syntheticCommands = { createTransaction, editTransaction, voidTransaction, editMeta, config, syncNow, refresh, cancelOp, checkOutcome, reconcileOp, dismissArchive, reopenDraft, cancelDirect, retryDirect, valuation, startingPoint, saveProject, reconcileDirect, retryDirectOp, setPref };
  const blockedNames = ['editTransaction', 'voidTransaction', 'editMeta', 'cancelOp', 'checkOutcome', 'reconcileOp',
    'dismissArchive', 'reopenDraft', 'cancelDirect', 'retryDirect', 'startingPoint', 'saveProject'];
  const commands = gasDev ? {
    ...syntheticCommands, ...Object.fromEntries(blockedNames.map(k => [k, blockedDev])),
    editTransaction: (id, draft) => gasEdit('edit', id, draft), voidTransaction: id => gasEdit('void', id),
    editMeta: (id, draft) => gasEdit('meta', id, draft),
    checkOutcome: id => S.recovery?.value?.id === id ? devProtected.check(id) : gasQueueOutcome(id, 'check'),
    retryDirect: devProtected.retry,
    retryQueued: id => gasQueueOutcome(id, 'retry'), cancelOp: id => gasQueueOutcome(id, 'cancel'),
    config: { ...Object.fromEntries(Object.keys(config).map(k => [k, blockedDev])), budget: gasBudget }, ...devValuation,
  } : syntheticCommands;

  return {
    S, hooks, version: () => version, subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    get: () => ({ ...S, ...derived() }), derived, reload, boot, acked,
    commands,
    findOp, notice, commitAuthoritative,
  };
}

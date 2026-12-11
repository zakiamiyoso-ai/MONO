// Data layer · typed codecs for the v0.9.1 legacy record formats. Raw values are retained next to decoded values.
// Suffixes: snapshot, q:<qid>, attempt085:<qid>, txRecovery085, txRecovery085:at, rejected086:<id>, review086:<qid>,
//           prefs08, lastWallet, fx083:<project>:<currency>, trip083, lastAt08, confirmedSync090.
import { decode, StorageError } from './storage.js';
import { byQueueOrder } from '../shared/util.js';

export const DEFAULT_PREFS = Object.freeze({ lang: 'en', syncMode: 'manual', interval: 5, smart: false, theme: 'system', privacy: false, motion: 'system', vibration: true, home: null });

// A checkpoint is valid when it carries a setup and a live object. Unknown extra fields are tolerated.
export function checkpointValid(v) {
  return !!v && typeof v === 'object' && v.setup && typeof v.setup === 'object' && v.live && typeof v.live === 'object' &&
    Array.isArray(v.live.transactions) && (Number.isFinite(Number(v.at)) || /^\d\d:\d\d$/.test(v.at));
}

export function createRecords(storage) {
  const read = suffix => { try { return { raw: storage.get(suffix) }; } catch (e) { return { error: e.kind || 'read' }; } };
  let lastCheckpoint;

  function loadQueueEntry(suffix) {
    const qid = suffix.slice(2);
    const r = read(suffix);
    if (r.error) return { qid, raw: null, valid: false, issues: ['unreadable'], at: 0 };
    const d = decode(r.raw);
    const issues = [];
    if (!d.ok) return { qid, raw: r.raw, valid: false, issues: ['unparseable'], at: 0 };
    const v = d.value;
    if (!v || typeof v !== 'object' || !v.p || typeof v.p !== 'object') issues.push('no-payload');
    const legacy = v && v.qid === undefined;           // legacy {at,p}
    const method = v && v.method ? v.method : 'monoSaveLive'; // legacy entries were creates
    if (v && v.qid !== undefined && v.qid !== qid) issues.push('key-identity-mismatch');
    if (!Number.isFinite(Number(v && v.at))) issues.push('no-time');
    if (method === 'monoSaveLive' && v && v.p && v.p.id !== qid) issues.push('payload-identity-mismatch');
    return { qid, raw: r.raw, entry: v, method, legacy, at: Number(v && v.at) || 0, valid: issues.length === 0, issues };
  }

  const api = {
    storage,
    probe: () => storage.probe(),

    loadAll() {
      const out = { health: 'ok', checkpoint: { status: 'missing', raw: null, value: null }, queue: [], markers: {}, holds: {}, archives: {}, recovery: null, prefs: { ...DEFAULT_PREFS }, prefsRaw: null, lastWallet: null, fx: {}, trip: null, lastAt: null, confirmedSync: null };
      const probe = storage.probe();
      if (!probe.ok) { out.health = 'unreadable'; out.checkpoint.status = 'unreadable'; return out; }
      const cp = read('snapshot');
      if (cp.error) { out.health = 'unreadable'; out.checkpoint.status = 'unreadable'; }
      else if (cp.raw != null) {
        if (lastCheckpoint?.raw !== cp.raw) {
          const d = decode(cp.raw);
          lastCheckpoint = d.ok && checkpointValid(d.value) ? { status: 'ok', raw: cp.raw, value: d.value } : { status: 'invalid', raw: cp.raw, value: null };
        }
        out.checkpoint = lastCheckpoint;
      } else {
        lastCheckpoint = undefined;
      }
      let suffixes = [];
      try { suffixes = storage.suffixes(); } catch { out.health = 'unreadable'; return out; }
      const rows = [];
      for (const s of suffixes) {
        if (s.startsWith('q:')) rows.push(loadQueueEntry(s));
        else if (s.startsWith('attempt085:')) out.markers[s.slice(11)] = read(s).raw;
        else if (s.startsWith('review086:')) { const r = read(s); out.holds[s.slice(10)] = { raw: r.raw, value: decode(r.raw).value ?? null }; }
        else if (s.startsWith('rejected086:')) { const r = read(s); out.archives[s.slice(12)] = { raw: r.raw, value: decode(r.raw).value ?? null }; }
        else if (s.startsWith('fx083:')) out.fx[s.slice(6)] = decode(read(s).raw).value ?? null;
      }
      rows.sort(byQueueOrder);
      out.queue = rows;
      const rec = read('txRecovery085');
      if (rec.raw != null) {
        const at = read('txRecovery085:at').raw;
        const p = decode(rec.raw).value ?? null;
        const stamp = decode(at).value;
        out.recovery = { raw: rec.raw, value: p, at: typeof stamp === 'number' ? stamp : stamp?.id === p?.id ? stamp.at : null };
      }
      const valuation = read('valuationRecovery100');
      if (rec.error || valuation.error) out.health = 'unreadable';
      out.valuation = valuation.raw == null ? null : decode(valuation.raw);
      const pr = read('prefs08');
      out.prefsRaw = pr.raw;
      const pd = decode(pr.raw);
      if (pd.ok && pd.value && typeof pd.value === 'object') out.prefs = { ...DEFAULT_PREFS, ...pd.value };
      out.lastWallet = read('lastWallet').raw;
      const trip = read('trip083').raw; out.trip = trip == null ? null : (decode(trip).value ?? null);
      const la = read('lastAt08').raw; out.lastAt = la == null || !Number.isFinite(Number(la)) ? null : Number(la);
      const cs = read('confirmedSync090').raw; out.confirmedSync = cs == null || !Number.isFinite(Number(cs)) ? null : Number(cs);
      return out;
    },

    // --- writes. Each returns {ok, written, verified, error?}. Callers decide whether failure is terminal.
    guarded(fn) { try { const r = fn(); return { ok: true, written: true, verified: r ? r.verified !== false : true, ...(r || {}) }; } catch (e) { if (e instanceof StorageError) return { ok: false, written: false, verified: false, error: e.kind }; throw e; } },
    writeQueueItem(item) { return api.guarded(() => storage.setVerified(`q:${item.qid}`, JSON.stringify({ at: item.at, p: item.p, qid: item.qid, method: item.method }))); },
    removeQueueItem(qid, expected) {
      return api.guarded(() => {
        const key = `q:${qid}`;
        if (expected !== undefined && storage.get(key) !== expected) throw new StorageError('verify', 'Queue entry changed');
        storage.remove(key);
      });
    },
    writeMarker(qid) { return api.guarded(() => storage.setVerified(`attempt085:${qid}`, '1')); },
    removeMarker(qid) { return api.guarded(() => { storage.remove(`attempt085:${qid}`); }); },
    writeCheckpoint(cp) { return api.guarded(() => storage.setVerified('snapshot', JSON.stringify(cp))); },
    writeArchive(id, rec) { return api.guarded(() => storage.setVerified(`rejected086:${id}`, JSON.stringify(rec))); },
    removeArchive(id) { return api.guarded(() => { storage.remove(`rejected086:${id}`); }); },
    writeHold(qid, rec) { return api.guarded(() => storage.setVerified(`review086:${qid}`, JSON.stringify(rec))); },
    removeHold(qid) { return api.guarded(() => { storage.remove(`review086:${qid}`); }); },
    writeRecovery(p, at, { legacy = false } = {}) {
      return api.guarded(() => {
        const r = storage.setVerified('txRecovery085', JSON.stringify(p));
        storage.set('txRecovery085:at', legacy ? JSON.stringify({ id: p.id, at }) : String(at));
        return r;
      });
    },
    removeRecovery(expected) { return api.guarded(() => {
      if (expected !== undefined && storage.get('txRecovery085') !== expected) throw new StorageError('verify', 'Direct intent changed');
      storage.remove('txRecovery085'); try { storage.remove('txRecovery085:at'); } catch { /* adjacent metadata */ } }); },
    writeValuation(intent) { return api.guarded(() => storage.setVerified('valuationRecovery100', JSON.stringify(intent))); },
    removeValuation(expected) {
      return api.guarded(() => {
        if (storage.get('valuationRecovery100') !== expected) throw new StorageError('verify', 'Valuation intent changed');
        storage.remove('valuationRecovery100');
      });
    },
    // Preferences: merge into the raw object so unknown fields written by other versions survive.
    writePrefs(patch) {
      return api.guarded(() => {
        let base = {};
        try { const d = decode(storage.get('prefs08')); if (d.ok && d.value && typeof d.value === 'object') base = d.value; } catch { /* write anyway */ }
        return storage.setVerified('prefs08', JSON.stringify({ ...base, ...patch }));
      });
    },
    writeScalar(suffix, value) { return api.guarded(() => storage.setVerified(suffix, String(value))); },
    writeTrip(v) { return api.guarded(() => storage.setVerified('trip083', JSON.stringify(v))); },
    writeFx(project, currency, v) { return api.guarded(() => storage.setVerified(`fx083:${project}:${currency}`, JSON.stringify(v))); },
  };
  return api;
}

// Data layer · scoped storage.
// Hard guarantees:
//  * Every key lives under the SYNTHETIC namespace. A backing store refuses anything else, so this
//    module cannot read, overwrite or clear production keys (mono07:<scope>:*) in a real browser.
//  * There is no clear()/removeAll(). Removal is per key and only inside the namespace.
//  * Reads never modify raw values. Decode failures return the raw string so evidence survives.
//  * Write failures and verification failures are distinguishable.

export const NAMESPACE = 'MONO-SYNTH::';
export const DEV_NAMESPACE = 'MONO-GAS-DEV::';

export class StorageError extends Error {
  constructor(kind, message) { super(message); this.name = 'StorageError'; this.kind = kind; } // kind: read | write | quota | verify
}

export class MemoryBacking {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  keys() { return [...this.map.keys()]; }
}

export class LocalStorageBacking {
  constructor(ls = globalThis.localStorage) { this.ls = ls; }
  getItem(k) { return this.ls.getItem(k); }
  setItem(k, v) { this.ls.setItem(k, v); }
  removeItem(k) { this.ls.removeItem(k); }
  keys() { const out = []; for (let i = 0; i < this.ls.length; i++) out.push(this.ls.key(i)); return out; }
}

export function createScopedStorage({ backing, scope, namespace = NAMESPACE }) {
  if (!/^[0-9a-f]{8,64}$/.test(scope)) throw new Error('scope must be a hex digest');
  if (namespace !== NAMESPACE && namespace !== DEV_NAMESPACE) throw new Error('Unknown storage namespace');
  const prefix = `${namespace}mono07:${scope}:`;
  // Fault plan: rules consumed in order. match: suffix string | RegExp | fn. times: Infinity by default.
  const rules = [];
  const stats = { reads: 0, writes: 0, removes: 0 };
  const hit = (op, suffix) => {
    for (const r of rules) {
      if (r.op !== op || r.times <= 0) continue;
      const m = r.match;
      const ok = m === undefined || (typeof m === 'string' ? m === suffix : m instanceof RegExp ? m.test(suffix) : m(suffix));
      if (ok) { r.times -= 1; return r; }
    }
    return null;
  };
  const guard = key => { if (!key.startsWith(prefix)) throw new Error('Key outside the active MONO scope'); return key; };

  const api = {
    scope, prefix,
    fail(op, match, { times = Infinity, kind } = {}) { rules.push({ op, match, times, kind }); return api; }, // op: read|write|verify|remove
    clearFaults() { rules.length = 0; },
    get(suffix) {
      stats.reads += 1;
      if (hit('read', suffix)) throw new StorageError('read', `read denied: ${suffix}`);
      try { return backing.getItem(guard(prefix + suffix)); }
      catch (e) { throw new StorageError('read', e.message); }
    },
    set(suffix, value) {
      stats.writes += 1;
      const r = hit('write', suffix);
      if (r) throw new StorageError(r.kind === 'quota' ? 'quota' : 'write', `write denied: ${suffix}`);
      try { backing.setItem(guard(prefix + suffix), String(value)); }
      catch (e) { throw new StorageError(e.name === 'QuotaExceededError' ? 'quota' : 'write', e.message); }
    },
    // write then read back. {written:true, verified:false} means a new value may be present but unproven.
    setVerified(suffix, value) {
      api.set(suffix, value);
      if (hit('verify', suffix)) return { written: true, verified: false };
      let back;
      try { back = api.get(suffix); } catch { return { written: true, verified: false }; }
      return { written: true, verified: back === String(value) };
    },
    remove(suffix) {
      stats.removes += 1;
      if (hit('remove', suffix)) throw new StorageError('write', `remove denied: ${suffix}`);
      try { backing.removeItem(guard(prefix + suffix)); }
      catch (e) { throw new StorageError('write', e.message); }
    },
    suffixes(startsWith = '') {
      if (hit('read', '*list')) throw new StorageError('read', 'list denied');
      return backing.keys().filter(k => k.startsWith(prefix + startsWith)).map(k => k.slice(prefix.length));
    },
    stats,
    probe() { // used at startup: never infer a clean queue from storage failure
      try { api.get('snapshot'); api.suffixes('q:'); return { ok: true }; } catch (e) { return { ok: false, error: e.kind || 'read' }; }
    },
  };
  return api;
}

export function decode(raw) {
  if (raw == null) return { ok: false, missing: true, raw: null };
  try { return { ok: true, value: JSON.parse(raw), raw }; } catch (e) { return { ok: false, raw, error: 'unparseable' }; }
}

// Scope = SHA-256 of the configured database id (hex). Mirrors the doGet injection described in the contract.
export const scopeFor = (sha256Hex, databaseId) => sha256Hex(String(databaseId));

// View-side composition root: wires synthetic Data + State for the browser. This is the only place that decides
// where synthetic server state and storage live. Everything is namespaced "MONO-SYNTH::" and removable per key.
import { Clock, rng, sha256Hex } from '../shared/util.js';
import { buildSeed } from '../data/seed.js';
import { createBackend } from '../data/syntheticBackend.js';
import { createAdapter } from '../data/rpcAdapter.js';
import { createScopedStorage, MemoryBacking, LocalStorageBacking, scopeFor, NAMESPACE } from '../data/storage.js';
import { createRecords } from '../data/records.js';
import { createLocks } from '../data/locks.js';
import { createApp } from '../state/app.js';

export const SERVER_KEY = `${NAMESPACE}server-state`;
export function pickBacking({ persist = true } = {}) {
  if (!persist) return { backing: new MemoryBacking(), persistent: false };
  try { const ls = globalThis.localStorage; const k = `${NAMESPACE}probe`; ls.setItem(k, '1'); ls.removeItem(k); return { backing: new LocalStorageBacking(ls), persistent: true }; }
  catch { return { backing: new MemoryBacking(), persistent: false }; }
}
export function createWorld({ persist = true, latency = 450, databaseId = 'synthetic-db-1', params = new URLSearchParams(globalThis.location?.search || '') } = {}) {
  const { backing, persistent } = pickBacking({ persist });
  let restore = null;
  try { const raw = backing.getItem(SERVER_KEY); if (raw) { const o = JSON.parse(raw); restore = { db: o.db, audit: o.audit, journal: o.journal, t: o.t }; } } catch { restore = null; }
  const clock = new Clock(restore?.t ? Math.max(restore.t, Date.parse('2026-12-11T08:13:00Z')) : Date.parse('2026-12-11T08:13:00Z'));
  const backend = createBackend({ clock, seed: restore ? null : buildSeed(), restore, latency });
  const scope = scopeFor(sha256Hex, databaseId);
  const storage = createScopedStorage({ backing, scope });
  const records = createRecords(storage); const locks = createLocks();
  const adapter = createAdapter({ transport: backend.transport, clock });
  const rand = rng((Date.now() ^ 0x5eed) >>> 0);
  const app = createApp({ clock, records, locks, adapter, rand });
  const save = () => { try { backing.setItem(SERVER_KEY, backend.serialize()); } catch { /* quota: synthetic server snapshot only */ } };
  const persistLoop = () => { if (persistent) save(); };
  // virtual time follows real time; the Scenario Lab can skip ahead
  let last = performance.now(); const timer = setInterval(() => { const n = performance.now(); clock.advance(n - last); last = n; persistLoop(); }, 250);
  const resetSynthetic = () => { for (const k of backing.keys().filter(k => k.startsWith(NAMESPACE))) backing.removeItem(k); };   // namespaced keys only
  const readPresentation = k => globalThis.localStorage.getItem(`${NAMESPACE}ui:${k}`);
  const writePresentation = (k, v) => globalThis.localStorage.setItem(`${NAMESPACE}ui:${k}`, v);
  return { clock, backend, readPresentation, writePresentation, backing, persistent, storage, records, locks, adapter, app, cmd: app.commands, scope, params, save, resetSynthetic, stop: () => clearInterval(timer) };
}

// Composition for the isolated Apps Script deployment. There is no mock
// transport, synthetic seed, fallback storage, URL-driven mode or Scenario Lab.
import { createAdapter } from './rpcAdapter.js';
import { createGasTransport } from './gasTransport.js';
import { createScopedStorage, LocalStorageBacking, DEV_NAMESPACE } from './storage.js';
import { createRecords } from './records.js';
import { createBrowserLocks } from './locks.js';
import { createApp } from '../state/app.js';

export function createWorld() {
  const scope = document.getElementById('app')?.dataset.monoDevScope || '';
  const configured = /^[0-9a-f]{64}$/.test(scope);
  const denied = () => { throw new Error('DEV scope or browser storage unavailable'); };
  let backing = { getItem: denied, setItem: denied, removeItem: denied, keys: denied };
  if (configured) {
    try { backing = new LocalStorageBacking(globalThis.localStorage); } catch { /* fail closed */ }
  }
  const storage = createScopedStorage({ backing, scope: configured ? scope : '0'.repeat(64), namespace: DEV_NAMESPACE });
  const clock = {
    now: () => Date.now(),
    today: () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10),
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: id => globalThis.clearTimeout(id),
  };
  const adapter = createAdapter({ transport: createGasTransport(), clock });
  const locks = createBrowserLocks(storage.prefix);
  const records = createRecords(storage);
  const buffer = new Uint32Array(1);
  const rand = () => globalThis.crypto.getRandomValues(buffer)[0] / 2 ** 32;
  const app = createApp({ clock, records, locks, adapter, rand, gasDev: true });
  addEventListener('storage', e => { if (e.key?.startsWith(storage.prefix) && !app.S.active) app.reload(); });
  return { clock, backing, storage, records, app, cmd: app.commands };
}

import { Clock, rng, sha256Hex } from '../src/shared/util.js';
import { buildSeed } from '../src/data/seed.js';
import { createBackend } from '../src/data/syntheticBackend.js';
import { createAdapter } from '../src/data/rpcAdapter.js';
import { createScopedStorage, MemoryBacking, scopeFor } from '../src/data/storage.js';
import { createRecords } from '../src/data/records.js';
import { createLocks } from '../src/data/locks.js';
import { createApp } from '../src/state/app.js';

export function makeWorld({ seedOpts = {}, backing, clock, backend, locks, rand, scope } = {}) {
  clock ||= new Clock();
  backend ||= createBackend({ clock, seed: buildSeed(seedOpts) });
  backing ||= new MemoryBacking();
  scope ||= scopeFor(sha256Hex, 'synthetic-db-1');
  locks ||= createLocks();
  rand ||= rng(7);
  const storage = createScopedStorage({ backing, scope });
  const records = createRecords(storage);
  const adapter = createAdapter({ transport: backend.transport, clock });
  const app = createApp({ clock, records, locks, adapter, rand });
  return { clock, backend, backing, scope, locks, rand, storage, records, adapter, app, cmd: app.commands,
    // simulate closing the page and opening a new one on the same storage/server
    restart(over = {}) { return makeWorld({ clock, backend, backing, scope, locks, rand: over.rand || rng(99), ...over }); } };
}
export const draft = (o = {}) => ({ type: 'EXPENSE', date: '2026-12-10', name: 'Sample Coffee', account: 'bca', category: 'coffee', contexts: [], idr: 50000, ...o });
export async function ready(w) { await w.app.boot(); return w; }

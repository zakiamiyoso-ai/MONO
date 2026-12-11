// Data layer · browser admission coordination (Web Locks model).
// Required coordination that cannot be acquired FAILS CLOSED: there is no unlocked fallback for direct writes.
export function createLocks({ available = true } = {}) {
  const held = new Set();
  const lockApi = {
    available,
    forceBusy: new Set(),
    // Runs fn while holding `name`. Returns {acquired:false, reason} instead of running when unavailable.
    async run(name, fn) {
      if (!lockApi.available) return { acquired: false, reason: 'unsupported' };
      if (held.has(name) || lockApi.forceBusy.has(name)) return { acquired: false, reason: 'busy' };
      held.add(name);
      try { return { acquired: true, value: await fn() }; } finally { held.delete(name); }
    },
    isHeld: name => held.has(name),
  };
  return lockApi;
}
export const LOCK_ADMISSION = 'mono:admission';

export function createBrowserLocks(scope, manager) {
  return {
    async run(name, fn) {
      let entered = false;
      try {
        const locks = manager ?? globalThis.navigator?.locks;
        if (!locks?.request) return { acquired: false, reason: 'unsupported' };
        return await locks.request(`${scope}:${name}`, { ifAvailable: true }, async lock => {
          if (!lock) return { acquired: false, reason: 'busy' };
          entered = true;
          return { acquired: true, value: await fn() };
        });
      } catch (error) {
        if (entered) throw error;
        return { acquired: false, reason: 'denied' };
      }
    },
  };
}

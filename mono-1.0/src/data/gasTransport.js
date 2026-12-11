// Only the enabled DEV routes can reach google.script.run. Normalize envelopes,
// never operation fields or authority. State still verifies receipts and saves a checkpoint.
import { isGasLive } from './gasWire.js';

const ONE_ARGUMENT = new Set(['monoSync082', 'monoSyncRecovery086', 'monoSaveRecovery086', 'monoSaveValuation100', 'monoCheckValuation100', 'monoCheckTxRecovery085', 'monoCheckQueueRecovery086']);
const NO_ARGUMENT = new Set(['monoBoot083', 'monoRecoveryCapabilities086']);

export function createGasTransport(getRunner = () => globalThis.google?.script?.run) {
  return (method, payload) => new Promise((resolve, reject) => {
    if (!NO_ARGUMENT.has(method) && !ONE_ARGUMENT.has(method)) {
      reject(new Error('Apps Script DEV route is disabled'));
      return;
    }
    const runner = getRunner();
    if (!runner) { reject(new Error('Open the isolated Apps Script DEV deployment')); return; }
    const invoke = runner.withSuccessHandler(reply => {
      try { resolve(normalize(method, payload, reply)); } catch (error) { reject(error); }
    })
      .withFailureHandler(error => reject(new Error(error?.message || 'Apps Script gave no result')));
    if (NO_ARGUMENT.has(method)) invoke[method]();
    else invoke[method](payload);
  });
}

function normalize(method, payload, reply) {
  if (method === 'monoBoot083') return reply?.setup?.completed === true && isGasLive(reply.live) ? reply : null;
  if (method !== 'monoSync082' && method !== 'monoSyncRecovery086') return reply;
  const ids = reply?.acked;
  const items = payload.items;
  if (!Array.isArray(ids) || ids.length > items.length || !ids.every((id, i) => id === items[i].qid)) return null;
  if (reply.busy === true) return ids.length === 0 && !reply.failed ? { acks: [], busy: true } : null;
  if (reply.setup?.completed !== true || !isGasLive(reply.live) || (reply.failed && reply.failed.id !== items[ids.length]?.qid) ||
      (!reply.failed && ids.length !== items.length)) return null;
  return { busy: false, acks: ids.map((qid, i) => ({ qid, method: items[i].method, status: 'OK' })),
    view: { setup: reply.setup, live: reply.live }, failed: reply.failed ? { qid: reply.failed.id, error: reply.failed.message } : null };
}

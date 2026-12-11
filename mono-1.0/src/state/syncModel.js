// State layer · coherent aggregate sync presentation. Derived from the operation list + transport + storage health.
// Rules enforced here (and tested):
//  * never "Server processing": a marker or a live request is not server progress;
//  * all-synced requires valid storage, a verified checkpoint, zero unresolved work and zero attention evidence;
//  * a zero-operation request is "Refreshing", never "Syncing 0 changes";
//  * local persistence is shown as saved-on-device, never as success.
export function summarize({ ops, active, health, checkpoint, now, lastVerifiedAt, smart, error }) {
  const live = ops.filter(o => o.status.key !== 'confirmed' || o.status.sub.includes('cleanup'));
  const count = k => ops.filter(o => o.status.key === k).length;
  const c = { saved: count('saved'), pending: count('pending'), submitting: count('submitting'), awaiting: count('awaiting'), uncertain: count('uncertain'), rejected: count('rejected'), cancelled: count('cancelled'), attention: count('attention') };
  const unresolved = c.saved + c.pending + c.submitting + c.awaiting + c.uncertain + c.attention;
  const oldest = ops.filter(o => ['saved', 'pending', 'submitting', 'awaiting', 'uncertain', 'attention'].includes(o.status.key) && o.at).reduce((m, o) => (m === null || o.at < m ? o.at : m), null);
  const base = { counts: c, unresolved, oldestAt: oldest, smart: !!smart, transport: active ? { kind: active.kind, soft: !!active.soft, n: active.opIds.length } : null, ops: live };
  const finish = (level, title, detail) => ({ ...base, level, title, detail });
  if (health === 'unreadable') return finish('attention', 'Storage unavailable', 'This device cannot read MONO storage, so unsent changes cannot be verified. Nothing was cleared.');
  if (c.attention || c.rejected) return finish('attention', `${c.attention + c.rejected} item${c.attention + c.rejected === 1 ? '' : 's'} need attention`, c.rejected ? 'Some changes were rejected. Review them in Sync Center.' : 'Some changes are on hold or unreadable.');
  if (c.uncertain) return finish('warn', `${c.uncertain} outcome${c.uncertain === 1 ? '' : 's'} uncertain`, 'A request may already be recorded. Check the outcome before retrying.');
  if (active) {
    const n = active.opIds.length;
    if (n === 0) return finish(active.soft ? 'warn' : 'active', active.soft ? 'Refresh is taking longer than usual' : 'Refreshing', `${unresolved ? `${unresolved} saved on this device, not part of this refresh. ` : ''}${active.soft ? 'No response yet.' : 'Reading the latest data from Sheets.'}`);
    if (active.soft || c.awaiting) return finish('warn', `Waiting for confirmation of ${n} change${n === 1 ? '' : 's'}`, `${unresolved - n > 0 ? `${unresolved - n} more saved on this device. ` : ''}No response yet. The timer is local, not proof of progress.`);
    return finish('active', `Sending ${n} change${n === 1 ? '' : 's'}`, unresolved - n > 0 ? `${unresolved - n} more saved on this device.` : 'Waiting for a response.');
  }
  if (error) return finish('attention', 'Changes need attention', error);
  if (unresolved) return finish('pending', `${unresolved} saved on this device`, 'Not yet in Sheets. They stay on this device until Sheets confirms.');
  if (checkpoint.status !== 'ok' || !checkpoint.verified) return finish('warn', 'Not verified yet', 'No verified checkpoint from Sheets on this device.');
  return finish('ok', 'All synced', lastVerifiedAt ? 'Verified with Sheets.' : 'Verified checkpoint.');
}

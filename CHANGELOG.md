# Unreleased · MONO v0.9.1

- Use a visible annual spending chart and direct category transaction drill-down.
- Improve mobile investment layouts and use actual account, category and tags in transaction metadata.
- Add current liquidity and period savings breakdowns without changing accounting rules.
- Keep rapid transaction entry in one dialog and refine navigation motion, touch feedback and cold-start placeholders.
- See [v0.9.1 UAT, verification and upgrade instructions](V091_RELEASE.md).

# Unreleased · MONO v0.9.0 RC1

- Add opt-in Smart Sync, bounded coalescing and SHA-256-verified compact history updates.
- Skip hidden Activity row construction and preserve the validated v0.9.0 product workflows.
- See the [RC1 release, DEV checks and upgrade guide](V090_RELEASE_RC1.md).

# Unreleased · MONO v0.9.0 integration

- Close the two Phase 1B acceptance blockers and address MONO-03, MONO-04, MONO-05, MONO-06, MONO-08 and MONO-09 in the synthetic suite.
- Add Sync Center and improve Home, Activity, Budgets, Insights, Notes, the transaction form and investment detail.
- Preserve manual and scheduled synchronization, the existing schema and recovery data. Real DEV and iPhone validation remains open.
- See [implementation, verification and rollback](V090_IMPLEMENTATION.md).

# Unreleased · Phase 1 transaction recovery

- MONO-01 persists direct transaction intents across reload, bounds the wait for a callback, and adds an explicit outcome check.
- MONO-02 verifies immutable requests and effective financial state before reporting success. Repeating the same request cannot append a second transaction.
- MONO-07 records dispatch across tabs and requires an authoritative result before cancelling a queued create. Uncertain operations stay recoverable.
- See [transaction recovery](TRANSACTION_RECOVERY.md) for compatibility, existing pending transaction recovery, verification, and rollback.

## Phase 1B review remediation

- Preserve rejected drafts and furnish a verified resolution path for protected queue heads.
- Gate versioned recovery writes before dispatch, retain server fences for rollback, and guard lock admission and editor ownership.
- Validate queue identities and ordered acknowledgements. Added independent review regressions and an isolated iPhone diagnostic.
- See [Phase 1B remediation](PHASE_1B_REMEDIATION.md) for the supported rollback pair, costs and remaining limitations.

# MONO v0.8.4 — Stability & Financial Integrity (release candidate)

Baseline: Claude `Index(2).html` v0.8.3e and WebApp.gs v0.8.3c. Both replacement files change. `Code.gs`, 28-sheet schema, deployment URL, existing styling, preferences key, storage scope, RPC names and default 30-minute local-first sync are unchanged. No production deployment or real transaction data was accessed.

## Changes
- **Cache-first startup:** validate the persisted snapshot, render cached data immediately, and skip the redundant startup RPC if verification is recent (at most 30 minutes, or the shorter configured interval), on the same Jakarta day and current financial period. The first opening after upgrade may need one verification to populate the new timestamp. If pending changes exist with a usable cache, reconcile through the existing queue/interval first rather than replace the base with a potentially conflicting startup snapshot. Manual-only remains manual-only. Refresh on return when stale and no queue; manual Sync Now is retained.
- **Coordination:** do not overlap this page's startup request, sync, or ordinary online RPCs. A manual sync requested during another operation is serviced when the operation finishes (boot callback or existing 15-second timer). Local transaction input remains possible during a background boot or sync when storage is writable, but is blocked during an ordinary online RPC.
- **Date correction and notes consistency:** validate and trim transaction descriptions in optimistic projections, matching server validation. Trim only the name portion of old ordinary/metadata expected signatures in frontend/backend; true conflicts on other fields remain errors. Corrected ordinary expense/income/transfer still uses the original transaction ID, creation/recording timestamp, and existing financial validation. Date-only change moves its financial period, not its monetary effect. Linked card/bill/pocket/investment workflows retain existing server validation, not newly enabled for offline correction.
- **Durable confirmation:** accept only ordered ACKs for the submitted batch; persist server snapshot and confirmed queue IDs together before deleting records or stamping successful sync. Retain old base/queue when checkpoint fails. Recover from an interruption between checkpoint and queue cleanup without replaying already acknowledged operations. Keep retry/backoff and backend journal. Unreadable queue entries block sync and new writes rather than silently being omitted; raw backup remains available. If storage is readable but full/read-only, existing pending changes remain visible and direct online mutation is blocked until recovery. Fully unreadable configured storage may require recovery before mutation rather than an unsafe fallback.
- **Diagnostics:** cache-render duration, boot request count, boot response duration, last confirmed time, stored queue size, operation/description, old/new date where available, pending/rejected/replay-review state. Export pending queue remains available. Avoid undo while a sync result is uncertain.

## Tests (mock data only)
- JS syntax checks for all 3 frontend scripts and backend passed.
- Chromium/Playwright in-memory DOM at 390px: 25 passing assertions. RPC and localStorage are simulated because the browser runtime blocks navigation to local origins/files; this does NOT verify actual Safari or Apps Script storage persistence. Test covers cache hit, date editing across 25–24 boundary, multiple edits, checkpoint failure, ordered ACK, retry, invalid ACK, simulated HTTP 0, queue read-only/unreadable, boot serialization, recovery after ACK, and no browser runtime errors in the exercised flows.
- Node VM: 13 passing assertions executing actual backend and Code.gs with in-memory spreadsheet/lock/property/Utilities adapters. Tests cover trim mismatch, create and correction in same batch, stable ID/period/timestamps, balances, retry and ACK journal, conflict/closed period rejection, metadata and zero/remove budget. This does NOT verify real GAS locking, latency, sheet quotas or networking.
- See TEST_RESULTS.txt and BACKEND_TEST_RESULTS.txt. Run `python test_frontend.py` with playwright and Chromium installed (set CHROMIUM_PATH if needed), and `node test_backend.js` (Node 18+). Reference Code.gs is included solely for testing; do not replace existing Code.gs.

## Remaining risks / exclusions
- Actual cause of user's stuck Pending and HTTP 0 not confirmed without live diagnostics. Normal local-first Pending before ACK remains expected. Do not discard the transaction automatically.
- First load or stale/missing cache can still show Opening MONO. Apps Script HTML delivery, browser iframe/storage lifetime, cross-tab/multi-device races and real latency are not verified. A valid recent cache may be stale relative to another device until refresh. If pending operations exist in manual-only mode, server refresh waits until user syncs.
- Full performance refactor of inherited layered render overrides and large-history benchmarking deferred. Complex financial flows, actual Sheets backups/recovery, Excel, project budgets and every preference permutation not regression-tested. No claim of full financial integrity certification.
- Quick Actions removal, compact wallets, colored activity metadata, category sorting/filtering, motion and any AI/design redesign intentionally not implemented in this release.

## Deployment (staged)
1. Verify active frontend really is Claude v0.8.3e and backend v0.8.3c. If not, stop and compare exact active files. Export pending queue JSON from every device and take a spreadsheet backup. If a queue remains rejected, retain it; never clear browser storage or discard blindly.
2. Save copies of the currently deployed Index.html and WebApp.gs. The supplied rollback copies correspond only to the above baseline.
3. Replace entire `WebApp.gs` with `WebApp.gs.txt` and entire `Index.html` with `Index.html`. Do not change `Code.gs`, database ID, schema, deployment scope, or run initializeDatabase.
4. Save; run `testStartup084` from Apps Script editor (read-only boot and validation). Test deployment /dev may still use the live spreadsheet: do not create dummy transactions there. For write tests, use a separate test database and script copy with its own database ID, not production.
5. Manage deployments > Edit > New version > Deploy. Keep the existing /exec URL. Open it, ensure footer v0.8.4. First open can verify snapshot; second close/reopen within freshness window should show Home after HTML loads without an extra boot RPC. Compare startup metrics in Settings > Synchronization > Sync diagnostics.
6. On a real correction that is genuinely needed, record the old date, amount, wallet, ID where known; edit only date, check balance unchanged and selected period, use Sync Now, inspect diagnostic status and spreadsheet. If still pending, capture diagnostics; no deletion/reset. Pending can be normal until server ACK.

## Rollback
Back up queue and spreadsheet; ideally finish all pending confirmations before rollback. If queue cannot sync, preserve queue and diagnose before rollback, because the old frontend does not read the new ACK checkpoint marker. Restore the verified previous files (rollback directory only if matching deployed baseline), Save, create New version using same deployment, and recheck data. Do not clear storage or reset database.

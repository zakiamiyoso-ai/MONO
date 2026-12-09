# MONO engineering backlog

The [v0.9.0 integration candidate](V090_IMPLEMENTATION.md) records the six remaining audit defect fixes and the product changes on `feature/mono-v090`. The historical production reports below still need isolated DEV and iPhone validation. Immediate Sync and performance work remain subsequent phases.


The reported production symptoms below are open. Source findings refer to the v0.8.4 release candidate at `d53e95e`. Its local baseline passed 25 frontend and 13 backend checks. The deployed revision and each symptom's root cause remain unverified. Priority follows the order in [AGENTS.md](AGENTS.md).

## 1. Mandiri card date edit leaves Pending, blocks deletion and stalls the UI

- **Reported in production.** A date edit to a Mandiri credit-card transaction leaves it persistently Pending. Deletion is unavailable and the UI gets stuck.
- **Confirmed in source.** Card-linked items are excluded from the ordinary financial correction route. A new card purchase can queue locally, while a card date edit or void needs online validation and can be blocked by pending work. Existing repayments continue to reference their original purchase ID. Recalculation rejects a missing referenced purchase. The ordinary online RPC wrapper releases its busy counter when a callback arrives or the call throws synchronously. It has no timeout of its own. The existing date-edit tests use a bank wallet.
- **To verify.** Determine whether the affected purchase was pending or confirmed at edit time, whether a repayment existed, whether the edit crossed the 25th boundary, which handler ran and what the server returned. Pending-queue gating, settlement linkage, response loss and a missing callback leaving the busy state set are hypotheses for the reported incident.
- **Reproduction and acceptance.** Create a synthetic Mandiri card and test date edits and voids for pending and confirmed purchases, with and without a partial repayment. Include dates on both sides of the cutoff and a closed-period case. A permitted action must complete once, refresh views and leave correct liability, settlements, funding balances and history. A rejected action must retain data, explain the blocker and release the UI. Verify reload and retry without duplicate effects.

## 2. Transaction Save and Save & add another

- **Reported in production.** Both save actions have reliability concerns. Exact trigger and observed failure modes need reproduction.
- **Confirmed in source.** Both actions use `liveSubmit`. The local path projects and persists the transaction before closing the dialog, and Save & add another uses `addAnother07` to reopen a fresh form. The current suite exercises an ordinary edit and a synthetic create projection. It has no end-to-end coverage for either new-transaction button.
- **Reproduction and acceptance.** Exercise both buttons through the actual form with valid and invalid data, rapid repeated taps, background sync, and a failed storage write. Each successful intent produces one durable transaction. Validation or storage failure preserves form values and permits recovery. Reopen only after a successful Save & add another, with a fresh request ID and the existing retained context.

## 3. Transaction editing and deletion across types

- **Reported in production.** Edit and delete reliability issues extend beyond the specific Mandiri report. Affected types and steps need confirmation.
- **Confirmed in source.** Ordinary and metadata edits use different signatures and queue routes. Linked financial changes run online, where the backend evaluates the existing relationships. The current suites cover ordinary date corrections and one backend metadata edit, without direct void coverage.
- **Reproduction and acceptance.** Build a synthetic matrix for ordinary income, expense and transfer plus representative linked card, bill, pocket, project and investment cases. Cover pending creates, amount and date changes, metadata, voids, closed periods, concurrent conflicts, reload and retry. Confirm correct identity or replacement linkage, physical and effective row counts, derived position, and recovery after rejection.

## 4. Sync timeouts and HTTP 0

- **Reported in production.** Sync sometimes times out or returns HTTP 0. The server outcome at the time is unknown.
- **Confirmed in source and mock tests.** The client retains pending changes on transport error, retries with backoff, checks ordered ACKs, and checkpoints before cleanup. The server applies non-create mutations and writes their ACK journal entries in separate steps. Tests model HTTP 0 and replay but do not establish behavior under real Apps Script timing or an interruption between mutation and journal writes.
- **Reproduction and acceptance.** Simulate failure before server commit, commit with a lost response, an interrupted ACK journal write, a partial batch, and a late callback. Check foreground/background recovery with a synthetic deployment when needed. Preserve pending IDs until reconciliation, recover an unambiguous result and verify no duplicate physical or effective financial effects.

## 5. Customize Home resets after Sync Now

- **Reported in production.** Home customizations reset after manual sync.
- **Confirmed in source.** Customize Home persists order, visibility and compact settings under the scoped `prefs08` key. The regular success path checkpoints financial data and rerenders. Preference persistence during sync and reload is outside the current tests.
- **To verify.** Compare stored values, in-memory preferences and widget DOM before save, immediately after save, after sync and after reload. Storage scope or read-back failures and render behavior are hypotheses.
- **Reproduction and acceptance.** On a synthetic fixture, change order, visibility and compact settings together, then run Sync Now with and without pending work and reload in the same storage scope. The saved settings and rendered Home must agree through success and recoverable sync failure. Include an older preference payload.

## 6. Repeated startup loading and cache persistence

- **Reported in production.** Startup repeatedly shows loading, with concerns about cache persistence.
- **Confirmed in source and mock tests.** Cache-first startup can avoid an extra boot RPC within the verified freshness window. Missing, invalid or stale snapshots take the verification path. A new Jakarta day or financial period also affects reuse. Real Home Screen storage lifetime remains unverified.
- **Reproduction and acceptance.** Measure cold launch, warm reopen, background return, stale/missing cache, rollover on the 24th/25th, and accessible but unwritable storage with pending work. Use the existing cache render time, boot request count, response time, and confirmation diagnostics. A fresh usable cache should show Home without an extra boot call. A stale usable cache should remain visible during verification. Pending entries and preferences must survive the tested transitions.

## 7. Transaction durability and immediate queued sync

- **Reported in production.** Previously recorded transactions sometimes cannot be found in iPhone Activity. No specific loss before server commit has been verified.
- **Confirmed in source and synthetic tests.** Both save buttons acknowledge local persistence before the first RPC. Same-storage close and reload retained pending creates in Chromium. Injecting queue-key loss before commit erased the sole synthetic copy. After commit, refresh recovered the record. An invalid queue head retained and blocked the valid tail. Cross-tab Undo can report cancellation after another tab posts (MONO-07). Direct edits can leave the all-synced indicator visible, and rejected-only replies can advance the display timestamp (MONO-08 and MONO-09).
- **Priority and dependencies.** Resolve MONO-01/MONO-02 and MONO-07 before starting automatic submission sooner. Fix status and checkpoint adoption alongside MONO-04/MONO-06. Continue financial validation work on MONO-03 and MONO-05. Preserve ordering and the manual-only preference.
- **Acceptance.** Review [TRANSACTION_DURABILITY_AUDIT.md](TRANSACTION_DURABILITY_AUDIT.md) for the recommended hybrid drain and minimal Sync Center. Verify same ID and one financial effect across close/reload, storage faults, tab changes, upgrades, suspension and rejection. Measure GAS cost and background behavior on isolated synthetic fixtures before enabling immediate mode.

## Follow-on priorities

After the reported reliability issues, expand backward-compatibility checks for older queue, snapshot and preference payloads and verify the rollback path on synthetic data. Benchmark startup and replay with large synthetic histories before changing render or read paths. Address usability after reliability and performance work, and keep visual refinements within MONO's existing identity.

No implementation is approved by this backlog. Each fix follows the reproduction, failing regression, financial verification, review and rollback gates in [AGENTS.md](AGENTS.md).

## Stability engineering roadmap

1. **Transaction recovery.** Phase 1 candidate addresses MONO-01, MONO-02 and MONO-07. Review the [implementation and rollback notes](TRANSACTION_RECOVERY.md).
2. **Sync reliability and visibility.** MONO-04, MONO-06, MONO-08 and MONO-09. Reconcile tab and editor state and design the minimal Sync Center.
3. **Financial integrity.** MONO-03 and MONO-05. Align opening-date validation and fix ambiguous contribution ordering.
4. **Immediate synchronization.** Use the existing ordered queue, evaluate safe request coalescing and preserve manual-only and scheduled modes. Gate rollout on prerequisite tests.
5. **Performance.** Evaluate incremental responses, confirmation separated from a full refresh, and reduced spreadsheet reads and rendering. Use synthetic estimates until real service metrics are available.
6. **Apps Script DEV and iPhone validation.** Verify quotas, large histories, shared storage, and foreground and background recovery in an isolated synthetic environment under separate approval.

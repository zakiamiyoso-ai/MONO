# MONO v0.9.0 RC1 — release and upgrade guide

**Release status:** Ready for isolated validation. Production upgrade approval is still blocked on a successful real Apps Script deployment and iPhone acceptance. The production workbook was not opened or modified. The candidate application files are pinned to `05486608fb80e95e89443e98975ce29aa8d8c558`.

## Feature and defect matrix

| Area | RC1 status |
| --- | --- |
| Transaction persistence and recovery | Local intent precedes dispatch. Direct and queued operations retain request identity, cancellation evidence and recoverable uncertainty. Status distinguishes local saves, submissions, verified outcomes and review. |
| Smart Sync | Opt-in foreground submission, fixed 1.5-second window from the first eligible save, ordered batches of up to six, and one active Smart submitter per browser storage partition where Web Locks are available. Manual and Scheduled modes remain. Sync Now works in all modes. |
| Incremental acknowledgement | A verified SHA-256 match allows the server to omit an unchanged ordered transaction prefix. All other returned state is authoritative. A stale prefix triggers a full reply. A contradictory reply or unmatched effective create retains its queue record. |
| Startup, preferences and rendering | The existing verified cache is painted while checking for updates. Home omits construction of hidden Activity rows and Activity indexes transaction and category lookups. Preferences remain local and open tabs adopt local preference updates. |
| Home, Activity and forms | Bank branding, compact wallets, readable metadata, selective status markers, both save actions, advanced fields, Notes suggestions below the input, and Notes summaries stay in place. |
| Budgets and insights | Existing budget arithmetic, pace marker, category drill-down, context, filters and all available chart periods remain. Financial periods remain the 25th through the 24th in Asia/Jakarta. |
| Investments | Per-investment details and deterministic ordering for new contributions and valuations remain. |
| Sync Center | Current status, last confirmed sync, pending age, review, uncertain outcomes, private export and recovery actions remain available. |
| DEV setup | Separate owner-only package with one setup property. The electronic initializer now resumes an interrupted binding on an otherwise blank DEV workbook and logs its stages. |

| Defect | Evidence on RC1 |
| --- | --- |
| MONO-01 | Bounded UI waits, late callbacks ignored, reload recovery for confirmed and uncertain writes. |
| MONO-02 | Immutable retry identity and effective result required for confirmation. |
| MONO-03 | Local and server-side card opening-date checks agree when the card opening date is available. An older snapshot must refresh before a new card save. |
| MONO-04 | Tabs adopt a verified checkpoint before rebuilding their Activity view after queue cleanup. |
| MONO-05 | New same-date valuation/contribution writes have deterministic ordering. Historical ambiguous timestamps remain as recorded. |
| MONO-06 | An open editor rechecks Remove eligibility without losing its draft. |
| MONO-07 | Authoritative cancellation fences prevent late retries from posting after cancellation. |
| MONO-08 | Unresolved work is visible in sync status. |
| MONO-09 | Rejected-only responses do not advance last successful sync. |
| Additional Phase 1B blockers | Protected dependent corrections can be resolved before dispatch. Metadata acknowledgements are bound to verified intent. Tests 48, 51–52. |

[Previous implementation detail](V090_IMPLEMENTATION.md) · [Defect register](DEFECT_REGISTER.md) · [Before screenshots](audit/screenshots/v090-before.png) · [RC1 screenshots](audit/screenshots/v090-rc1-after.png)

## Verification and measurements

| Automated suite | Result |
| --- | ---: |
| Original frontend `python test_frontend.py` | 25/25 |
| Original backend `node test_backend.js` | 13/13 |
| Expanded Chromium audit `python audit/test_core_stability.py` | 60/60 |

Tests 56–60 cover the coalescing window, Save & add another, ACK mismatch, full fallback, competing tabs, and a server commit followed by a lost callback and reopen. The suites exercised the existing offline, legacy queue, version mismatch, preference and financial cases. Assertions covered dates and financial periods, physical and effective rows, wallet balances, card liabilities, investment value and capital, unintended ledger postings, and cancellation fences.

The Apps Script harness ran the packaged DEV initializer against an in-memory workbook at two financial-period positions, including the 25th. It recovered an old interrupted binding, created 28 schema tabs, 80 transactions and eight periods, and repeated initialization without adding rows. A Chromium mobile smoke check verified boot and the DEV label. The generic Google editor error previously reported on the real project has not been reproduced.

### Synthetic sync measurements

Matched histories of plain expense creates. Baseline uses the previous full-state RPC path. Each Smart row uses a verified transaction prefix and the create-only path. Byte counts include the entire JSON response and use decimal units. The early server path rereads persisted transaction rows after the flush, without booting the application a second time.

| Existing rows | New items | Full response | Smart response | Mocked range reads | Write calls |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1 | 48,398 B | 2,896 B | 51 → 41 | 1 → 1 |
| 100 | 6 | 50,863 B | 5,361 B | 51 → 41 | 1 → 1 |
| 1,000 | 1 | 458,798 B | 2,897 B | 51 → 41 | 1 → 1 |
| 1,000 | 6 | 461,263 B | 5,362 B | 51 → 41 | 1 → 1 |
| 5,000 | 1 | 2,282,798 B | 2,897 B | 51 → 41 | 1 → 1 |
| 5,000 | 6 | 2,285,263 B | 5,362 B | 51 → 41 | 1 → 1 |

One or six items used one RPC in either path. Two rapid saves coalesced into one RPC in the browser test. On the 5,000-row fixture, the one-item read path still read 175,336 mocked cells versus 175,459. This reduces response size and range calls, with little change to large-table read volume. Mode changes, changed or missing history, metadata edits, and other mixed operations can need the full-state path. The server still calculates the financial result before returning an ACK.

Run the JSON-lines fixture against `node audit/synthetic_backend.js` with `{"method":"profileSync","payload":{"history":5000,"batchSize":1,"smart":true}}`. Use `smart:false` for the full response baseline.

### Synthetic browser timings

Headless Chromium, 390 px, local cache with synthetic expenses in the current period, zero startup RPCs. Render values are medians of three synchronous renders. Hydration and Save are individual samples in milliseconds and include script and DOM work, not a real device paint or network round trip.

| Rows | Measure | v0.9.0 baseline | RC1 |
| ---: | --- | ---: | ---: |
| 1,000 | Cached startup | 293.1 | 140.6 |
| 1,000 | Home render | 49.3 | 7.1 |
| 1,000 | Activity render | 43.7 | 44.4 |
| 1,000 | Local save | 51.8 | 10.1 |
| 5,000 | Cached startup | 549.7 | 571.3 |
| 5,000 | Home render | 791.5 | 28.8 |
| 5,000 | Activity render | 585.1 | 414.6 |
| 5,000 | Local save | 1,034.1 | 30.0 |

The large cached startup sample did not improve. Activity still renders the selected period and can be costly with high row counts. Apps Script latency, quotas and iPhone responsiveness remain unmeasured.

## Isolated DEV first

Use the RC1 DEV package in the **existing separate DEV project**. Replace its files together. Keep the existing `MONO_DEV_EXPECTED_ID` property, then run `diagnoseMonoDev` from the editor. It prints whether execution reached the code, the project is bound to the expected workbook, initialization has advanced, and demo seed is recorded. If the diagnostic itself produces the same generic editor error without a corresponding execution log, real Apps Script execution remains blocked. Inspect **Executions** and the Google account/session with the workbook owner. No package can confirm that runtime remotely.

If diagnostic confirms the expected DEV title and ID, run `initializeMonoDev`. The stage output separates binding, schema setup and seeding. Completed setups retain their synthetic data. No storage clearing or recreation is needed for the handled interrupted binding case. Create a private DEV **/exec** deployment or edit the existing DEV deployment to a new version. Add the DEV icon to the iPhone separately. Complete the acceptance checks below in DEV.

## Production compatibility and controlled upgrade

| Artifact or setting | Instruction when separately approved |
| --- | --- |
| Current Apps Script **Index.html** | Replace with the complete production RC1 HTML. |
| Current Apps Script **WebApp.gs** | Replace with the complete production RC1 script. Save it with the HTML before creating a version. |
| **Code.gs**, **appsscript.json**, and other production files | Keep the existing versions. The DEV initializer and manifest belong only in DEV. |
| Script properties | Preserve all existing production properties, including `MONO_DATABASE_ID` and `MONO_INITIALIZED_VERSION`. Keep the same database ID and existing deployment access settings. |
| Google Sheets | Keep the existing initialized schema 1.0.0 workbook. No initialization, migration, sheet copy-back, or schema change is required for supported records. |

The candidate uses the existing storage scope, Sheets layouts, legacy pending formats and 25th-through-24th periods. Synthetic legacy tests exercise supported MONO `live1` transaction rows. A production workbook with unsupported transaction records, altered headers or a different initialization version must be investigated before deploying. The existing /exec URL can be retained by editing the deployment. Browser origin, storage partitioning and retention on iPhone still require verification.

### Back up and reconcile first

1. In the production Apps Script editor, save copies of the current complete source files and manifest to a private location. Record the active deployment version and /exec URL. In Sheets, use **File → Make a copy** of the existing production workbook and keep the backup private. Leave the application pointed at the original workbook.
2. Stop making new entries during the change. On each browser/device context, use **Sync Now** and **Check outcome** where available. Export readable pending/recovery records privately. For an uncertain prior write, compare its stable transaction ID and financial details against the authoritative workbook before retrying or editing. Do not re-enter it with a fresh ID. If you cannot account for a potentially dispatched operation, postpone the upgrade.
3. Close older tabs and sessions after reconciling their pending changes. Keep the production browser data in place. Confirm the candidate passed isolated DEV acceptance before touching the existing deployment.

### Update the existing /exec deployment

1. In the existing production Apps Script project, save the two complete replacement files together. Confirm production properties reference the original workbook.
2. Choose **Deploy → Manage deployments → Edit** on the current web app. Choose **New version**, enter the RC1 version description, retain current access and execution settings and deploy. Confirm the existing /exec address is unchanged.
3. Open that URL in Safari and then the existing Home Screen app. Confirm the RC1 version, known history and balances. Ensure Smart Sync is off. Verify one controlled synthetic case in DEV first, then use the acceptance checks relevant to your real next entry when you approve production use.

### Rollback

Stop new writes, turn Smart Sync off, and account for outstanding callbacks, saved intents, holds and server fences. Preserve transaction replacements, Audit Log records, browser queues and exports. The legacy-pair regression exercises `c254202` HTML with the retained recovery-aware server. Consider an HTML-only rollback to that known compatible client only after active protected work and holds are reconciled. Its UI does not expose every newer recovery record. Keep the RC1 backend so cancellation fences and new investment timestamp ordering remain active.

Restoring the original production pair can reintroduce mismatched protocol handling and second-precision investment writes. Use a full pair rollback only after a separate compatibility check and a clean reconciliation with no stale traffic. If these conditions cannot be established, leave the recovery-aware backend and pause writes. A whole-workbook restore can erase legitimate later transactions and is outside normal rollback.

## Approval checklist and PR sequence

- In DEV Safari and standalone Home Screen, check opening, account branding and Home preference persistence. Check Income/Expenses, category/context drill-down, budget charts and an investment detail.
- In Manual mode, test Save and Save & add another, verify two distinct pending IDs, tap Sync Now, and compare physical and effective rows, wallet or card liability and the appropriate financial period.
- In DEV Smart mode, verify near-consecutive saves coalesce and that no second writer runs from another same-origin tab. Test lost connectivity, reopening and outcome checking. Test both ordinary foreground/background return and reopening after force-close. If a local marker disappears, reconcile authoritative results before re-entering anything.
- Before enabling Smart Sync in production, require real DEV Apps Script and iPhone success for those cases, acceptable request volume and latency on representative history, and explicit user approval. Keep Manual and Scheduled modes available.
- Review [PR #3](https://github.com/zakiamiyoso-ai/MONO/pull/3) first. When authorized, merge it while preserving its commit ancestry if possible, then refresh [PR #4](https://github.com/zakiamiyoso-ai/MONO/pull/4) against updated main. If #3 is squash/rebase merged, rebuild #4's comparison using only commits after `97a7093` and rerun regression checks. The package delivery branch is separate from the release PR.

# MONO architecture

This describes the v0.8.4 release candidate in repository revision `d53e95e`. The live deployment and iPhone storage behavior have not been verified.

The Phase 1 candidate adds scoped direct-write recovery and shared queue dispatch coordination while keeping the underlying interval queue. See [TRANSACTION_RECOVERY.md](TRANSACTION_RECOVERY.md) for the changes to the baseline flow below.

## Runtime and data ownership

| Component | Repository source | Responsibility |
| --- | --- | --- |
| iPhone Home Screen and browser UI | [Index.html](Index.html) | Responsive HTML, CSS and vanilla JavaScript for onboarding, Home, Activity, Wealth, Insights and budgets, cards, bills, pockets, projects and travel, settings and reports. Inline scripts build on and override earlier handlers. Trace the last active assignment and its delegation chain when debugging. |
| Apps Script web app | [WebApp.gs.txt](WebApp.gs.txt) | The repository copy of `WebApp.gs`. `doGet` serves `Index` using HtmlService. The client calls script functions via `google.script.run` in `obCall` and uses the original call wrapper as `rawCall07` for boot and sync. |
| Database foundation | [Code.gs.reference.txt](Code.gs.reference.txt) | Test reference for the existing Apps Script `Code.gs`. Defines `monoDb_`, the 28-sheet schema, initialization helpers and the Jakarta period calculator. Keep the deployed `Code.gs` intact. |
| Financial persistence | Google Sheets | Persistent transaction history and financial configuration. `monoDb_` opens the workbook addressed by script property `MONO_DATABASE_ID`. `monoConnectionStatus` validates initialization version, headers and spreadsheet timezone. |
| Device persistence | Browser `localStorage` | Last usable server snapshot, pending operations, preference settings and other UI state. Storage availability and persistence depend on the browser context. |

## Startup and reads

1. `doGet` replaces the storage scope placeholder in HTML with the last two bytes of a SHA-256 digest of the configured spreadsheet ID, encoded as hex. The client keys are prefixed with `mono07:<scope>:` within the browser's storage context.
2. `obLoad` probes storage, reads preferences, and attempts to restore a structurally valid `snapshot`. On restore it loads saved ACK IDs, attempts cleanup and uses `rebuild07` to project queued operations over the server base in order. `base07` holds the server snapshot and `live` holds the current rendered projection.
3. A valid recent snapshot can render Home and skip a boot RPC when verified on the same Jakarta date and in the current financial period. Freshness is capped at 30 minutes or a shorter configured interval. With pending work and a usable base, the app takes the queue reconciliation path. Missing or stale cache can cause a `monoBoot083` request. A stale usable cache can keep Home visible during verification.
4. `monoBoot083` delegates to `monoBoot07`, which takes a script lock, reads setup and financial records, and returns a plain JSON snapshot. Request-local read caching limits repeated Settings and table reads. The client uses page-local guards to coordinate boot, sync, and ordinary online RPCs.

## Saves, corrections and sync

- The transaction dialog runs `liveSubmit` and the active `liveSend` wrapper chain. Supported local operations run through `enqueue08`, which validates a projected copy with `apply08`, writes a `q:<qid>` record, then renders the result. Replay sorts records by their stored enqueue timestamp and queue ID. Legacy records can fall back to their payload's ID and the `monoSaveLive` method. Pending is expected between a durable local save and reconciliation. Unsupported financial mutations use an online RPC subject to the pending-queue and busy guards.
- Ordinary edits and voids can queue `monoEditOrdinary083`, and eligible metadata edits can queue `monoEditTxMeta081`. A card purchase is linked and its financial date correction or void uses the online replacement or void path through `monoSaveLive`. A new card purchase may itself have been saved locally and still be pending.
- The default sync interval is 30 minutes, with 5, 15, 30 and 60 minute settings and a manual-only option. The 15-second timer checks when work is due. `manualSync07` can defer a request until the current RPC or dialog operation completes. `sync07` calls `monoSync082` with up to six ordered items, or one on backoff retry. A soft message appears after 45 seconds and the client stops waiting after 390 seconds. The client retains the pending queue and ignores late callbacks for that request. The server may still finish processing. Ordinary online mutations have callback-based release of the page lock and do not use this sync timer.
- `monoSync082` uses an Apps Script user lock to guard concurrent sync requests. `monoSync08` processes an ordered prefix and stops at the first failure. Consecutive transaction creates go through `monoBatch07`, which validates and deduplicates by transaction ID. Other queued handlers use `Audit_Log` entries with `SYNC08` / `ACK` keyed by queue ID. Mutation and journal writes are separate operations. The response includes ACK IDs, any failed item, and fresh setup and financial data.
- The client verifies the snapshot shape and ordered ACK prefix. `checkpoint084` writes the snapshot and ACK markers together under `snapshot`, with project cover data omitted from the persisted copy, before `cleanupAck084` removes confirmed queue records. If saving the checkpoint fails, it retains the previous base and queue. If cleanup fails or the app exits after checkpoint, ACK-marked items are excluded from replay on restore and cleanup can be retried. Rejected or unreadable entries are retained for review. The diagnostics can export raw queue records.
- Customize Home widget order, visibility and compact settings live in `prefs08`, alongside other preferences such as language, quick actions and sync interval. `writePref08` verifies local read-back. `drawHome08` uses in-memory preferences when rendering. The normal successful sync callback checkpoints financial/setup data and redraws from it. The preference key is independent of that snapshot.

## How Sheets become a financial view

`monoRawLive_` reads `Transactions` rows with `live1` JSON in the `notes` column, including account, card, pocket, bill, purchase, category and tags as applicable. `monoEffectiveLive_` excludes superseded rows and rows outside `POSTED` status. `monoLiveCalcCore082_` derives balances and links from effective transactions, opening values and master tables. Relevant inputs include Accounts, Credit_Cards, Recurring_Bills, Pockets and Pocket_Cycles, Pocket_Movements, Investment_Goals, Asset_Valuations, Financial_Periods, Categories, Tags, Budget_Targets, Projects and Project_Budgets. Settings stores onboarding and financial starting-point adjustments. The current transaction handlers derive account effects directly from `Transactions`. The declared schema still includes `Ledger_Postings`, which must be preserved.

[CHANGELOG.md](CHANGELOG.md) identifies the supplied rollback pair as [Index v0.8.3e](rollback/Index_Claude_v083e.html) and [WebApp v0.8.3c](rollback/WebApp_v083c.gs.txt). The older frontend does not understand the v0.8.4 ACK checkpoint markers. Verify the exact active pair and reconcile pending/confirmed state before any approved rollback.

## v0.9.0 integration notes

The client accepts a new shared verified checkpoint before replay when another tab confirms queued changes. A confirmed-sync timestamp is tracked separately from snapshot freshness and sync scheduling. Synchronization status and recovery details use the existing queue, attempt flags, direct recovery record and archived rejections. The dedicated Settings screen uses the same RPC handlers and does not change dispatch scheduling. For the current protocol and rollback conditions see the [v0.9.0 implementation report](V090_IMPLEMENTATION.md).

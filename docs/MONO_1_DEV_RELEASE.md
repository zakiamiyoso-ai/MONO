# MONO 1.0 Apps Script DEV handoff

**Release verdict: usable for isolated DEV acceptance. Production upgrade remains gated.** The actual module ZIP was integrated from the v0.9.1 compatibility branch. The approved frontend layout and motion assets were retained. The Apps Script build uses the existing financial engine against a new, dedicated synthetic workbook. It is accompanied by a separate synthetic browser build.

## Changes and evidence

- The Apps Script adapter calls only its declared DEV routes and handles the server's actual batch ACK prefix, busy response, snapshot and receipt shapes. It does not make up server revisions. The in-memory view maps existing Sheets IDs and calculations. Pending work remains visible in Sync Center while balances show the authoritative checkpoint. No Smart Sync or automatic queue dispatch is enabled in the DEV build.
- Creation, date/amount edits for ordinary transactions, linked corrections and void, metadata updates and category budgets use their existing server rules. Card payments require selecting a specific purchase. The Home allocation card uses the savings selector. Historical Insights charts use only period-specific budget evidence outside the current period. Bill due dates consume the actual server field and clamp to the end of the relevant month.
- Writes preserve raw request identity, dispatch markers and legacy wire fields. The browser acquires Web Locks for dispatch/cleanup and keeps evidence on timeouts, read failures and quota. Create retry checks the original outcome first, and an eligible cancellation requires a matching authoritative pre-posting fence. Linked and valuation intents are persisted before dispatch and checked after reload. Valuation now reconciles against a durable server receipt. Several generic direct mutations and non-create reconciliation paths remain open.
- A cold boot uses a real browser-to-Apps-Script bridge in the deployable build. For testing, a local callback shim sent those calls to the project's actual server source in a Node VM with an in-memory spreadsheet. The simulated build and application demo keep their own prefixed storage and retain their original testing controls.

| Check | Result |
|---|---|
| Reference v0.9.1 and prerequisites | 25/25 original frontend, 13/13 backend and 71/71 expanded on the prerequisite pairing. |
| 1.0 Node | 115/115, including eight integration tests that run actual backend handlers in the local VM. |
| 1.0 synthetic Chromium | 96/96 flows and 50/50 journeys. Existing visual and gesture assertions preserved. |
| 1.0 compiled Apps Script DEV frontend | Chromium verified create, queue persistence, manual sync, authoritative balance, cross-tab lock contention, timed-out valuation and restart recovery via the callback shim. |
| Google services and iPhone | Manual verification remains open. The tests exercised no production spreadsheets or deployment. |

The shared synthetic financial fixture reconciled ten physical rows, wallet IDR 965,000, cash IDR 220,000, card liability IDR 40,000, pockets IDR 22,000, investment IDR 25,000, available to spend IDR 1,123,000 and net savings allocation IDR 52,000. The linked correction replay had one effective card purchase, two physical rows counting the superseded version, and the same card liability. [52-item parity gate](MONO_1_DEV_PARITY.md)

## Reproduce and package

From the repository, build with the pinned npm lockfile. Node and npm are build tools. The Apps Script runtime has no npm dependency.

```sh
cd mono-1.0
npm ci
npm test
npm run build:open
CHROMIUM_PATH=/usr/lib/chromium/chromium npm run test:browser
npm run build:dev
node tools/package-dev.mjs
cd ..
python audit/test_mono1_dev.py
python audit/profile_mono1_dev.py
```

The DEV output includes complete `Index.html`, `WebApp.gs`, `Code.gs`, `DevSetup.gs`, `appsscript.json`, font license and manual instructions. `Code.gs` keeps the schema and requires the isolated workbook binding. `WebApp.gs` retains all legacy methods and injects a scope derived from the verified DEV project and workbook. The build places the approved open-source Figtree fonts inline. No Lufga binaries are distributed. Set the zip aside until you can create a blank DEV workbook as described in START-HERE.md.

## Storage, permissions and release boundary

- DEV uses its own browser namespace. It reads and writes legacy-shaped snapshots and financial RPC envelopes inside that namespace. There is no migration of live browser keys. Actual production partition scope, preferences, first load with outstanding work, and paired rollback remain release gates. Any future production mode must re-open existing records in place, preserve ACKs and uncertainty, and keep the older version reachable through a verified rollback path. Keeping the same production /exec URL is part of that rehearsal.
- The packaged manifest defaults to execute as the owner and access by the deploying user only. DEV binds to the expected ID, blank workbook, project ID and independent workbook marker before it can seed. Data access is also checked after setup. Keep DEV access restricted. Apps Script still exposes public legacy handlers to authorized app users. The client allowlist limits this UI's calls and does not authorize the server. Verify the actual Apps Script execution identity before any release.
- The frontend escapes Notes, category, account and project labels through the view's escaping helpers. Mutations reuse backend field/date/numeric validators. Workbooks generated in DEV are private manual downloads. The bundle has no external analytics or synthetic routes, no remote font assets, and no public posting of private cover images. Stored checkpoints omit project covers. Private cover persistence and authenticated picture parity remain open.
- Apps Script HTML Service controls the top-level iframe and metadata. The data-URI icon is only document metadata. Verify iPhone Home Screen recognition, keyboard and safety-area behavior, native storage and Web Locks before approving a release.
- Wallet, pocket and master management, project and starting-point writes, full rejection archive workflow, unsupported non-create recovery and production pairing remain open. The build refuses a production target. This DEV pair cannot replace the current production deployment. For an isolated DEV rollback preserve the workbook, the scoped browser data, and the backend with its recovery fence semantics until all dispatched IDs are reconciled.

## Performance

The baseline and DEV benchmark replay the same synthetic one-period histories in Chromium. Cold figures use local mocked network/RPC and include decoding and UI startup. Cached figures include synchronous browser work and viewport rendering. They are neither Apps Script service latencies nor iPhone measurements.

Median of three samples per cell, in milliseconds, shown as v0.9.1 → 1.0 DEV.

| Transactions | Cold startup | Cached startup | Activity | Insights | Open form | Local Save |
|---:|---:|---:|---:|---:|---:|---:|
| 500 | 632.5 → 727.9 | 298.5 → 383.0 | 112.4 → 180.6 | 28.8 → 88.1 | 30.1 → 44.6 | 24.7 → 30.9 |
| 5,000 | 2,764.4 → 3,139.5 | 310.1 → 601.2 | 593.4 → 1,469.0 | 47.7 → 500.2 | 49.9 → 101.7 | 46.7 → 383.5 |
| 10,000 | 4,592.2 → 5,921.3 | 286.6 → 951.2 | 1,482.6 → 2,616.6 | 72.6 → 990.0 | 50.4 → 162.7 | 82.0 → 87.2 |

Each cold startup made one snapshot call. Each cached startup and local Save made zero snapshot or mutation calls. 1.0 DEV has a separate capability lookup. The same one-create server path and full response protocol remain in use. The prerequisite branch measured about 231 KB, 2.28 MB and 4.56 MB for one-operation responses at these sizes, 51 mocked range reads and three recalculations per request. None of those counts is a production quota measurement. See [prerequisite profiling](https://github.com/zakiamiyoso-ai/MONO/blob/e3fbbeb/docs/MONO_1_INTEGRATION_PREREQUISITES.md#performance-reference).

Large-list rendering and Insights are observably slower in this workload. The timing variation, including local Save, precludes an iPhone speed claim. Profile repeated full view rendering and repeated period aggregations before release. Keep checkpoint verification and pending intent durability in place.

# MONO 1.0 integration prerequisites

**Status: 1.0 production integration blocked by source transfer.** This branch contains independently testable changes on the v0.9.1 reference. It is not the 1.0 DEV package or a production upgrade candidate.

## Reference and inputs

- Base `be0ee987d83c4b5b1cadd51594062195bf490e3d` in `feature/mono-v091`, with upgrade HTML from `2138feb` and the retained RC1 backend. No newer published v0.9.1 recovery hotfix was visible in GitHub branch heads. The deployed project bytes require an operator-side comparison.
- Read the user's release request, the attached handoff and motion spec, and the validated Phase A contract and 52-item matrix. The handoff's no-live-integration statement describes the synthetic delivery. The user's request authorizes local implementation and candidate preparation with no deployment or production data access. The Phase A recovery and rollback rules govern the production adapter.
- The standalone 1.0 preview HTML is available and opens in isolated Chromium with its synthetic data. The full `MONO-1.0-synthetic (1).zip` exceeds the executor's 32 MiB transfer limit. The module tree, new test suites and executable build inputs remain unavailable. The generated preview contains a synthetic transport, its own storage namespace and Scenario Lab. It remains a visual reference and a synthetic executable.
- The provided Lufga archive contains font binaries without license terms. Keep it out of deployable assets until web embedding and redistribution rights are established. The handoff specifies the open-font preview as the reproducible baseline. [Phase A documents](https://github.com/zakiamiyoso-ai/MONO/tree/b148d9e/docs/phase-a)

## Changes verified on the prerequisite branch

| Area | Implemented | Verification |
|---|---|---|
| Valuation proof | The existing valuation row proves a committed request by ID and normalized goal, date, market value and optional capital. Exact retries return the original receipt even after a later valuation. Changed payloads conflict. The new write route can persist a pre-write STOP for a definite validation failure. The shared legacy write route also respects the fence. | Audit 69 drops the first result, checks the old row after a newer valuation, and checks exact replay, conflicts, row counts and cash. Audit 70 verifies a closed fence prevents a delayed legacy write. Audit 71 models an interrupted flush response after the mock row write and reconciles a single durable valuation. |
| Sync wording | A zero-operation request shows Refreshing. The 45-second message says Waiting for confirmation. After a missed response reaches the hard deadline the Sync Center shows that attention is required, even for an empty queue. The all-synced label requires a verified checkpoint. Transport behavior, backoff, queue and Smart Sync defaults are preserved. | Audit 68 withheld an empty refresh before server execution. Baseline showed “Syncing 0 changes” and set “Server still processing”; the updated surface distinguishes refresh and confirmation. A focused pre-fix assertion reproduced “All changes synced” after the hard deadline with an empty queue. |
| Insights test 62 | Assert the selected transaction ID is present and the other period's ID absent. Scroll the exact row into view before reading rendered text. Repeat in the subcategory. Preserve historical budget and removed grouped Notes assertions. | Baseline failed in the full run when Chromium omitted offscreen row children from section `innerText`. In the Phase A instrumented run the correct row was in the DOM with `content-visibility:auto` near the viewport edge. The revised test checks data and real visible rendering independently. No product change to Insights calculations or virtualization was needed for the reproduced symptom. |

### Valuation RPC contract for the 1.0 adapter

- `monoSaveValuation100({id,goal,date,value,capital})` and `monoCheckValuation100({p})` run under ScriptLock. The check is read-only. The write uses the existing finance validation and `Asset_Valuations` row shape. The browser must persist the payload and ID before dispatch and check after loss; the server endpoints do not implement browser persistence.
- `confirmed` returns `id`, canonical `valuation` (including recorded date and stamp) and current authoritative `live`. The event may have been superseded by a later valuation or contribution, so the displayed current value comes from `live`.
- `missing` is an observation at check time. The original call may still arrive. Only an explicitly approved retry of the same original ID and payload is safe. `conflict` keeps recovery evidence visible for review. A format exception, transport failure or absent callback is not a terminal receipt.
- `rejected` for a valid but ineligible valuation carries a matching STOP receipt in the existing `Audit_Log`, separate from transaction recovery and queue ACKs. Never reuse a rejected ID with altered intent. The legacy `monoValuationLive` still returns the live view and respects an existing valuation fence. It does not create new fences on ordinary legacy errors.
- The browser still needs operation-owned deadlines, durable pending records, quota and denied-storage gates, lock admission, authoritative checkpoint before cleanup, and a recoverable UI. The baseline `obCall` valuation editor still lacks a bounded lost-response recovery path. These endpoints are a prerequisite, not the frontend fix.

## Regression and financial evidence

| Suite | Reference | Prerequisites |
|---|---:|---:|
| `node test_backend.js` | 13/13 | 13/13 |
| `python test_frontend.py` | 25/25 | 25/25 |
| `python audit/test_core_stability.py` | 66/67, one Insights 62 assertion | 71/71, includes cases 68–71 |

Node runs the Apps Script functions against memory-backed Sheets and a mocked LockService. Chromium runs the v0.9.1 UI with intercepted RPC and browser storage. The isolated 1.0 preview at 390 × 844 completed startup with no browser exception, external request or persistent local storage in its ephemeral mode. The preview smoke check establishes only that the provided synthetic build loads. The 1.0 module, browser journey and contract suites await the source archive. Apps Script DEV and the real iPhone were unavailable.

The existing financial fixture in audit 09 exercised an IDR 80,000 income, transfer, bill, pocket reserve/spend/release, contribution, JPY expense and a purchase plus settlement. Wallet IDR 965,000, cash IDR 220,000, reserves IDR 22,000, liability IDR 40,000, investment IDR 25,000 and JPY spending converted to IDR 15,000 matched the authoritative synthetic backend. Replaying both batches preserved the 10 unique physical transaction rows and effective dates/periods. Audit 01/04/19/20/55/62/63 cover edits, linked void and closed periods, metadata, valuation cutover, historical budgets, available-to-spend and savings. These checks ran against v0.9.1 and its patched pairing. An additional exact comparison submitted the same ten fixed identities twice and one legacy valuation to each backend. Both authoritative snapshots and physical rows matched exactly after JSON decoding, including wallet IDR 965,000, card liability IDR 40,000 and valuation IDR 30,000. Financial parity of the 1.0 frontend remains untested.

## 1.0 preview findings that carry forward

| Parity item | Observed in the supplied synthetic build | Integration acceptance |
|---|---|---|
| 4 · Net allocation | Chromium showed **Rp -14,889,720** on Home and **Rp 650,000** in its savings detail for the same December period. Home uses income minus expense, while the detail uses Rp 250,000 pocket additions plus Rp 400,000 investment. | Bind the existing Home amount to the allocation selector and assert it matches the detail and rate. Retain the design, layout and motion. |
| 25/30 · Historical budgets | The bundled monthly Insights helper falls back to a current DEFAULT whenever a period has no explicit budget. v0.9.1 only applies that fallback to its current period. This is a static source discrepancy in the preview, with a matching-dataset 1.0 test still open. | Preserve historical marks only where the source establishes that period's budget. Test the same 24th/25th boundary, one historic override, one historic period without a budget and one current default. |

## Performance reference

The fixed-date synthetic wallet history uses one selected period. Browser figures are three-run medians in Chromium for cached startup, navigation and synchronous UI work. No cold Google Apps Script startup time was measured. Rendering runs share the executor with other tasks, so compare only as provisional baselines. Save includes local projection and a verified queue write. Cached start and local save each sent zero RPCs.

| Existing rows | Checkpoint bytes | Cached startup ms | Activity nav/render ms | Insights nav/render ms | Open form ms | Save ms |
|---:|---:|---:|---:|---:|---:|---:|
| 500 | 226,822 | 301 | 127 | 124 | 45 | 20 |
| 5,000 | 2,247,322 | 541 | 581 | 801 | 85 | 83 |
| 10,000 | 4,492,322 | 232 | 989 | 1,153 | 128 | 115 |

One regular sync RPC per batch produced these mock results, after warmup. Read counts are mocked Sheets ranges, not observed Apps Script quota units. Reported milliseconds cover backend elapsed time including financial recalculations.

| Rows | One/six ACK response bytes | One/six elapsed ms | Reads per RPC | Recalculations for one/six |
|---:|---:|---:|---:|---:|
| 500 | 230,798 / 233,263 | 33.1 / 27.7 | 51 | 3 / 8 |
| 5,000 | 2,282,798 / 2,285,263 | 186.7 / 144.3 | 51 | 3 / 8 |
| 10,000 | 4,562,798 / 4,565,263 | 373.4 / 424.8 | 51 | 3 / 8 |

The broad browser variation makes the 10,000-row startup point unsuitable as a speed claim. Large checkpoints consume storage needed for pending intent and newer checkpoints. Rehearse denial and quota handling on iPhone with both pending work and historical data. No 1.0 performance improvement or real Sheets response time can be inferred here.

## Remaining implementation and release gates

1. **Source delivery.** Provide the private source branch or a source-only ZIP under 32 MiB with `src`, `tools`, test suites, fixtures, build inputs and package metadata. Generated screenshots, bundled HTML duplicates and installed dependencies are optional. Validate the provenance of fonts and images.
2. **RPC adapter.** Validate the actual GAS shapes with the same Apps Script source in the synthetic server bridge. Baseline boot returns top-level `{setup,live,release}`, direct recovery returns typed receipts, and guarded sync may return busy with no live view. The backend does not supply the handoff's universal `view.rev`. Preserve raw row shapes and guard response adoption by ownership, authoritative evidence and current scope. Read missing is not cancellation. The queue recovery call may mutate.
3. **Persistent direct operations.** Wire durable valuation records to the new routes. Starting Point has a historical ID but the original request is not fully bound to it. Project settings can write multiple rows and require revision-aware reconciliation if interrupted. Covers have separate payload and private-device constraints. Implement method-specific receipts and restart recovery, or gate live integration until these mandatory actions work. Do not add automatic same-key retries to unsupported direct operations.
4. **Legacy storage.** Read the injected `mono07:<scope>:` namespace and the legacy checkpoint, ACKs, pending keys, markers, direct records, rejection/hold evidence and preferences. Write and read back the legacy checkpoint before cleanup. Rehearse interruption, mocked quota and two-page ownership. If new durable keys cannot be read by older builds, prove quiescence and retain the paired backend and its fences during rollback. Never clear storage. Actual migration and 1.0 parity remain open.
5. **Security and packaging.** Production needs an explicit allowlisted adapter, separate build entry point and no synthetic backend, seed, lab, diagnostics that disclose financial data, or commercial font without embedding rights. Review existing public Apps Script mutators and verify who can open the web app and execute RPCs in restricted DEV. Apply Notes/account/category/project escaping at view boundaries and reuse backend validation. Keep covers served within the authenticated app and omit them from reusable browser checkpoints. No production authorization claim follows from the mock tests. Build a complete HTML Service file with classic bundled script, an isolated DEV binder/manifest and an exact production file map. Verify iframe storage, Web Locks, navigation and Apple Touch Icon behavior separately from HTML generation.
6. **Before any upgrade.** Compare all 52 parity items and the requested dataset sizes with the same synthetic inputs. Keep Smart Sync opt-in. In an isolated Apps Script DEV project, confirm synthetic rows and totals, reload/reopen with pending and uncertain work, check late callbacks and two sessions, and rehearse rollback on a cloned state. On iPhone Home Screen additionally check keyboard, safe areas, gestures, reduced motion, persistence/backgrounding and private asset loading. Production upgrade and retaining its current `/exec` URL require separate approval and a verified configuration.

This prerequisite changes the backend source, selected status copy and synthetic tests on an isolated branch. There is no spreadsheet schema, manifest, deployment or live storage change. A 1.0 upgrade/DEV package cannot be certified from the synthetic preview.

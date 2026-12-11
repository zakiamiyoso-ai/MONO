# MONO 1.0 · Engineering handoff for Codex (design frozen)

**Scope kept:** no `WebApp.gs` change, no production Sheets, deployed v0.9.1 `Index.html` untouched, no live integration, no deploy, Smart Sync **off by default**, financial safeguards unchanged. All data is synthetic. The storage module refuses keys outside `MONO-SYNTH::` and never clears browser storage. **Pending transactions are never treated as disposable cache, and local transactions are never assumed synchronised.**

The visual design is approved and frozen. Do not restart design exploration or rewrite the Data / State / View architecture; replace the adapter behind it.

## 1. Reproduce the preview
```
npm test                                    # 105 unit/contract tests (node --test)
node tools/build.mjs                        # needs esbuild: ESBUILD=/path/to/esbuild or `npm i -D esbuild`
open dist/mono-preview.html                 # self-contained; add ?ephemeral to avoid localStorage
NODE_PATH=$(npm root -g) node tests/browser/flows.cjs      # 96 Chromium checks (needs playwright)
NODE_PATH=$(npm root -g) node tests/browser/journeys.cjs   # 50 Chromium journey/gesture/motion checks
```
`dist/` is generated. The packaged build has **open fonts only** (Figtree); the Lufga build is described in `FONT_LICENSING.md`. `package.json` has no runtime dependencies; esbuild and Playwright are build/test-time only.

## 2. Package map
```
src/shared   pure helpers: period (25–24, Asia/Jakarta), en-US format, ledger maths, effects, util
src/data     storage, records codecs, locks, rpcAdapter (route table + validators), seed, syntheticBackend
src/state    project (authoritative view → projection), ops (per-operation status), syncModel, selectors, app (commands)
src/view     dom, charts, screens, insights, sheets, form, covers, xlsx, motion, world (composition root), main
tools        build.mjs, extract-lufga.mjs        tests  unit (*.test.mjs) + browser (flows.cjs, journeys.cjs)
icons        Home Screen icon SVG + PNG 180/192/512/1024     fixtures  legacy v0.9.1 storage shapes
docs         DESIGN, MOTION, FRONTEND_ARCHITECTURE, PARITY_MATRIX, TEST_RESULTS, BACKLOG, VISUAL_FIDELITY_MATRIX, FONT_LICENSING, screenshots/
```

## 3. Replacing the synthetic adapter with the validated production adapter

**Principle:** only `src/data` may know about a transport. State calls `adapter.call(method, payload, {owner, opIds, base})` and receives `{kind: 'response'|'transport-error'|'deadline'|'malformed', ...}`. Nothing in `src/state` or `src/view` should change.

| Step | Entry point | What to do |
|---|---|---|
| 1 | `src/view/world.js` → `createWorld()` | The **only** composition root. Replace `createBackend(...)` and `backend.transport` with a production transport; keep `createAdapter({ transport, clock })`, `createRecords`, `createLocks`, `createApp`. Remove the `setInterval` virtual clock and `SERVER_KEY` persistence (synthetic-only). Use a real `Clock` (`Date.now`). |
| 2 | `src/data/rpcAdapter.js` → `createAdapter({transport, clock})` | `transport(method, payload)` must return a Promise of the **parsed** `WebApp.gs` return value (`google.script.run.withSuccessHandler/withFailureHandler` wrapped in a promise). Keep `ROUTES`, `FORBIDDEN`, `DEADLINES`, `validateRequest`, `validateResponse`: they are the contract guard. Never add a route to `ROUTES` that is not in the validated `WebApp.gs` package. |
| 3 | `src/data/storage.js` → `NAMESPACE`, `scopeFor`, `createScopedStorage` | In production use the **v0.9.1 key shapes and scope derivation** (`snapshot`, `q:<qid>`, `attempt085:<qid>`, `txRecovery085`, `rejected086:<id>`, `review086:<qid>`, `prefs08`, `lastWallet`, `fx083:*`, `trip083`, `lastAt08`, …) so 0.9.1 ↔ 1.0 rollback works. `NAMESPACE = 'MONO-SYNTH::'` must change deliberately and only after the rollback rehearsal (`tests/rollback.test.mjs`) passes against real page code. |
| 4 | `src/data/syntheticBackend.js` | Delete from the production bundle (keep for tests). It is **my reading** of the contract; if it differs from `WebApp.gs`, tests that pass here prove nothing about production. |
| 5 | `src/view/main.js` → `?ephemeral`, Scenario Lab (`lab-*` actions, `sh.lab`) | Remove the Lab and the synthetic notes in production builds. |

### Route table (`ROUTES`)
Reads: `monoBoot083`, `monoReadLive`, `monoReadProject`, `monoRecoveryCapabilities086`. Queue (≤ 6 items, ordered, ack prefix only): `monoSync082`, `monoSyncRecovery086`, `monoSyncSmart090` (Smart only). Protected direct create/correction: `monoSaveRecovery086` (+ `monoCheckTxRecovery085`, `monoCheckQueueRecovery086`). Direct generic: `monoValuationLive`, `monoStarting07`, `monoSaveProject`, `monoCoverLive`. Queued methods inside batches: `monoSaveLive`, `monoEditOrdinary083`, `monoEditTxMeta081`, `monoBudget083`, `monoProjectPlan083`, `monoCategory071`, `monoAddMaster`, `monoContext06`, `monoEditLiveMaster`, `monoEditPocket081`, `monoConfigLive`. Forbidden from the rewrite: `monoSync08`, `monoBatch07`, direct calls to queued methods, `initializeDatabase`, `monoResetOpening`, `monoSaveSetup`, `monoFinishSetup`.

### Contracts the State layer depends on (verify each against `WebApp.gs`)
- **Identity:** create `qid === p.id`, `m_<hex>`; `recordedAt` stamped at save and sent unchanged on every retry; Audit_Log is first-write-wins.
- **Responses:** every response carries an authoritative `view` (live, setup, `rev`); `commitAuthoritative` is the single adoption point. Receipts per item; ack **prefix only**.
- **Deadlines (my numbers, confirm):** queue 45 s soft / 390 s hard; direct and check 8 s / 45 s; read 8 s / 60 s.
- **Expected signatures** for corrections (`ordSig`, `metaSig`) must match what the server computes.
- **Smart Sync** (`monoSyncSmart090`): wire bytes and prefix hashing verified only against the synthetic backend; off by default and must stay off until verified live.

### Storage requirements
Atomic write-then-read-back for every queue item (`setVerified`); checkpoint written and verified **before** cleanup; Web Locks with a safe fallback (`src/data/locks.js`); unreadable/quota/scope-change handling (`tests/storage.test.mjs`, `rollback.test.mjs`). The View must never write storage directly (browser test asserts browsing and opening sheets leaves storage identical).

## 4. Live-integration blocker: uncertain direct-operation evidence is lost on reload

**Status: OPEN. Not fixed here, and no replacement recovery protocol has been invented.**

**Affected module and entry points**
- `src/state/app.js` → `runDirect()` (≈ line 457), `reconcileDirect()`, `retryDirectOp()`; in-memory registry `S.directs` (initialised in the state object, `directs: {}`).
- `src/state/ops.js` → `deriveOps({ …, directs, … })` renders `S.directs` entries as operations with status *awaiting* / *uncertain*.
- `src/data/records.js` → persists only `txRecovery085` (+ `txRecovery085:at`) for **protected direct creates/corrections** (`monoSaveRecovery086`). Nothing equivalent exists for generic direct routes.

**Affected operations (routes called through `runDirect`)**
| Operation (command) | Route | `key` (conflict gate) | Verify predicate (closure, not serialisable) |
|---|---|---|---|
| Investment valuation (`cmd.valuation`) | `monoValuationLive` | `valuation:<investment>` | valuation with same `at` and `value` exists in live view |
| Starting point (`cmd.startingPoint`) | `monoStarting07` | `starting:<account>` | account balance equals requested `newBalance` |
| Project settings (`cmd.saveProject`) | `monoSaveProject` | `project:<id>` | project fields match requested patch at `revision` |
(`monoCoverLive` is in the route table but has no UI.)

**Current behaviour**
1. `runDirect` registers `S.directs[id]` with phase `awaiting` and sends. If the response is lost, late, malformed or mismatched, phase becomes `uncertain`; the editor is released at the soft deadline; conflicting writes **to the same `key`** are paused; Sync Center offers *Check outcome* (`reconcileDirect`: reads `monoBoot083`, runs `verify`) and *Retry same request* (same payload and id).
2. If the page is **reloaded or closed while `awaiting` or `uncertain`**, `S.directs` is gone. After reload the committed effect, if any, appears through the authoritative view, but: the "outcome uncertain" evidence, the conflict gate, *Check outcome* and the same-id retry **no longer exist**. A user who sees no valuation may re-enter it, which is a possible duplicate if the first call had committed.
3. Protected creates (`monoSaveRecovery086`) are **not** affected: they persist `txRecovery085` before dispatch and survive reload (tested in `tests/lifecycle.test.mjs`, `rollback.test.mjs`).

**Expected integration contract (to be defined and validated against production by Codex and the owner; not specified here)**
- A durable record of the direct intent (route, request id, payload, stamped time) must exist **before** dispatch, in the production storage shapes, and must survive reload; removal only after an authoritative outcome.
- The `verify` predicate must be reconstructible from that record (or replaced by a server-side lookup by request id) so *Check outcome* works after reload.
- The server must make same-id retries idempotent for these routes (valuation: same `id`; starting point: `expected` balance check; project: `revision` check). Confirm which of these `WebApp.gs` already guarantees; **do not weaken** the existing `expected` / `revision` checks.
- Until this is agreed: do not ship valuation, starting-point or project editing to production behind the new UI, or ship them with the direct-operation uncertainty explicitly documented as non-durable.

## 5. Other open items
- **Insights Test 62: OPEN.** Intermittent in v0.9.1; not reproducible on this new code, which is a different implementation. A pass here is not a root-cause result. Reproduce against v0.9.1 before closing.
- Wallet archive: the production route is outside this contract and was not invented (PARITY row 19).
- Cover photo upload/persistence (`monoCoverLive`), `initializeDatabase`: not wired.
- Lufga licence confirmation (`FONT_LICENSING.md`).
- Decisions I made where the contract left room (confirm or overrule): a dispatch marker without a result is *uncertain* after reload; an unresolved `txRecovery085` blocks queue sync (refresh still works); held dependents of a STOP-archived target can be cancelled locally; budget-only reconcile is the only "reconcile by authoritative effect" for non-create queued operations; stale-view rejection uses `rev` plus "acked create missing from view" with a bounded boot fallback.
- Not built / backlog: see `BACKLOG.md`.

## 6. Verification boundary
Verified: unit/contract tests (105), Chromium flows (96) and journeys (50), measured token contrast, overflow at 320/360/430/1280 px. **Not verified:** Safari, a real iPhone or Home Screen mode, real keyboard, haptics, Apps Script behaviour (error shapes, quotas, locks, latency), Excel opening the exported `.xlsx`, any frame rate. "Pass" in this package means only those classes.

## 7. Gates before any live integration
1. Isolated Apps Script rehearsal of every route in `ROUTES`.
2. iPhone Home Screen pass (keyboard, safe areas, gestures, `startViewTransition`, blur cost).
3. v0.9.1 ↔ 1.0 rollback rehearsal with real page code (`tests/rollback.test.mjs` pattern).
4. Direct-operation durable evidence agreed (§4).
5. Insights 62 closed with evidence.
6. Smart Sync wire bytes verified, still off by default.
7. Font licence confirmed.

# MONO 1.0 · Frontend architecture (as built)

Three layers. Dependencies point downward only. The override chain of v0.9.1 is gone: every capability is one module with one entry point.

```
View   src/view/*     renders HTML from selector output; owns presentation state only; dispatches commands by stable id
State  src/state/*    financial projection, per-operation status model, sync orchestration, recovery, typed commands
Data   src/data/*     scoped storage, records codecs, locks, RPC adapter, synthetic backend (the only "server")
shared src/shared/*   pure helpers: period (25–24, Asia/Jakarta), en-US format, ledger maths, effects, util (Clock, sha256, rng)
```

## Layer contracts
- **View never mutates** snapshots, queues, markers, archives, recovery intents or storage. It calls `app.commands.*` and re-renders from `app.get()`. A browser test asserts that browsing and opening sheets leave durable storage byte-identical. Drafts (form fields, filters, open sheets, theme) live in `ui` inside `main.js` and are never persisted as financial data.
- **State** owns one function that adopts an authoritative view (`commitAuthoritative`) for boot, refresh, sync, direct operations and check outcome. It never calls transport directly; it calls the adapter.
- **Data** is the only code that knows keys, routes or `google.script.run`. In this build there is no `google.script.run` at all; `rpcAdapter.js` has a restricted route table and `FORBIDDEN` list (`monoSync08`, `monoBatch07`, setup/reset). A test asserts only the adapter names the real transport.

## Operation model (`src/state/ops.js`, `syncModel.js`)
Status is derived, never stored: `deriveOps({queue, acked, holds, markers, archives, active, deferred, directs, recovery})` yields one record per operation with `status.key` in *saved, pending, submitting, awaiting, uncertain, rejected, cancelled, attention, confirmed* plus per-method terminal capabilities (can it be checked, fenced, retried with the same id, reconciled). `summarize` builds the single aggregate for the chip and Sync Center. A dispatch **marker is conservative evidence**: after reload it means *uncertain*, never "processing".

## Write path (queued)
`persist → read back → mark → send ordered batch (≤ 6) → validate response → ack prefix only → checkpoint written and verified → then cleanup`. Failure binds to the next item; a pre-start STOP is definitive, a START without result is uncertain; rejected items are archived (with dependency holds) before removal. Protected creates (card and bill settlement) use an immutable direct intent (`txRecovery085`) plus `monoSaveRecovery086`. Direct operations (valuation, starting point, project) run with typed in-memory uncertainty, a scoped conflict gate and `reconcileDirect` / `retryDirectOp` with the **same** identity.

## Storage (`src/data/storage.js`, `records.js`)
Keys keep the v0.9.1 shapes (`snapshot`, `q:<qid>`, `attempt085:<qid>`, `txRecovery085`, `rejected086:<id>`, `review086:<qid>`, `prefs08`, `lastWallet`, `fx083:*`, `trip083`, `lastAt08`, `confirmedSync090`). 1.0 writes **only** the existing checkpoint format (no `snapshot2`). In this synthetic build every key sits under `MONO-SYNTH::mono07:<sha256(databaseId)>:`; the module refuses any other key and has no `clear()`. Unknown preference fields survive writes. Malformed queue records are kept raw, flagged, and block FIFO rather than being guessed at.

## Migration and rollback rehearsal
`fixtures/legacy091.js` builds v0.9.1-shaped storage and a legacy reader/confirmer. `tests/rollback.test.mjs` interrupts 1.0 at five points (`after-queue-write`, `after-marker`, `before-checkpoint`, `after-checkpoint`, `after-queue-remove`) and checks both v0.9.1 and 1.0 read the same unresolved set; also that a v0.9.1 page can confirm an item and 1.0 continues without resending. **Not tested:** real v0.9.1 page code against 1.0 storage (the legacy side is a fixture I wrote from the contract).

## Synthetic backend (`src/data/syntheticBackend.js`)
In-memory Sheets with Audit_Log first-write-wins, a journal for non-create operations, the contract's receipts and validations, and deterministic faults: `before` (request lost/errored), `after-commit` (lose, transport-error, delay, malformed, wrong-receipt, stale-view, fail-after-start, partial n), `busy`, storage faults (read/write/quota/verify/remove), lock faults, external edits by "another device". A virtual `Clock` drives deadlines (queue 45 s soft / 390 s hard; direct 8 s / 45 s; read 8 s / 60 s) so tests run in milliseconds.

## View modules
`dom.js` (escape, icons, rows, chips) · `charts.js` · `screens.js` (home, activity, insights, wealth, boot) · `form.js` (draft with generation, payload) · `sheets.js` (detail, Sync Center, settings, manage, Scenario Lab) · `motion.js` · `world.js` (browser composition root: localStorage or memory, server state persisted under `MONO-SYNTH::server-state`) · `main.js` (shell, event delegation by `data-act`, sheet stack, render loop).

## Build
`node tools/build.mjs` → `dist/mono-preview.html` (CSS+JS inline, icons as data URIs, no network) and `dist/app/` (modular). esbuild is a build-time tool only. Output is an IIFE bundle; the source stays as ES modules and runs under `node --test` without a build.

## Known gaps in the architecture
- No automatic dependency check that Views stay read-only beyond the storage-identity browser test and review.
- `world.js` ties virtual time to wall time; real deadlines in a deployed build need the production clock adapter.
- Single `main.js` is ~370 lines of event wiring; a command registry per screen would be cleaner when the real app grows.


## Added modules
`view/insights.js` (Insights, calendar, category page), `view/covers.js` (bundled covers), `view/fonts.css`. Selectors added: `dailySeries`, `dayCompare`, `calendarView`, `incomeByCategory`, `featuredProject`, `tripState`, `investmentJourney`; `monthlySeries`/`categoryDetail` take a mode.


## Final additions (design freeze)
`view/xlsx.js` (store-only OOXML writer for the Excel export) · `view/covers.js` (bundled covers, typography fallback, validated `coverPhoto`) · `view/motion.js` (`cells/stabilize` digit cells, `rollNumber`, `collapseTo`, `transition`) · chart choreography in `view/main.js` (`measureBars/tweenBars`, donut selection) · `tools/build.mjs` (font detection: Lufga only when `assets/restricted-fonts/lufga` exists; `MONO_OPEN_FONTS`, `MONO_OUT` env) · `tools/extract-lufga.mjs`, `tools/overflow.cjs`, `tools/screenshots.cjs`.
Dependencies still point downward only: the new View code reads selector output and issues `data-act` commands; it never touches storage or the adapter.

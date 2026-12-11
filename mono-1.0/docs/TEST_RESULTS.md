# MONO 1.0 · Test results

Run on 2026-12-11 (container clock), Node 22, Chromium from Playwright. Every result below was produced by running the command shown, and the raw output is in `docs/`.

## What each class of evidence means
| Class | Where it ran | What it can show | What it cannot show |
|---|---|---|---|
| **Synthetic unit/contract** | Node, in-memory backend, virtual clock | State machines, identity, ordering, recovery, storage compatibility against fixtures I wrote from the contract | Real Apps Script behaviour, real browser storage limits |
| **Chromium** | Playwright, built single-file app, synthetic backend | DOM behaviour, layout, overflow, flows, theme, reload persistence | Safari/WebKit rendering, iPhone gestures, Home Screen mode, haptics |
| **Safari** | not run | — | — |
| **Real iPhone** | not run | — | — |
| **Apps Script / Sheets** | not run (forbidden for this phase) | — | — |

## 1. Unit / contract: `npm test` → **87 pass, 0 fail** (≈5 s)
Raw: `docs/unit-results.txt`. 87 test cases in 12 files (cancel, contrast, finance, identity, lifecycle, queue, rollback, routing, smart, smoke, storage, view); `contrast` and `rollback` loop over several cases, which `node --test` reports individually.

Highlights: Codex finding 1 (committed valuation + lost response does not lock the app) and finding 2 (empty refresh shows "Refreshing", never "Server still processing") are reproduced as tests; lost response after commit gives soft deadline → waiting, hard deadline → uncertain, same-id replay yields one row; partial batches keep the ack prefix and retain the tail; late callbacks after the hard deadline are ignored; two tabs with a stale expected signature are refused authoritatively; rollback is rehearsed at five interruption points; 1.0 writes only the existing checkpoint format; Smart Sync is off by default.

## 2. Chromium: `node tests/browser/flows.cjs` → **41 pass, 0 fail**
Raw: `docs/browser-results.json`. Covers: no horizontal overflow for Home, Activity, Insights, Wealth and the transaction sheet at 320 / 375 / 390 / 402 / 430 / 1280 px (also in the separate 36-check run during development); empty submit shows errors; save closes the sheet only after the durable write; chip says "1 saved on this device" (never "synced" or "processing"); pending row and status chip; metadata order; Sync Center; sync confirms; three rapid "Save & add another" produce three distinct ids; lost response → "Waiting for confirmation" → uncertain → Check outcome → no duplicate server row; privacy blur; reduced-motion and dark flags; Smart Sync off by default; chart column selection; category sheet; pending survives reload; only `MONO-SYNTH::` keys exist; navigation state; browsing leaves durable storage unchanged; budget, category and valuation reach the server after sync; void queued as a correction; final displayed value equals computed value in reduced and full motion.

### Bugs this phase found by running it (all fixed)
1. Header overflowed at 320 px, and four-option segmented control overflowed.
2. **Bottom-sheet drag captured the pointer on press, so taps on Save did nothing.** Capture now starts only after 8 px of drag.
3. Form field handlers used the wrong `data-in` names, so typed amounts were not stored.
4. Build used string `replace` with a bundle containing `$'`, corrupting the output; now uses function replacers.
5. Segmented indicator was missing in newly opened sheets (invisible active type in dark mode).
6. Chart month labels overlapped; now month-only with the year in the readout.

## 3. Contrast
`docs/contrast-report.txt`: 48 text pairs (incl. hero/duo/wallet-card/dock ink on their gradient stops and bank-name text on cards), both themes. Text ≥ 4.5:1, graphics and focus ring ≥ 3:1. Token-pair measurement, not a per-pixel scan.

## 4. Screenshots (Chromium, synthetic data, 2× scale unless noted)
`docs/screens/`: home light at 320, 375, 402, 430 and desktop (1280); home, activity, insights, wealth dark at 390; activity with a pending item, Sync Center, uncertain outcome, category sheet, wallet sheet, trip sheet, transaction form light and dark.

## Not run / not proven
- Safari, real iPhone, Home Screen web-app mode, touch-gesture feel, haptics, `backdrop-filter` cost.
- Apps Script, Sheets, real latency or quotas, real `google.script.run` error shapes.
- **Insights test 62 (intermittent in v0.9.1) is still OPEN.** The new code has not shown it, but this is a different code base and passing here is not evidence the original cause is understood.
- Dragging a sheet and scrubbing the chart by touch (only taps and clicks simulated).
- Edit-transaction form, notes autocomplete, FX form path, customize-home sheet through the UI (state paths are unit-tested).
- Long-run soak, memory use, very large histories (seed is 24 periods).


## Visual port (prototype v2 look, light + dark)
After delivery the View was re-skinned to the prototype's visual language (greeting, gradient hero with period chips and allocation bar, Savings rate / Net allocated duo with notches, overlapping gradient wallet stack, category-coloured row icons with coloured bank names, floating dock with sliding indicator and lime + button). Data/State layers untouched.
Re-run after the port: unit 87/87, Chromium 41/41, no horizontal overflow at 320/360/430/1280 in both themes (script check), "System" theme now follows the OS (previously never went dark: fixed by resolving `data-theme` in JS plus a build-time `prefers-color-scheme` fallback).
Side-by-side evidence: `docs/screens/compare-light.png`, `compare-dark.png` (left = prototype, right = 1.0).
Known differences from the prototype: en-US number format kept (prototype used id-ID dots); no bell button (no notifications feature exists); sync status chip + settings kept in the header; Income/Expenses buttons added under the duo cards (they open the period detail); Insights keeps the 12-month bar chart; tab is labelled Wealth, not More; Lufga not shipped (Figtree fallback); Chromium only, not Safari/iPhone.


## Visual fidelity restoration pass
- `npm test`: 95/95. Browser flows (Chromium, `tests/browser/flows.cjs`): 66/66, including real-UI Home drag reorder + Reset, Trip card/detail with JPY rate lines, Investment Journey scrub, Activity project filters, font loading.
- Overflow check 320/360/430/1280 px, light and dark: no horizontal overflow.
- NOT verified: Safari / iPhone Home Screen, Apps Script, real devices. Multi-year navigation is not exercised (seed data spans one year, so year arrows are disabled).
- Known gaps: Cash Flow insight, category colour/icon override and name search, Pocket Timeline, wallet depth/scale effect, true cover shared-element morph (card→sheet expand only), covers are illustrations. Lufga has no tabular figures (amounts are right-aligned). Lufga licence must be confirmed before production.

## Sections 16–21
See the latest run below the table in `browser-results.json` / `unit-results.txt`. New unit tests: `tests/pace.test.mjs` (pace arithmetic, fixed commitments, past/missing periods, pulse, suggestions from confirmed rows only, cash-flow reconciliation). New browser block 9: Pulse, clock tick without re-render, Spending Pace, segmented indicator, Cash Flow, View Transition path, rolling digits, render deferred during scrub, smart entry, unsaved-input guard (Escape and swipe), rapid double submit, Save & add another, truthful pending status.

Final run for sections 16–21: `npm test` 100/100; browser flows 86/86 (Chromium); no horizontal overflow at 320/360/430/1280 px in light and dark on Home, Insights, Cash Flow and the transaction form. Safari, iPhone Home Screen and Apps Script were not run.
Bugs found by this pass and fixed: CSS class collisions (`.pulse` sync dot, `.pace` progress track) renamed to `fpulse` and `spacecard`; bottom-sheet swipe swallowed the Customize drag handle.

## Brief sections 21–43 final run
- Unit/integration: `npm test` 101/101 pass (adds xlsx test).
- Browser (Chromium/Playwright): 96/96 pass, no page errors (adds block 10: Income widget, investments actions, category colour override, comparison card, tab-return overview, cover picker, persistence across reload, xlsx download).
- Overflow 320/360/430/1280 × light/dark: OK.
- NOT verified: Safari/iPhone, real keyboard, Apps Script, 60/120 fps (no device measurement), Excel opening of the .xlsx.
- Insights test 62 remains OPEN. Loss of uncertain direct-operation state after reload remains an integration blocker.


## Final freeze run (design-freeze phase)
Environment for every browser result: Chromium (Playwright), synthetic backend, virtual clock. **Not** Safari, not a real iPhone, not Apps Script.

| Suite | Result | Notes |
|---|---|---|
| `npm test` (unit/contract) | **105 / 105** | adds default-FX payload regression, cover-photo sanitising, donut geometry, digit cells |
| `tests/browser/flows.cjs` | **96 / 96** on the Lufga build and **96 / 96** on the open-font build | font test checks Lufga only when the build declares it |
| `tests/browser/journeys.cjs` | **50 / 50** on the Lufga build run earlier in this phase and **50 / 50** on the open-font build | see list below |
| `tools/overflow.cjs` | 8 / 8 (320, 360, 430, 1280 × light, dark) on both builds | Home, Activity, Insights, Income, Category Detail, Wealth, Trip (total/daily), Wallet, Investment, Customize, Settings, form with an 11-digit amount |

Journeys covered (`journeys.cjs`): expense create and edit (note-only, amount-only, combined refused without losing input); income create and edit; transfer (neutral for Available); Notes autocomplete; numeric input and Save reachability with the keyboard inset; credit-card purchase and settlement; pocket allocation and release; investment contribution and detail; bill payment and "(paid)" marker; foreign-currency trip expense; Income/Expenses Insights; category and transaction detail; theme switching; privacy mode; Trip Total/Daily toggle; monthly bar entrance vs no replay; pocket name/target edit. Plus: 8 rapid mode toggles, 10 rapid tab taps, 8 rapid donut taps; stable digit width (equal widths, < 2.5 px shift while rolling); reduced motion (no running animations); touch-emulated drags on the daily chart, monthly bars, donut and a dirty form sheet (CDP touch events).

### Real defects found and fixed by this pass
1. **Foreign-currency expense saved as Rp 0 / refused** when the rate field was left at the project's default (draft rate was empty, only the input displayed it). Fixed in `toDraftPayload`; unit test added.
2. **Editing amount and note together silently dropped the note** (ordinary route won). Now refused with an explanatory message and both inputs kept; each change is saved on its own protected route.
3. Two broken edits of my own while building (a misplaced template slice emptied `sheets.js`); restored and re-applied, build warnings back to 0.

### Not verified / not run
Safari; iPhone Home Screen; real keyboard; haptics; Apps Script; Excel opening the `.xlsx`; frame rate; pocket restore and edit validation paths in the browser; multi-year navigation (seed spans one year); interpolation values frame by frame (presence and absence of the animations is asserted, not intermediate heights).

### Open
Insights Test 62 (OPEN). Uncertain direct-operation evidence lost on reload (blocker, `CODEX_HANDOFF.md` §4).

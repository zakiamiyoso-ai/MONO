# MONO 1.0 · parity matrix with actual verification status

Rows and IDs follow `FUNCTIONAL_PARITY_MATRIX_VALIDATED.md` (52 rows). This table states what exists in **this synthetic build** and what was actually run. Nothing here claims live, Safari or iPhone verification.

**Implementation labels**
- **FULL** fully implemented in the synthetic environment
- **PARTIAL** partially implemented (the gap is named)
- **BLOCKED** needs live integration (Apps Script / Sheets / device) before it can be real
- **NOT BUILT** not implemented in this build and not blocked by live integration (future work)

**Verification labels** (never merged): **U** unit/contract test (synthetic, Node) · **B** Chromium test (Playwright, synthetic backend) · **V** visual check of a screenshot by me · **—** no automated check. Safari, real iPhone and Apps Script are **unverified for every row**.

| # | Label | What exists | Verification |
|---:|---|---|---|
| 1 | FULL | Cached view first, bounded boot on invalid cache, pending preserved through refresh. | U `storage` (cached startup, invalid checkpoint), `smoke`; B reload keeps pending |
| 2 | PARTIAL | Informational "First-time setup" sheet and failed-start screen. The demo database is always configured. `initializeDatabase` only runs in Apps Script (live integration). | U storage-unreadable start; V |
| 3 | FULL | Available to spend = wallet cash − reserves − card debt − unpaid bills, current period regardless of Activity period. Breakdown sheet. | U `finance` reconciliation; B hero equals sheet |
| 4 | FULL | Income / Expenses / Savings detail sheets; undefined rate when income is zero. | U `finance`; V |
| 5 | FULL | Wallet detail with balance and its activity (destination shown). | B opens sheet; V |
| 6 | FULL | Five most recent items, recorded-time order. | Implemented; no dedicated assertion (—) |
| 7 | FULL | Home donut and legend use the same breakdown selector as Insights. | U `finance` (shared source); V |
| 8 | FULL | Trip Mode card, Customize Home (hide, reorder by grip or arrows, Reset, persisted in `prefs08.home`), per-device widget set. Quick actions are an optional widget, hidden by default. | U layout rules; B reorder, reset, persistence across reload |
| 9 | PARTIAL | Period and filters survive tab changes; 25–24 labels; Category Detail back restores scroll; returning to Insights via the tab bar shows the overview. **Scroll position is reset when switching tabs** (by design in this build; per-tab memory is in BACKLOG). | B navigation, back-scroll and tab-return tests |
| 10 | FULL | Expense, income, transfer, pocket add/release/spend, invest, bill, card payment; bill and card settle by the protected direct route. | U `queue`, `finance`, `identity`; B expense, rapid saves |
| 11 | FULL | Project, foreign amount, FX rate (default rate now applied when the field is untouched), IDR conversion; trip date limits enforced by the synthetic server. | U `finance`, `view` (default-rate regression); B foreign expense through the form |
| 12 | FULL | Ordinary correction keeps identity and expected signature. | U `finance`; B amount edit changes Available by the difference |
| 13 | FULL | Note / category / context edits via the metadata route; closed period allows note only. Changing an ordinary field and a note together is refused with both inputs kept (they are different protected routes). | U `finance`; B note edit; B combined edit refused without loss |
| 14 | FULL | Void keeps history; queued as a protected correction. | U `finance`; B void queued |
| 15 | FULL | Undo and cancel with server fencing; no cancel for uncertain non-creates. | U `cancel` (8 tests); B undo path not exercised |
| 16 | FULL | Save & add another keeps the sheet open after durable write, fresh id, input kept on failure. | U `identity`; B three rapid saves, distinct ids |
| 17 | FULL | Notes metadata, autocomplete chips. Grouped Notes sections stay removed. | B autocomplete offers and fills Notes only |
| 18 | PARTIAL | Historical and budget-only flags carried; balance effects in ledger and synthetic server. UI exposes them under "More options". | U indirectly; no flag UI test |
| 19 | PARTIAL | Add and rename accounts. **Archive wallet is not built: the production archive route is outside this contract and was not invented** (integration blocker). | U `finance` (add/edit) |
| 20 | FULL | Investment detail, history, contribution, valuation (direct route, uncertainty handled). | U `lifecycle`; B valuation reaches server |
| 21 | PARTIAL | Add/release/spend, archive (needs zero balance), **edit name and target, restore archived pockets** (existing `monoEditPocket081`). Create pocket is not built. | U `finance`; B allocation and release; edit/restore: implemented, not browser-tested |
| 22 | FULL | Card purchase and payment; settlement cannot exceed liability. | U `finance`, `routing` |
| 23 | FULL | Bill list, due day, single payment per period. | U `finance` |
| 24 | FULL | One Insights panel with Spending / Income / Context / Allocation; tab kept. | B tab switching; V |
| 25 | FULL | Category drill-down, monthly chart with per-period budget marks, scrub, year chips. **Insights test 62 remains OPEN** (see handoff): intermittent in v0.9.1, not reproducible on this new code, which proves nothing about its cause. | U `finance`; B scrub and sheet |
| 26 | FULL | Over-budget bar, pace marker tied to the selected period. | V; U `finance` budgets |
| 27 | FULL | Grouped Notes sections and drill-down are absent; category lists direct matching rows. | B text assertion (weak: absence only); V |
| 28 | FULL | Income by source and six-period trend. | V |
| 29 | FULL | Context totals with an explicit non-additive note. | V |
| 30 | PARTIAL | Amount and percent budgets, period override, removal, explicit zero. **Median benchmark not built.** | U `finance`; B budget queued |
| 31 | FULL | Group targets (must total 100) with server validation. | U `finance`; B refusal before queueing |
| 32 | PARTIAL | Edit project budget with revision check. **Create project, status, currency, pocket link not built.** | U direct project route |
| 33 | PARTIAL | Edit existing plan lines with expected signature. Adding lines not built. | — |
| 34 | FULL | Daily allowance and average per day. | V (Trip sheet) |
| 35 | BLOCKED | Cover presentation is complete (bundled covers, typography fallback, validated `coverPhoto` rendering). Photo **upload/persistence** needs the real picker and live format/size validation; the Photo option stays disabled. | U `view` (photo URL sanitising); B cover picker |
| 36 | FULL | Excel workbook export (`.xlsx`, store-only OOXML writer) plus CSV per project. Opened by structure tests only, not in Excel. | U `xlsx` (zip CRC, parts, escaping); B download |
| 37 | PARTIAL | Add, rename, archive, restore categories. Bulk add not built. | B add queued; U `finance` |
| 38 | FULL | Per-category icon, colour and name as device preferences; consistent in Budgets, Insights, Activity, forms, management. | B override applies in Insights and form; reload persistence |
| 39 | FULL | Add, rename, archive, restore contexts. | U `finance` (route); UI not exercised in B |
| 40 | FULL | Starting Point via the direct route with the expected-position check. | U `lifecycle` |
| 41 | PARTIAL | Language (stored only, English strings), manual/interval sync, Smart (off by default), vibration, motion. Shortcuts not built. Vibration unverifiable here. | U `storage` prefs, `smart`; B toggles |
| 42 | FULL | OOXML workbook export (see 36). | U `xlsx`; B download |
| 43 | FULL | Status from the per-operation model: Refreshing, Waiting for confirmation, uncertain; never "server processing". | U `lifecycle`, `view`; B lost-response flow |
| 44 | FULL | Sync Center with ids, ages, per-operation actions, last verified, checkpoint provenance. | U; B; V |
| 45 | FULL | Check outcome, same-id retry, open rejected draft, dismiss archive. | U `cancel`, `lifecycle`; B check outcome |
| 46 | PARTIAL | Private queue export (queue, archives, markers, recovery) as JSON. Omits the ACK checkpoint, like v0.9.1. | — |
| 47 | BLOCKED | Smart toggle, byte-exact prefix and full fallback work against the synthetic backend. Real wire bytes need live verification. | U `smart`; B toggle |
| 48 | PARTIAL | Request tickets, soft/hard deadlines, late-callback isolation. Backoff schedule is not built. | U `queue` late callback |
| 49 | FULL | Storage unreadable / quota / scope change handling. | U `storage`, `rollback` |
| 50 | FULL | System, light, dark; measured contrast on 25 token pairs plus graphics ≥ 3:1. | U `contrast`; B switch; V |
| 51 | FULL | Hide amounts blurs every `.sensitive` value, including new components. | B |
| 52 | FULL | Rolling numbers in stable digit cells, FLIP lists, sliding segmented controls, shared-element sheets, circular reveal, gesture sheet, chart scrub, monthly bar interpolation, donut selection, scroll-aware header, reduced motion. Device-only checks remain (see TEST_RESULTS). | B final values in both motion modes; stable-width test; reduced-motion test; touch gestures. Safari/iPhone: not run |

**Tally (first label per row):** FULL 38 · PARTIAL 12 · BLOCKED 2 · NOT BUILT 0

Rows with no automated check at all: 6, 28, 29, 33, 34, 46. Rows touched only by unit tests, never through the UI: 15, 39.


## Restoration pass
Not built: Cash Flow insight, category colour/icon override, Insights name search, Pocket Timeline. Synthetic only; no production behaviour changed.

## Sections 16–19
| Feature | State | Notes |
|---|---|---|
| Spending Pace | Built (Insights, Expenses) | `selectors.spendingPace`; fixed commitments = categories that carry a configured bill (the only fixed/discretionary signal in the data); no forecast; no unnecessary warnings |
| Financial Pulse | Built (Home widget, hideable) | `selectors.financialPulse`; max 4 lines; over-budget, vs same day last period, largest rise, bills due within 7 days, pocket progress, trip budget |
| Smart Transaction Entry | Built | `selectors.suggestEntry` from confirmed local rows; optional, labelled, applies only on request, never overwrites a user choice, never submits; Save & add another keeps type/account/date/context/project |
| Cash Flow | Built (Insights › Cash Flow) | Income, spending, net, 6-period grouped bars, comparison, sources, categories, largest transactions. Transfers, card payments, savings allocations, investing and valuation shown apart. No refund/loan classification exists in the validated contract |

## Phase 21–43
Added: category colour/icon styles, trip covers, Income widget, investment summary/Update value, comparison card, Excel export, form field transitions. Still open: transaction editing parity checks, foreign-currency entry polish, direct-operation recovery, durable uncertain evidence.

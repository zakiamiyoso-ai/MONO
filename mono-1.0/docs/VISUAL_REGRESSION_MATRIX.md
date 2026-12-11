# MONO 1.0 — Visual regression matrix (prototype vs 1.0 before vs restored)

Method: the prototype (`MONO_prototype.html`) and the previous 1.0 build were opened in Chromium at 390 px (light and dark) and compared screen by screen. Screens: `docs/screens/v2-*` and `compare-*`.
The prototype's own financial arrays and formulas were **not** copied; every figure below the "restored" column comes from selectors over synthetic records.

| Component | Prototype | 1.0 before | Restoration | Enhancement |
|---|---|---|---|---|
| Typography | Lufga on all text and numbers | Declared but never loaded (system fallback) | Lufga 300–600 + italic embedded (from the owner's prototype), Figtree fallback; `document.fonts` verified in browser test | Fallback chain keeps •, – and ’ (not in the Lufga subset) |
| Home hero | Gradient hero, period chips, allocation bar | Flat card | Gradient hero, chips, allocation bar reconciled to the selector total | Negative availability shown as a shortfall, never clamped to zero |
| Quick actions | Present | Present (redundant with the dock +) | Removed from the default layout | Still available as an optional widget; saved layouts respected |
| Wallets | Overlapping gradient cards | Plain list | Gradient stack, snap scroll, right fade; blu / Jenius / Bibit brands | Wallet detail: period income/spent/transfers, "Show older" |
| Insights chart | Daily cumulative: smooth line, area, dashed previous period, dashed budget, crosshair, floating values, hatched future | Monthly bar chart | Same visual grammar from `dailySeries` | Future/missing days are `null`, never zero; % only when previous > 0; keyboard and pointer scrub; Feb and leap years covered by tests |
| Income | Not designed | Sparkline + list | Expenses / Income segmented control, same chart, sources, drill-down page | No invented income target or budget line |
| Other insights | Context / Allocation | Mixed in page | Selector chips: Context, Allocation, Calendar | Financial Calendar (optional). **Cash Flow not built** |
| Category detail | 12-month bars with per-month budget ticks, over-budget red segment, J/F dashed no-data | Bottom sheet + "Show in chart" | Full page with back, year selector, 12 bars, subcategories, transactions | Scrub + arrow keys; scroll position restored on back |
| Category identity | Colours/icons per category | Generic | Stable colour by category name, icon, budget pace track (pace vs breach) | Filters Highest / Over budget / Remaining. **Colour/icon override UI and name search not built** |
| Activity metadata | `Bank • Category / Subcategory • Tag` | Mostly | Same order, bank-coloured, category icon | Filters: category, context, project (Personal-only never mixes with trip) |
| Trip Mode | Active trip only | Active only | Card with cover, countdown/day counter, before/during/after states, budget/spent/remaining/daily allowance | Upcoming trips discoverable; project detail with cover header, daily spend, by-category, currency section with original amount × stored rate (history never re-priced) |
| Covers | Photos | None | Bundled original SVG illustrations | **Not photography.** Real upload remains behind the integration contract |
| Investments | Static | List | Investment Journey: invested capital vs recorded valuations, scrub | No fabricated prices, no annualised return |
| Home customization | Not present | Arrows only | Drag handle (live neighbour sliding), arrows, toggles, Reset to default | Verified in a real browser; sync does not reset it |
| Savings/Pocket timeline | — | — | **Not built** (no plan data exists; nothing invented) | — |

Defects found and fixed during this pass: fonts not loading; system theme never dark; header/wallet overflow at 320 px; cover images invisible (quote nesting); daily-chart label overlap; contrast on BCA gradient; and the bottom-sheet swipe gesture swallowing the Customize drag handle (sheet closed on drop).

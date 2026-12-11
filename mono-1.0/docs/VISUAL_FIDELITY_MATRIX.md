# MONO 1.0 — Visual Fidelity Matrix (prototype → application)

Method: the user's prototype (`MONO_prototype.html`), the previous preview ("before") and the revised build ("after") were each rendered in Chromium at 390×844, light and dark, with synthetic data. Evidence is in `docs/fidelity/` (`*-proto-*`, `*-before-*`, `*-after-*`, and side-by-side `compare-{home,activity,insights}-{light,dark}.png`).
Status legend — Implementation: Done / Partial / Not done. Verification: **R** = rendered and visually inspected in Chromium, **T** = automated browser/unit test, **—** = not verified. Safari / iPhone / real Apps Script were NOT run.

| # | Reference component | Current implementation | Identified deviation | Required correction | Impl. | Verif. |
|---|---|---|---|---|---|---|
| 1 | Home hero (gradient, Available, period chips, allocation bar) | `screens.js` hero, odometer Available, collapse→breakdown | Number grouping `,` (en-US) vs prototype `.` (id-ID) | Kept en-US by standing rule — intentional | Done | R T |
| 2 | Home wallets / Pockets / Trip cards | "My wallets", "Projects & Travel", "Savings allocation", wallet detail via shared collapse | Prototype toast "Refreshed (simulated)" not copied (sync model is truthful) | None; sync states are explicit | Done | R T |
| 3 | Home widget set | Pulse, wallets, trip, spending, income, recent, budgets, bills, pockets, invest (reorder/hide/reset, persisted per device) | Prototype had no Financial Pulse / Income widgets (additions requested in brief) | — | Done | R T |
| 4 | Dock / nav | Floating dock, moving active pill, centre add button | Prototype tab "More" → our "Wealth" (matches app IA) ; bell button omitted | Documented deviation | Done | R |
| 5 | Activity list | Grouped day headers, metadata order "Bank • Category / Subcategory • Tagging", pending/uncertain chips | Prototype row density slightly tighter | Accepted | Done | R T |
| 6 | Insights Expenses | Hero amount, Expenses/Income sliding control, daily cumulative chart (budget line, previous-period line, hatch for future), pace card, comparison card, category list | Prototype lacks pace/comparison cards (added by brief) | — | Done | R T |
| 7 | Insights Income | Same shell, income accent colour, income sources, no budget warnings | — | — | Done | R T |
| 8 | Daily chart | Draw-in, scrub crosshair + floating value, hatched future days, no replay on filter/sync | No Today marker on historical periods (by design) | — | Done | R T |
| 9 | Monthly category chart | Bars, lime selected, over-budget segment, no-data hatch, scrub | Monthly bar values interpolate (height, over-budget segment, budget mark); entrance plays only on opening a category page | None outstanding | Done | R B (animations present on open, none on period select; frame values not asserted) |
| 10 | Category Detail | Full page (page stack), sticky header, back restores scroll, tab-return shows overview | Full page; donut selection motion now exists on Home (SVG ring, drag/keys/legend focus, rolled centre) | None outstanding | Done | R T |
| 11 | Transaction creation | Circular reveal from +, scrim, drag-dismiss with resistance when dirty, discard confirm, Save & add another tick, per-field transitions, `--kb` inset | Real iOS keyboard not tested (simulated visualViewport only) | Test on device | Done | R T |
| 12 | Wallet detail | Shared collapse from card, hero, ledger | — | — | Done | R T |
| 13 | Savings / pockets | Allocation bar, pocket progress | Pocket timeline not built (no invented plans) | — | Partial | R |
| 14 | Investments | Total valuation, contributions, provider allocation, compact cards, Update value / View details, "Recorded difference" only when valuation exists, no returns | Valuation persistence is synthetic only | Needs backend contract | Done | R T |
| 15 | Trip Mode | Cover picker (4 bundled SVG covers incl. typography fallback), sticky compact bar, KPIs | Cover picker, typography fallback, validated `coverPhoto` presentation (photo scrim, focal position), Total/Daily budget toggle, sticky bar | Parallax declined (scroll cost); photo upload still contract-blocked | Done (upload blocked) | R T |
| 16 | Settings | Export Excel workbook, category style, device prefs | — | — | Done | R T |
| 17 | Customize Home | Grip drag + arrows + checkboxes, Reset, persists across reload | Insertion animation basic | — | Done | R T |
| 18 | Category colour/icon consistency | Catalog-based `catColor/catIcon`, device override, Style sheet; used in Budgets, Insights, Activity, form chips, manage list | — | — | Done | R T |
| 19 | Typography | Lufga + Figtree (Lufga only in the separately delivered preview); animated amounts use stable fixed-width digit cells | Proportional Lufga digits would shift layout | Fixed 0.6em cells, tabular-nums for Figtree; Lufga licence still unconfirmed | Done | R T (equal widths, no shift while rolling) |
| 20 | Dark / light | Token-driven both themes, contrast test | — | — | Done | R T |

Responsive: no horizontal overflow at 320/360/430/1280 in light and dark (Home, Insights, Cash Flow, form) — re-run after this phase.


Final pass: screenshots of the frozen build (light and dark) are in `docs/screenshots/`; fidelity comparisons in `docs/fidelity/`. Only the screen-level deviations listed above remain; none was left unlisted.

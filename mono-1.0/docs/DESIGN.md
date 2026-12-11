# MONO 1.0 · Design (frozen)

Status: **design frozen for engineering acceptance.** This document describes what is implemented in the synthetic build. It separates what is *implemented*, what is *verified* (and how), what is a *live-integration blocker*, and what is an *optional future enhancement*. Nothing unimplemented is described as done.

Direction: Sophisticated Contemporary Fintech (owner's prototype language, Rondesignlab-inspired restraint, Copilot-style hierarchy, Wallet-style continuity). Mobile-first, iPhone Home Screen web app. Inspiration only: no third-party layout, asset or illustration is copied.

## 1. Implemented

### Principles
1. **Numbers are the interface.** Large display figures, quiet chrome, one lime accent meaning "the thing you are on".
2. **Colour carries meaning twice.** Every status/chart colour also has a word, icon or pattern (hatch = no data, dashed line = budget, text "Over budget by …").
3. **Bank colour is identity.** Fixed foreground/background pair per bank in both themes.
4. **Surfaces tell the truth.** One selector feeds hero, summaries, breakdown, chart and history; nothing is drawn from a second calculation.
5. **No generic AI dashboard.** No predictions or unsupported recommendations. Pace, Pulse and Comparison state facts about the selected period only.

### Typography
- Display and UI: **Lufga** (intended, licence unconfirmed) with **Figtree** (OFL) as supporting face and fallback. Lufga is **not** in the handoff package; see `FONT_LICENSING.md`.
- **Financial digits**: animated amounts use fixed-width digit cells (`.dc`, 0.6em) because Lufga has no tabular figures; Figtree uses `tabular-nums`. Width changes only with digit count.
- en-US formatting everywhere (`Rp 1,234,567`). Financial period 25th → 24th, Asia/Jakarta.

### Colour and themes
Complete light and dark token sets in `src/view/tokens.css` (paper `#F1F4EA` / deep green-black `#0F1311`; white vs `#1A1F1B` cards; lime accent; 7 chart colours re-picked for dark). Theme: System / Light / Dark, switchable live. Income uses its own accent (`--cur-line`) in Insights so mode is distinguishable by colour *and* label.

### Components (all in `src/view`)
- **Home** (customizable, persisted per device): Financial overview hero (gradient, rolling Available, period chips), Financial Pulse (≤ 4 factual lines), My wallets, Projects & Travel, Spending breakdown (interactive donut), Income breakdown, Recent activity, Budgets, Upcoming bills, Savings allocation (pockets, archived restore), Investments (valuation, contributions, provider allocation, Update value / View details; no invented returns). Quick actions exists but is hidden by default.
- **Activity**: grouped by day, metadata order **Bank • Category / Subcategory • Tagging**, per-operation status chips (Saved on this device, Waiting for confirmation, Confirmed, Rejected, Cancelled, Outcome uncertain, Needs attention). No grouped Notes sections.
- **Insights**: Expenses/Income sliding control; daily cumulative chart (budget line, previous-period line, hatched future, scrub with floating values); Spending Pace (facts, explicit not-a-forecast note); Comparison card (equivalent elapsed days, nominal and %, zero denominators handled); Cash Flow; Context; Allocation; Calendar; category list with consistent colours/icons.
- **Category Detail**: full page (page stack). Monthly bars on one shared scale, selected bar lime, others muted, budget mark, independent over-budget segment, hatch for "no data" distinct from a real zero tick; scrub by touch, mouse or arrow keys; subcategories and transactions follow the selected period.
- **Transaction sheet**: circular reveal from the add button, scrim, drag-to-dismiss with resistance when dirty (asks, never silently discards), keyboard-safe (`--kb` inset), Save and Save & add another always reachable, per-field transitions only for fields that change, suggestion box labelled "Suggested" and never auto-applied.
- **Trip Mode**: cover (bundled illustrations, typography-led fallback, validated `coverPhoto` rendering), sticky compact bar, **Total / Daily budget** segmented toggle, daily spending bars, currency section with stored rates.
- **Customize Home**: grip drag and arrow buttons (accessible alternative), checkboxes, Reset, persisted; no reset on sync, navigation or refresh.
- **Settings**: theme, motion (system / reduce / full), privacy (hide amounts), Excel workbook export, category style, Sync Center, Scenario Lab (synthetic only).
- **Sync chip / Sync Center**: one aggregate derived from per-operation statuses; never "Server processing" unless a response says so.

### Layout
Single column, max 560 px, centred on wide screens; bottom sheets on phones, centred panel from 900 px. Safe-area insets applied.

### Icons
`icons/` holds the Home Screen icon (SVG; PNG 180/192/512/1024). UI glyphs are inline SVG in `src/view/dom.js`.

## 2. Verified (and how)
| Claim | Evidence | Class |
|---|---|---|
| No horizontal overflow at 320 / 360 / 430 / 1280 px, light and dark (Home, Insights, Cash Flow, form) | scripted overflow check | Chromium |
| Contrast ≥ 4.5:1 text, ≥ 3:1 graphics, 25 token pairs, both themes | `tests/contrast.test.mjs`, `contrast-report.txt` | unit |
| Critical journeys (expense/income create+edit, transfer, card purchase+settlement, pocket allocate/release, investment, bill, foreign-currency expense, Notes autocomplete, theme, privacy, Excel export) and their effect on Available | `tests/browser/journeys.cjs`, `flows.cjs` | Chromium, synthetic backend |
| Motion interruption, repeated taps, reduced motion, stable digit width, touch-emulated chart/sheet/donut gestures | `journeys.cjs` | Chromium (CDP touch events) |
| Visual comparison prototype ↔ application, light and dark | `VISUAL_FIDELITY_MATRIX.md`, `docs/fidelity/`, `docs/screenshots/` | rendered and inspected by me |

**Not verified:** Safari, a real iPhone or Home Screen mode, real keyboard behaviour (inset only simulated), haptics, Apps Script, Excel opening the exported `.xlsx`, any frame-rate claim (no 60/120 fps claim is made; motion uses transform/opacity and short height tweens only).

## 3. Live-integration blockers (design-relevant)
- Cover **photo upload/persistence** (`monoCoverLive`): disabled in UI; rendering of a validated `coverPhoto` is ready.
- Lufga web-embedding licence.
- Uncertain direct-operation evidence is lost on reload (see `CODEX_HANDOFF.md` §4); the UI states "Outcome uncertain" only while the evidence exists in memory.

## 4. Optional future enhancements (see `BACKLOG.md`)
Parallax, Pocket timeline, per-tab scroll memory, donut/bar value tooltips on hover, skeleton-to-content transitions, shortcuts, median budget benchmark, bulk category add.

## 5. Behaviour wording (sync)
Allowed: *Saved on this device · Waiting to send · Sending · Waiting for confirmation · Confirmed · Rejected · Cancelled · Outcome uncertain · Needs attention · Refreshing*. Never "Server processing" for work that has not reached the server, never "Syncing 0 changes", never a global "Synced" while anything is unresolved.

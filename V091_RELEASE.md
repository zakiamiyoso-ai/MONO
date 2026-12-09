# MONO v0.9.1 — experience refinement

This release continues v0.9.0 RC1 at `322d356`. The replacement HTML source is pinned to `2138feba6ce33f11bc5542213682855ea96616a6`. The app keeps RC1 financial logic, RPCs, browser storage, recovery, and Smart Sync. The backend is byte-for-byte identical to RC1.

## UAT resolution matrix

| Item | Outcome |
| --- | --- |
| UAT-001 · Notes | Category and subcategory directly list the matching transactions. Grouped Notes and its drill-down are removed. Notes remain on the transaction and autocomplete remains under the input. |
| UAT-002 · Explanatory copy | Removed repetitive page captions, Notes explanations and the budget-bar tutorial. Financial restrictions, recovery and confirmation text remain. |
| UAT-003 · Disclosure controls | Monthly charts, category transactions, subcategory and context breakdowns use visible sections. Advanced input, account actions and settings keep functional controls. Large transaction lists use content visibility where the browser supports it. |
| UAT-004 · Responsive accounts | Investment rows stack identity, amount and actions. Edit opens through the context menu. Pockets and account rows wrap as groups. Tested with synthetic data at 320, 375, 390, 402 and 430 CSS px. |
| UAT-005 · Monthly spending | A visible 12-period chart has a year selector, period highlights, period-specific dashed budget references and an over-budget segment. Taps refresh the detail and transactions without reloading the app. |
| UAT-006 · Metadata | Shared transaction renderer uses source account, category and actual tags. Colors use existing bank pairs, separators are conditional, and transfer destinations are shown separately. Applies to Activity, Home and drill-downs including wallet and investment history. |
| UAT-007 · Liquidity | Tappable Available to spend opens a reconciliation sheet for current liquidity. Selecting a historic period does not substitute historic bills into this figure. |
| UAT-008 · Savings | Savings rate displays the net allocation and period income. The detail reconciles pocket additions/releases and investment contributions and shows the underlying transactions. |
| UAT-009 · Navigation | Main screens use a 210 ms fade with a 5 px move. Category and investment details have directional motion and explicit back/scroll restoration. Main period, tab and Activity filters remain selected. |
| UAT-010 · Transaction sheet | Mobile sheets use a 260 ms entrance and safe-area padding. Save actions stay reachable. Save & add another retains the open dialog and issues a fresh ID after successful local persistence. |
| UAT-011 · Value motion | Available to spend, income and expenses animate from the prior displayed value over 300 ms when state is verified. Individual rows remain steady. Wallet and budget numbers update directly. |
| UAT-012 · Chart motion | Selection highlight, light button transition, Income/Expenses indicator and progress transitions use CSS/WAAPI. The chart redraw is scoped to the Insights panel. |
| UAT-013 · Microinteractions | A restrained press response, notes and menu fades, and a Sync Now indicator tied to active sync. A visible row can fade on confirmed removal. Financial work is independent of animation. |
| UAT-014 · Loading | Show the saved view while refreshing, with layout-matched placeholders reserved for cold starts. Reduced copying and avoided inactive Activity sorting and repeated Recent sorting. Timings remain workload-dependent. |
| UAT-015 · Haptics | Optional supported vibration is scoped to discrete interactions. Native iPhone haptics are unverified. Visual feedback works independently. |

[Synthetic before screenshots](audit/screenshots/v091-before.png) · [Synthetic after screenshots](audit/screenshots/v091-after.png) · [Investment layout at mobile widths](audit/screenshots/v091-investment-widths.png)

The baseline matched the reported layout failure *pattern*: at 320 px the inline value and buttons left a narrow name column. The synthetic multiword name required five short lines. The revised row leaves a deliberate identity column and gives the amount and actions their own rows. The Worthful image was not included in the available attachment, so the chart follows the written specification.

## Financial validation

**Available to spend** is the sum of supported displayed wallet assets (bank, cash and e-wallet) minus pocket reserves, card liabilities and the current period's active unpaid bills. The effective RC1 frontend already looked up unpaid bills by `live.period.period_id`; the selected historical period only controlled reporting. Pocket adds and releases change reserves, not wallet cash. A pocket-funded expense updates the expense and reserve under existing rules. Card payments lower cash and outstanding card liability together. The standard bill route debits an eligible wallet and a paid bill is removed from the unpaid list. The package retains each of these rules.

One synthetic fixture started with Rp1,200,000 combined wallet balances, including Rp200,000 cash. It then posted a Rp50,000 card purchase, Rp20,000 partial settlement, Rp40,000 pocket reservation and Rp40,000 bill payment. Both the Home metric and the drill-down reconciled to **Rp1,140,000 wallets − Rp40,000 reserves − Rp30,000 card liability − Rp0 unpaid bills = Rp1,070,000**. Selecting a historical reporting period preserved that result and the underlying four posted rows. The five available totals were Rp1,160,000 before writes, Rp1,110,000 after the purchase, Rp1,110,000 after settlement, Rp1,070,000 after the pocket reservation, and Rp1,070,000 after paying the already-budgeted bill. Locally projected changes can affect a view. The breakdown labels pending or uncertain state where applicable.

**Savings rate** preserves RC1's net allocation formula: pocket adds minus pocket releases plus investment contributions, divided by income in the selected Jakarta period. Transfers are excluded. Ordinary investment transactions and historically logged allocations are included consistently with RC1. There is no dedicated investment withdrawal transaction in the current backend. With zero income the rate is unavailable. Negative allocations and rates above 100% remain visible as numbers while the visual fill is bounded. The synthetic checks verified zero income, −50% and 200%.

Chart amounts reflect the existing category budget usage rule, which excludes pocket-funded spending. The transaction list still shows relevant pocket-funded records, labeled separately when present. Past budget marks use explicit period overrides. The current period can use its recurring default. The schema has no effective-date history for defaults, so there is no retroactive budget mark when historical evidence is unavailable. Empty periods inside the recorded tracking span show zero; earlier or future periods outside that span show unavailable.

## Regression and performance evidence

| Suite | Result |
| --- | ---: |
| Original frontend | 25/25 |
| Original backend | 13/13 |
| Expanded synthetic Chromium audit | 67/67 |

Synthetic data and headless Chromium were used. Existing risk and finance assertions were preserved. The audit runs with reduced motion to keep background-tab action timing independent of the compositor. A dedicated case exercises the full-motion sheet and verifies the reduced-motion opt-out. The old test for opening the removed Notes aggregate now verifies the directly filtered transaction rows. New tests cover five viewport widths, account grouping, historical budget evidence, period drill-down, real/missing/multiple tags, reduced motion, open-dialog rapid entry, scroll restoration and financial reconciliation. Existing recovery and Smart Sync cases remain in the audit.

Three local timing passes at a 390 px viewport compared the same synthetic wallet histories against v0.9.0 RC1. Each pair is baseline → v0.9.1 in milliseconds. Home and Activity use medians of three synchronous renders per pass. Startup and local Save are single samples per pass. Both versions used zero server calls during cached startup and local Save.

| History | Phase | Pass 1 | Pass 2 | Isolated pass |
| ---: | --- | ---: | ---: | ---: |
| 1,000 | Cached startup | 705.9 → 506.5 | 686.1 → 666.7 | 184.4 → 184.1 |
| 1,000 | Home render | 84.5 → 11.2 | 18.3 → 41.5 | 9.6 → 6.8 |
| 1,000 | Activity render | 236.4 → 97.1 | 75.5 → 179.1 | 61.2 → 46.1 |
| 1,000 | Local save | 107.0 → 19.7 | 14.4 → 56.6 | 24.5 → 16.4 |
| 5,000 | Cached startup | 409.0 → 659.3 | 312.3 → 785.9 | 141.5 → 164.5 |
| 5,000 | Home render | 10.4 → 41.3 | 34.7 → 38.5 | 7.2 → 7.5 |
| 5,000 | Activity render | 650.8 → 658.5 | 387.8 → 524.8 | 253.3 → 172.5 |
| 5,000 | Local save | 60.4 → 102.7 | 31.2 → 84.0 | 26.1 → 25.0 |

The isolated pass ran without simultaneous audit suites. It had faster Activity rendering, while its 5,000-row startup sample remained slower. Earlier passes ran with other browser tests and showed broad variation. No measured startup performance improvement is claimed.

Timing is from an intercepted local page, without requesting Apps Script. This is no evidence of faster iPhone rendering or network latency. The implementation skips sorting invisible Activity rows, avoids a redundant cache clone, and reuses the Recent ordering for an unchanged transaction array. The large synthetic workload is still sensitive to Chromium scheduling and contains many visible Activity records in one period.

## Install and roll back

Once isolated iPhone and Apps Script acceptance succeeds and a production upgrade is approved, save a private copy of the existing `Index.html`. Account for in-flight writes, reconcile uncertain outcomes by request ID and export recovery data privately if available. In the existing bound Apps Script project replace **only `Index.html`** with the complete v0.9.1 file. Keep RC1 `WebApp.gs`, existing `Code.gs`, manifest, script properties, workbook and browser storage. Save and choose **Deploy → Manage deployments → Edit → New version** on the current web app to retain the existing deployment URL. No database initialization or schema migration is needed.

If the installed backend revision is unknown, establish that it matches RC1 first. The repository backend comparison is exact. This task did not inspect the production deployment or workbook. Preserve the original browser context to avoid depending on an unverified storage migration.

For a frontend rollback, pause new entries and account for in-flight outcomes. Restore the saved **v0.9.0 RC1 HTML** as a new version of the same deployment, while retaining its matched backend and live workbook. Preserve queues, archive data and server cancellation evidence. A workbook restore or a rollback past RC1 needs separate review. Smart Sync stays opt-in with its existing default.

Real iPhone Safari, Home Screen startup, visual viewport while the keyboard is open, reduced motion and Apps Script runtime remain manual acceptance checks. No merge, deployment or access to production Sheets occurred.

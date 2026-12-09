# MONO business rules

These rules are verified against the checked-in v0.8.4 source. See [BACKLOG.md](BACKLOG.md) for reported production behavior and [TESTING.md](TESTING.md) for the subset exercised by synthetic checks.

## Dates, periods and amounts

- Financial dates are Jakarta calendar dates in `YYYY-MM-DD`. Periods run from the 25th through the following 24th inclusive and use the month of the 24th as their ID. For example, 2026-11-24 is in `2026-11` and 2026-11-25 is in `2026-12`. Future transaction dates are rejected. A wallet-backed transaction must respect applicable account opening dates.
- Creates and monetary corrections are rejected for closed periods. A correction or void must also respect the original period's closed status. The metadata handler permits a description-only correction in a closed period and blocks category or context changes there.
- The backend validates positive amounts and a positive, bounded FX rate, applies a rate of 1 for IDR, and stores the original amount, rate and rounded IDR equivalent. Foreign currency is for expenses in travel projects, with an explicit exception for an existing replacement with unchanged currency and project. Descriptions are trimmed and validated. Categories must match transaction type and workspace. Tags are deduplicated, and already-linked archived tags may be retained where the handler permits.

Source functions `monoPeriodForDate_`, `monoBuildTx07_`, `monoEditTxMeta081`, and the client `period07` and `apply08`. [Code.gs.reference.txt](Code.gs.reference.txt) · [WebApp.gs.txt](WebApp.gs.txt) · [Index.html](Index.html)

## Financial effects

| Transaction | Verified behavior |
| --- | --- |
| Expense or bill | A live expense debits the funding wallet or card account. A bill debits a wallet and marks the linked bill paid for that period. A second effective payment for the same bill and period is rejected. |
| Income | Live income credits its wallet. |
| Transfer | Moves the same IDR amount between distinct eligible wallets. |
| Card purchase and repayment | The card purchase contributes to the card liability. A repayment debits a wallet, credits the card account, and settles a selected purchase or opening balance. The payment date must be valid for the purchase, and total repayments cannot exceed the original obligation. Card overpayment is rejected. |
| Pocket funding and release | Changes a pocket reserve against its linked wallet. A pocket-funded expense draws down the pocket and charges the chosen funding account. Recalculation rejects negative pocket balances and reserves above wallet balances. Archived pockets must have zero balance. |
| Investment | A contribution debits its wallet and credits the investment account. Holdings incorporate contributions after the latest valuation according to transaction date and ordering. Replacing a contribution already reflected in a valuation is restricted. |
| Historical and budget-only entries | Historical records represent amounts already reflected in opening balances or valuations where applicable. They bypass the corresponding live account or reserve effects. Historical income or expense and allocations have separate date and linkage rules. Historical pocket adds and releases still contribute to period allocation totals. Budget-only project expenses must have no wallet or pocket linkage. |

Source functions `monoBuildTx07_`, `monoLiveCalcCore082_`, `monoValuationLive` and the client `apply07` and `apply08`. [WebApp.gs.txt](WebApp.gs.txt) · [Index.html](Index.html)

## Corrections, deletion and replay

- **Ordinary financial corrections** apply to expense, income or transfer without card, pocket, bill or purchase linkage. `monoEditOrdinary083` verifies the expected signature and preserves the transaction ID, original creation time and replacement linkage. The recording time uses the original recording time or falls back to the original creation time for older records. A date-only edit recomputes the reporting period while preserving monetary effects. A void sets the stored row to `VOID`, removing it from the effective view. The client validates against cached closed periods before queuing this path.
- **Linked financial corrections** are subject to online validation. The online replacement or void uses a new request ID and points to the original. Older rows remain in Sheets. The effective view excludes replaced or void rows. A correction or removal that leaves a repayment linked to a missing purchase or makes aggregate settlements exceed the purchase is rejected by recalculation.
- **Metadata edits** can update description, category or contexts in place with signature checks. They leave account effects unchanged. Legacy signatures normalize whitespace around the description field only.
- **Pending work** is a local projection. Ordered ACKs and a durable local checkpoint govern removal of confirmed entries. The server deduplicates transaction creates by transaction ID and tracks other queued ACKs by queue ID. A normal Pending badge before reconciliation does not imply the server rejected the operation.
- **Financial Starting Point** records adjustments in Settings and recalculates the position while preserving the transaction rows. The generic opening reset is disabled.

Source functions `monoEditOrdinary083`, `monoSaveLive`, `monoEditTxMeta081`, `monoEffectiveLive_`, `monoSync08` and `monoStarting07`. [WebApp.gs.txt](WebApp.gs.txt) · [Index.html](Index.html)

## Budgets and projects

- A period-specific category budget overrides its recurring default. Category limits can be an IDR amount or a percentage of personal period income. Zero is an explicit active limit. Remove deactivates the target and does not change transactions or balances.
- Category actuals include eligible personal expenses and bills, including children in a parent roll-up, and exclude project and pocket-funded spending. Planned totals use the parent's limit when present or the configured child limits otherwise. Existing financial-group targets are separate and must total 100 percent when configured.
- Project expenses use project categories. Project budget lines carry IDR limits and daily-allowance flags. The project budget editor totals line allocations and preserves an unallocated line for undistributed funds.

Source functions `monoBudget083`, `monoConfigLive`, `monoProjectPlan083`, `categoryActual083`, `categoryPlanTotals083` and `projectView083`. [WebApp.gs.txt](WebApp.gs.txt) · [Index.html](Index.html)

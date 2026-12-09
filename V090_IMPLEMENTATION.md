# MONO v0.9.0 integration candidate

Branch `feature/mono-v090` starts from Phase 1B commit `97a7093`. [PR #3](https://github.com/zakiamiyoso-ai/MONO/pull/3) was open against `main` at branch creation. The integration PR against `main` includes that unmerged foundation. Review Phase 1B first or review it as part of this PR. No separate published UI branch was present. The existing period selector, Income/Expenses tabs, context model and note suggestion index were reused.

## Defect resolution

| Defect | Result in synthetic tests |
| --- | --- |
| MONO-01, MONO-02 and MONO-07 | Existing missing-callback, immutable retry, stale editor and cancellation-fence regressions pass. |
| Held correction and metadata ACK | A dependent protected correction can be explicitly fenced under the script lock when the server has no START or ACK. It is archived before the queue advances. Conflicting metadata payloads cannot reuse a new ACK. Older metadata receipts require the requested effective metadata to still match. Tests 48, 51 and 52. |
| MONO-03 | Card opening dates come from the existing Accounts table. Local creates validate against them. A snapshot without a card date requires refresh for new card creates. Previously queued entries remain readable. Test 07. |
| MONO-04 | A second tab adopts the verified shared checkpoint before replaying after queue removal. Test 13. |
| MONO-05 | New valuation and contribution rows use monotonic timestamps within the same investment and financial date, under the script lock. Previously recorded timestamps and accounting rules are preserved. Tests 14 and 55. |
| MONO-06 | The open editor rechecks Remove eligibility after the snapshot changes, preserving its current field values. Test 22. |
| MONO-08 | Unresolved direct writes, queue entries and rejection archives affect visible sync status. Tests 32 and 53. |
| MONO-09 | A rejected-only response does not advance the confirmed sync timestamp. A successful, explicitly requested empty sync verifies a fresh server view. A partial batch advances the time only when it verifies an acknowledged prefix. Test 33. |

## Product completion

| Area | Candidate behavior |
| --- | --- |
| Synchronization | Settings → Synchronization shows last confirmed sync, oldest pending age, counts, transaction details, Sync Now, Check outcome, Retry, resolution, and private export. In-flight and attempted operations are shown separately. A failed response alone keeps the operation uncertain until reconciliation. Confirmed transactions have no extra Activity badge. |
| Home and Activity | Compact branded wallet list with links to individual Wealth rows. The redundant Home quick-action section is hidden. Its preference is retained for compatibility. Widget ordering and visibility settings remain. Recent Activity distinguishes payment source and category. Navigation motion honors reduced-motion and the existing preference. |
| Budget | Spending, budget, remaining amount or excess, and remaining days are visible. The existing dashed marker remains a pace reference. |
| Insights | Income and Expenses tabs and selected period persist through navigation. Category spending is ranked and can be filtered to over-budget categories. Monthly vertical charts cover recorded financial periods across available history. Category charts mark available budget values. |
| Context and categories | Existing tags, including Office when configured, have totals, category breakdown and transaction drill-down. Parent categories with subcategories show an expandable breakdown. Leaf categories show transactions and spending trends. |
| Transaction form and Notes | Date and Notes are visible beside the other primary inputs. Workspace and applicable advanced options remain available. Suggestions follow the Notes field and reuse category relevance and recency. Notes list totals, frequency, average, latest date and transaction drill-down. Both save actions retain their existing dispatch and recovery behavior. |
| Investments | Per-investment detail shows current value, invested capital, unrealized gain or loss when calculable, linked contributions, and valuation history. The separate insights accordions are removed. |

[Before screenshots](audit/screenshots/v090-before.png) · [After screenshots](audit/screenshots/v090-after.png). These are 390 × 844 Chromium views of synthetic fixtures. Layout checks also ran at 375 and 430 px. The native host frame, fonts and Home Screen lifecycle can differ on iPhone.

## Test and integrity evidence

| Suite | Final result |
| --- | --- |
| Original frontend `python test_frontend.py` | 25/25 |
| Original backend `node test_backend.js` | 13/13 |
| Expanded synthetic Chromium audit `python audit/test_core_stability.py` | 55/55 |

Tests 51–55 cover held corrections, metadata ACK identity, Sync Center reconciliation, mobile product navigation and investment cutover. No original assertions were weakened.
- Synthetic assertions cover wallet balances, card liability, physical and effective transaction rows, dates, periods, stable IDs, replay, cancellation and no extra ledger postings for exercised transactions.
- Legacy timestamps are read as stored. Historical ties within the same second can remain ambiguous. No row is rewritten to infer intent.
- A legacy attempted correction without authoritative execution evidence may still need manual reconciliation. Browser storage can be lost externally. The reported Home Screen missing marker after force-close means a local save must be treated as device-only until verified. The cause of that missing marker is unconfirmed.

## Files and commits

| Commit | Scope |
| --- | --- |
| `d88b355` | Resolve protected held corrections and bind metadata ACKs in `Index.html`, `WebApp.gs.txt` and the audit tests. |
| `228a7d8` | Fix the six core defects in `Index.html` and `WebApp.gs.txt` and convert their audit cases to passing controls. |
| `0d3e6d6` | Integrate Sync Center, Home and Activity, Insights, Notes, form and investment improvements in `Index.html`. |
| `b63efa8` | Add final product and investment tests and preserve legacy queue replay and export compatibility. |

The documentation commit updates `ARCHITECTURE.md`, `BACKLOG.md`, `CHANGELOG.md`, `DEFECT_REGISTER.md` and `TESTING.md`, and includes this report and the two synthetic screenshot sheets. The spreadsheet schema reference and original test files are unchanged.

## Isolated DEV verification

1. Create a new blank Google Sheet named MONO v0.9.0 DEV. From that spreadsheet choose **Extensions → Apps Script**. Use this newly bound project with its own script properties.
2. Paste `Code.gs.reference.txt` into `Code.gs`. Add a script file named `WebApp` for `WebApp.gs.txt` and an HTML file named `Index` for `Index.html`. Save the matched files from the same commit.
3. In the editor run `initializeDatabase` once in the blank DEV workbook. Confirm the generated `MONO_DATABASE_ID` belongs to that workbook. Initialize and complete onboarding with synthetic wallet, card and investment values.
4. Use **Deploy → Test deployments → Web app** and copy the DEV URL. Use an account with access to the isolated project. Open on iPhone Safari and, where the test URL supports it, add a separately named Home Screen icon. If standalone launch requires a restricted web app deployment, use a deployment of the isolated DEV project only.
5. Repeat the [iPhone capability diagnostic](audit/iphone-dev/README.md). In the synthetic MONO app, verify Save and Save & add another, a card correction across the 24th/25th, a pending request after backgrounding, a reload during recovery, an Undo race across tabs, and force-close/relaunch while an operation is pending. Check authoritative DEV transaction identities, row counts, wallet balances and liabilities. Preserve the queue while investigating any missing marker.

## Rollback and release limits

Keep the v0.9.0 backend active while clients that can send v0.9.0 work, fences or unresolved operations exist. Preserve private exports, pending entries, holds, transaction notes, ACK data and server fences. Stop new writes and account for in-flight requests and old tabs before evaluating a rollback. Only restore compatible HTML against the retained backend after reconciling active requests and dependency holds. Older HTML does not expose the v0.9.0 Sync Center or confirmed-sync key. An older backend can ignore newer evidence or issue second-precision investment writes, so rolling back both files requires a separate compatibility assessment. See [Phase 1B rollback matrix](PHASE_1B_REMEDIATION.md).

No schema change or storage reset is required. Immediate Sync, quota tuning, and production readiness remain separate. No live Apps Script or Google Sheets validation was performed for this candidate.

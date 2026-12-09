# MONO engineering guidelines

MONO is an existing personal finance application used daily from an iPhone Home Screen. Maintain it incrementally. Never rebuild it from scratch. Follow [ARCHITECTURE.md](ARCHITECTURE.md), [BUSINESS_RULES.md](BUSINESS_RULES.md), [TESTING.md](TESTING.md), and [BACKLOG.md](BACKLOG.md) when making changes.

## Priority order

1. Financial integrity
2. Transaction reliability
3. Synchronization stability
4. Backward compatibility
5. Performance
6. Usability
7. Aesthetics

## Invariants and scope

- Preserve existing features, financial behavior, transaction history, user preferences, and MONO's visual identity.
- Preserve Apps Script compatibility, RPC and payload contracts, the Google Sheets schema and column order, and the Jakarta financial period from the 25th through the following 24th.
- Preserve local-first behavior, storage keys and scope, and compatibility with pending work and snapshots created by earlier versions.
- Never silently discard pending transactions. Timeouts, HTTP 0, missing responses, rejected operations, and failed local writes require retaining recoverable state and making the outcome visible. Preserve input on failed saves. A transport failure leaves the server outcome uncertain.
- Keep retries idempotent across response loss, replays, reloads and partial failures. Never introduce duplicate transactions or ledger postings. Verify effects on balances, card liabilities, reserves, allocations, and historical reporting wherever applicable.
- Do not access production Google Sheets. Use synthetic data only, including in fixtures, diagnostics, logs, screenshots, and exports. Apps Script integration checks require a separate script and synthetic test spreadsheet with an independently configured database ID. A `/dev` URL alone provides no data isolation.
- Do not deploy automatically. Shipping and merging to main require separate explicit approval. Keep repository source changes scoped to the task.

## Required workflow for fixes

1. Reproduce the bug through its normal entry point using synthetic data. Record the source revision, environment, exact steps, initial state, expected result and observed result.
2. Add a regression test that fails before the fix. Make the assertion distinguish the reported symptom from an expected Pending or validation state.
3. Identify the root cause from source and reproduction evidence. Record competing hypotheses separately and qualify runtime behavior the available harness cannot demonstrate.
4. Implement the smallest safe fix. Retain current storage, schema and RPC contracts and reuse existing financial validation.
5. Run the new regression and the full relevant existing checks. Report the actual execution environment, results and any coverage gaps.
6. Verify financial integrity before and after, including retry and reload where relevant. Compare transaction ID or replacement chain, order and count of effective and physical rows, amount and FX, reporting periods, balances, linked records, and pending IDs. Confirm that rejected operations leave the previous financial state intact.
7. Obtain code review and provide rollback instructions before release. Identify the exact known-good frontend/backend pair, persisted-state compatibility, expected recovery behavior and validation steps. Before restoring a version that cannot read the current checkpoint, establish a safe reconciliation path for in-flight or pending work.

Keep queue backups private. During recovery, retain raw queue records and ACK checkpoint information. Establish whether each uncertain write reached the server before replaying, undoing or explicitly discarding it. Preserve existing user data and avoid storage resets or database initialization as troubleshooting steps. See the version-specific rollback notes in [CHANGELOG.md](CHANGELOG.md).

# Phase 1 transaction recovery

The [Phase 1B remediation](PHASE_1B_REMEDIATION.md) supersedes this initial candidate’s rollback and rejection-recovery instructions.

This initial Phase 1 change addresses MONO-01, MONO-02 and MONO-07. It is based on merged audit revision `8eb6264`. The interval and manual sync modes remain in use.

## Causes and changes

| Defect | Cause | Implemented behavior |
| --- | --- | --- |
| MONO-01 | A missing direct RPC callback left the editor and online-write counter busy indefinitely. | `recoverTx085` persists the complete intent and request ID before dispatch. `txRpc085` releases the editor after 45 seconds and ignores callbacks delivered after that deadline. A response error also leaves the saved request available for outcome checking after reload. |
| MONO-02 | The dialog reused an ID and the backend treated any matching ID as success, even when the new payload differed. | `monoBuildTx07_` compares a normalized immutable signature. New rows keep it in existing transaction notes, including through an ordinary in-place edit. An authoritative read under the script lock checks current effective state. The frontend verifies the returned effect and checkpoints it before showing success. Different payloads, mismatches and superseded rows never produce a success toast for the new intent. |
| MONO-07 | Undo checked page-local busy state and could remove a queue record that a different tab had submitted. | The ordered queue writes shared attempt markers before RPC dispatch. Web Locks coordinate same-origin admission and destructive changes. Undo refuses an attempted entry. For a queued transaction create, any successful cancellation also requires a server-side fence proving the ID has no posted row and cannot post later. An ambiguous or already-posted result leaves the entry intact. |

## Lifecycle before and after

Before Phase 1, a linked edit went directly to Apps Script and existed only in the open dialog until the callback. An error let the dialog resubmit a changed payload under the same request ID. A different tab could remove a pending create while the server was committing it.

In Phase 1, a direct transaction first records its immutable payload under the existing storage scope. If the app crashes or loses the callback, the same Home Screen installation can reload that record. A read-only outcome check classifies the attempt. When no row is found, the original call could still arrive. Only an explicit **Retry original** can submit again, and it checks the outcome before sending the identical payload. A definitive rejection is recorded under the same script lock that guards the transaction write, so a late invocation cannot turn it into a commit. Only a matching live effect or verified void is confirmed. Confirmation still requires successfully saving the returned snapshot locally.

Queued operations preserve their IDs, order and ACK checkpoint behavior. A storage error before dispatch leaves pending items intact. The queue and direct writes are gated while a direct request needs reconciliation. Existing queue records and the v0.7 `{at,p}` shape remain readable. The original replay validation and 25th–24th financial periods are unchanged.

## Existing unresolved transactions

1. Stay in the same browser profile, origin and Home Screen installation. If available, use **Settings → Synchronization → Export pending queue** and keep the file private. The Phase 1 export includes the raw direct intent and recorded queue attempts. An export from an older version might contain only queued entries. It cannot prove whether a direct edit posted.
2. For a Phase 1 direct intent, choose **Check transaction outcome**. An exact confirmed result refreshes the local view. A superseded result shows that the original posted and the effective transaction has since changed. Reopen the effective record before submitting a new correction. A rejected result releases the form for a fresh request ID. For a missing result, retain the record and use **Retry original** only after reviewing the preserved intent. A conflict or unreadable record needs separate review.
3. For a pending purchase, keep its original queue and request IDs. Review the head and its dependents, then use the existing safe ordered sync path. Never create a second transaction to replace a missing Activity row. Undo cannot cancel an attempted transaction. An explicitly rejected create can be discarded only after the server has fenced that ID. A rejected non-create mutation requires separate reconciliation because Phase 1 cannot prove that it made no changes.
4. For an older unresolved direct edit without a saved request record, do not infer that a missing row means it was never submitted. Preserve the export and transaction details for authorized review of the effective transaction and replacement history. Verify dates, period, original and effective IDs, wallet balance, card liability, and any repayment links before changing financial intent.

## Compatibility and rollback

- The Sheets schema, storage scope, transaction columns and ordinary write validation are unchanged. New rows store a request signature in the existing notes JSON. Explicitly stopped transaction IDs use the existing Audit Log. Store both through rollback. Older transactions without signatures can acknowledge an identical verified stored effect. Changed or unprovable legacy requests remain conflicts for review. Additive local keys hold the outstanding direct request and per-item attempts.
- New linked writes and protected Undo require persistent storage and Web Locks. When safe browser coordination cannot be obtained, the app retains the intent and fails closed. Ordinary queued sync remains available in that browser, but destructive actions require supported coordination. Undo of a transaction create now needs a server round trip. This is a deliberate safety trade-off.
- Keep the frontend and backend from this candidate together. Unknown response shape leaves the saved intent unresolved. Old active tabs do not understand the shared coordination markers. Before any approved rollout or rollback, quiesce older pages and validate the upgrade with compatible snapshots and pending work. Real iPhone Home Screen storage and locking still require testing.
- To roll back, first stop new writes, preserve a private diagnostic export, and reconcile all outstanding direct requests and dispatched queues. Verify no legacy or stale client can still replay a fenced ID before restoring a backend that does not enforce the fence. If that cannot be established, keep the recovery-aware backend until a separately reviewed rollback path is available. Restore the matched pre-Phase 1 frontend/backend from `8eb6264` only after those checks. Retain all queue records, ACK markers, signatures and fences. The v0.8.3e rollback bundle has additional limitations around current ACK markers and is not the paired target of this change.
- No production environment was accessed to verify this procedure. Browser storage lost externally before commit can still remove the only recoverable copy of a local intent. A previously rendered Activity row may also remain stale across tabs pending MONO-04.

## Durability invariants and phase limits

| Invariant | Phase 1 evidence and remaining work |
| --- | --- |
| A persisted transaction does not silently disappear | Reload, storage failure, and cross-tab cancellation controls protect the exercised recovery records. External storage loss can remove the only uncommitted copy. MONO-04 still affects Activity visibility. |
| Confirmation requires authoritative evidence | Direct confirmation validates the request and effective row or void, then checkpoints. The legacy global sync summary and timestamp still have MONO-08 and MONO-09. |
| Uncertainty stays recoverable and visible | Direct attempt recovery persists across reload and has explicit outcome actions. Broader queue status and older unrecorded attempts remain limitations. |
| Retries do not duplicate effects | Identical create and linked retry controls retain one financial effect. A changed payload under the same ID conflicts. Other mutation-journal failure cases remain audit risks. |
| Dispatched work is not falsely reported undone | Attempt markers guard Undo. A queued create cancellation only completes after the authoritative result fences the unposted ID. |
| A failed operation does not hide valid later intents | Later items stay in the queue, including dependents. The Activity projection can still stop at the rejected head. A later visibility phase must make that state explicit. |
| History and old queues stay compatible | Existing period rules, links and schemas remain. Bundled upgrade and legacy payload tests exercise retained IDs. Old active clients do not honor new browser markers. |
| UI distinguishes locally saved, submitted, confirmed, rejected and uncertain | Scoped direct recovery and safe Undo are implemented. The full Sync Center and queued status treatment remain Phase 2 work. |

## Verification

Run the original Node and Playwright suites as described in [TESTING.md](TESTING.md). At `c254202`, the original suites passed 25 frontend and 13 backend checks. The expanded Chromium audit ran 41 methods with 35 passing and six known failures. The original defect assertions from tests 05, 15 and 31 pass through the new recovery flow. Tests 34–41 cover reload, late callbacks, HTTP 0, immutable retries, persistence and checkpoint failures, cross-tab recovery, server cancellation fencing, legacy rows, supersession, and refusal to confirm a mismatched snapshot. The targeted checks compare period and date, effective IDs, physical row counts, wallet and card amounts, and ledger row counts. The full suite deliberately continues to surface the six unimplemented defect cases in the [defect register](DEFECT_REGISTER.md).

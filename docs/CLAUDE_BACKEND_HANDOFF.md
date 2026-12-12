# MONO backend design handoff

## Baseline evidence

All three files supplied by the operator as their current MONO source match repository commit **be0ee987d83c4b5b1cadd51594062195bf490e3d** after removing outer whitespace and normalizing line endings: Code.gs → Code.gs.reference.txt, WebApp.gs → WebApp.gs.txt, Index.html → Index.html. There are zero line differences after normalization. The WebApp header says v0.8.4; the frontend belongs to the v0.9.1 release. The header alone cannot identify the deployment. The supplied files lack the later icon changes and the versioned valuation endpoints. The production deployment version and manifest were not supplied. Treat be0ee98 as the source-of-record baseline for design and production as unverified until the operator confirms the version behind /exec. [Pinned source](https://github.com/zakiamiyoso-ai/MONO/tree/be0ee987d83c4b5b1cadd51594062195bf490e3d)

## Contracts to use

| Area | Baseline behavior |
|---|---|
| Database | Code.gs defines schema 1.0.0 and opens the configured workbook by its stored ID. Preserve schema, workbook, Jakarta timezone and periods running from the 25th through the 24th. Keep initialization out of upgrades. |
| Boot and read | monoBoot083 returns setup and live at the top level. monoReadLive returns the live object. monoRecoveryCapabilities086 reports the versioned recovery capability. Actual wire has no universal revision or synthetic view wrapper. |
| Ordered batches | monoSync082, monoSyncRecovery086 and opt-in monoSyncSmart090. Six entries maximum through guarded routes, with an in-order acked prefix of IDs. A failed item refers to the next item; busy can have no live view. Keep Smart Sync off by default. |
| Transactions | Creates use their original ID and immutable payload. Ordinary edit/void and metadata updates have distinct signatures and routes. Linked card corrections use monoSaveRecovery086 and authoritative lookup using monoCheckTxRecovery085({p}). Preserve predecessor, purchase and payment links. |
| Uncertain outcomes | A deadline or missing record is no cancellation proof. monoCheckQueueRecovery086 and cancel paths can write server fences. Preserve START/STOP, ACK evidence, pending IDs and rejection archives. Reconcile before conflicting writes and use only original immutable intent for an eligible retry. |
| Storage | doGet injects the workbook hash; the client uses mono07:<scope>:. Keep legacy snapshot and ACK fields, q:, attempt085:, txRecovery085, rejected086:, review086: and prefs08. Verify the checkpoint before cleanup. DEV uses a separate scope. |
| Metrics | Index.html liquidity091 uses current-period wallets minus pocket reserves, card liabilities and unpaid active bills. Savings uses pocket adds minus releases plus investment contributions, divided by selected-period income, with undefined rate at zero income. Confirm the requested standalone Available Cash definition and data availability rules before publishing METRICS.md. |
| Direct mutations | Valuation, Starting Point, project settings and cover have distinct validators and recovery needs. The baseline does not offer monoSaveValuation100 or monoCheckValuation100. Those exist on e3fbbeb as an additive candidate. Starting Point and project receipt/restart design remain open. |

[Phase A contract and evidence](https://github.com/zakiamiyoso-ai/MONO/tree/b148d9e/docs/phase-a) · [Valuation prerequisite](https://github.com/zakiamiyoso-ai/MONO/tree/e3fbbeb) · [DEV integration and parity gaps](https://github.com/zakiamiyoso-ai/MONO/blob/dc7b3c5/docs/MONO_1_DEV_RELEASE.md)

## Task for Claude

Revise BACKEND_DESIGN_MONO_1.0.md using the pinned baseline. Clearly label existing RPCs, candidate additions and still-proposed endpoints. Specify request/response shapes, receipt and lock ordering, metric data provenance, migration/rollback and tests for late replies, partial writes and outstanding work. Reuse the valuation prerequisite rather than designing a competing protocol. Keep the approved UI and separate the synthetic, Apps Script DEV and production profiles. Record the missing manifest/deployment confirmation as an explicit assumption. Prepare design only and use synthetic data. No production access or deployment.

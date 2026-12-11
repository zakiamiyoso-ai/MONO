# MONO 1.0 release parity gate

This review uses v0.9.1 at `be0ee98`, Phase A's 52-row matrix, the supplied 1.0 source, and the integrated DEV build. **VM** means the actual Apps Script business functions executed in Node with an in-memory spreadsheet. **Chromium** means the packaged frontend with a local `google.script.run` shim, or the synthetic preview where named. Apps Script services and iPhone Home Screen are unverified for every row. “Open” covers either a missing implementation or missing evidence. Required v0.9.1 capabilities remain release gates.

| # | Capability | DEV evidence and open item |
|---:|---|---|
| 1 | Cached boot and verified refresh | VM uses the legacy checkpoint and restores after reload. Cache availability under actual iframe and denied Web Locks is open. |
| 2 | First-install setup and recovery | Complete isolated bound-workbook initializer and instructions. Apps Script execution remains open. |
| 3 | Available to spend | VM reconciles actual cash, reserve, card liability and unpaid current bills. |
| 4 | Income, expense and savings | Automated regression fixes Home net allocation and preserves the detail formula. Verify historical scopes and zero-income display on device. |
| 5 | Wallet list and history | Server balance data wired. Full account detail and scoped history parity remains open. |
| 6 | Recent activity ordering | Jakarta timestamps are mapped. At-equal-timestamp ordering on an actual workbook remains open. |
| 7 | Spending breakdown | Synthetic chart interactions pass. Legacy category inclusion and funding scope still require matched data verification. |
| 8 | Trip Mode, quick actions, Customize Home | Synthetic controls and Home persistence pass. Production preference key migration remains open. |
| 9 | Activity periods, filters and navigation | Period IDs and selection verified. Scroll memory across tabs is open. |
| 10 | Unified creation routes | VM exercises income, expense, transfer, pockets, bill, invest and card settlement. Chromium exercises create and Sync Now. |
| 11 | Project/FX | VM proves JPY 100 × 150 = IDR 15,000 against the existing backend. Device validation and FX preference migration are open. |
| 12 | Ordinary date and amount corrections | VM confirms the protected route and stable identity across the 24/25 boundary. |
| 13 | Metadata, closed-period note-only | VM confirms note-only and preserves closed-period gate. Combined financial and metadata edits still follow the existing preview's two-step workflow and need acceptance. |
| 14 | Voids and linked correction | Protected backend routes wired. VM verifies linked card date correction and baseline audit covers voids. Complete per-type DEV void and removal UAT remains open. |
| 15 | Undo and cancellation | VM checks definite create STOP and disputed prefix. Generic uncertain mutations remain gated. |
| 16 | Save & add another | Multiple-persistence synthetic Chromium checks pass. DEV create/reload is exercised. Device keyboard and Save-and-another remain open. |
| 17 | Notes autocomplete | Synthetic Chromium chips and direct Notes presentation pass. Matched Notes data check remains open. |
| 18 | Historical and budget-only rules | DEV encodes legacy flags and defers to backend. Additional historical cases need a matched dataset. |
| 19 | Wallet create, edit, archive | DEV mutations gated. Required to implement and test for release. |
| 20 | Investment details and valuation | Server value and capital are authoritative. VM and Chromium verified lost valuation response, reboot and exact recovery. |
| 21 | Pockets | VM proves add/release/spend effects. Create/edit/archive/restore management gated. |
| 22 | Card purchase/payment | VM verifies partial payments, original purchase reference and liability. Actual device transfer/app install remains to be validated. |
| 23 | Monthly bills | VM validates payment and current-period deduction. DEV handles backend due-day names and month-end clamp. |
| 24 | Income/Spending and Insights navigation | Synthetic Chromium journeys pass. Device visual checks remain open. |
| 25 | Category/subcategory and historical budget chart | New regression preserves explicit historical and current DEFAULT marks. v0.9.1 test 62 passed on the prerequisite branch. |
| 26 | Budget pace and over-budget | Synthetic checks pass. Actual backend budget fixtures and feature labels need parity UAT. |
| 27 | Grouped Notes removal | Preserves direct matching transactions and form autocomplete. |
| 28 | Income sources and trend | Synthetic browser tests, with device validation and detailed parity still open. |
| 29 | Context, allocation, cash flow | Synthetic browser panels. Backend contextual scope and overlapped category totals need further fixtures. |
| 30 | Budget management | VM verifies canonical write and closed-period guard. Median benchmark remains open. |
| 31 | Group targets | DEV gate remains. Resolve existing five-group backend vs. three-group synthetic preference display before enabling. |
| 32 | Project management | DEV reads project snapshot; edits/creation/status and linked pocket are gated. |
| 33 | Project plan | Reads existing plan lines. Revision and safe add/rename/save integration still open. |
| 34 | Trip allowance | Synthetic browser interactions. Actual plan and currency comparisons remain open. |
| 35 | Cover photo | DEV drops covers from stored checkpoints and never posts private images externally. Authenticated asset viewing/upload remains open. |
| 36 | Project export | Synthetic CSV and workbook support are visible. v0.9.1 project workbook sheet coverage and Excel opening remain open. |
| 37 | Category management | Full backend management, bulk add and archiving remain gated. |
| 38 | Category styling | Synthetic device-local styling tests. v0.9.1 preference migration for production remains open. |
| 39 | Context management | Read through actual wire; edit/archive/restore gated. |
| 40 | Starting Point | Gated until a durable, payload-bound receipt can reconcile a lost response. |
| 41 | Preferences | DEV manual mode with local settings. Scheduled sync, Shortcuts, locale parity and same-scope migration remain open. |
| 42 | Workbook export | Synthetic format assertions pass. Exact coverage of the broader v0.9.1 report set remains open. |
| 43 | Manual Sync, status and countdown | VM and Chromium verify real wire acknowledgements and truthful uncertain states. Scheduled timer remains gated. |
| 44 | Sync Center | VM and DEV Chromium cover queued, confirmed and uncertain states. No production move between storage namespaces was performed. |
| 45 | Recovery actions | Linked and valuation restart checks and exact-ID retry enabled. Archive draft reopening, dismissal and generic non-create reconciliation remain gated. |
| 46 | Queue backup | Private DEV download includes queue, raw recovery records, markers, holds and checkpoint ACK IDs. Manual recovery/import remains open. |
| 47 | Smart Sync | Disabled in DEV. Real Apps Script wire hashing and quota behavior still needed before enabling. |
| 48 | Backoff and late callbacks | Adapter deadlines and ownership prevent late-response corruption. Scheduled backoff and full non-create lifecycle remain open. |
| 49 | Storage, rollback and upgrade | VM covers storage failure, restart and legacy envelope checks in the isolated namespace. Real legacy preferences, partition migration and paired production rollback remain open. |
| 50 | Theme | Synthetic browser verifies appearance. Remote font/OS and Home Screen contrast remain device gates. |
| 51 | Hide sensitive amounts | Synthetic browser verifies visual privacy. This is only a display setting. Review DEV export and all financial UI labels on device. |
| 52 | Motion | Existing reduced-motion, chart gestures and transition tests run on Chromium. Real iPhone accessibility, keyboard, gesture and frame-rate observations remain open. |

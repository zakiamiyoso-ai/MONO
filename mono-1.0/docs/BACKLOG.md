# MONO 1.1 backlog

Nonessential or unfinished items moved out of 1.0. None of these is described as done anywhere else in the package.

## Visual / motion
- Parallax on Trip Mode cover (only if profiling on a real iPhone shows it costs nothing in scrolling).
- Pocket timeline (needs real plan data; no invented plans).
- Income Detail as a shared-element page; skeleton-to-content transitions.
- Per-component keyed updates instead of rebuilding `#view` on state change (do only if iPhone profiling shows jank).
- Widget-reorder drop line; hover/long-press value tooltip on monthly bars and donut.
- Per-tab scroll memory (scroll currently resets on tab switch; Category Detail back restores scroll).

## Functional (synthetic-implementable)
- Create pocket; create project; add plan lines; bulk category add (PARITY 21, 32, 33, 37).
- Median budget benchmark (30); Shortcuts (41); retry backoff schedule (48); ACK checkpoint in queue export (46).
- Transaction edit: apply an ordinary change and a note change in one confirmed step (today they are refused together and must be saved one after the other, to keep each protected route separate).
- Year navigation test with multi-year seed data (the synthetic seed spans one year).

## Needs the production contract / device
- Direct-operation durable evidence (CODEX_HANDOFF §4).
- Wallet archive route (PARITY 19); cover photo upload via `monoCoverLive` (35); `initializeDatabase` (2).
- Real Smart Sync wire verification (47).
- Safari / iPhone pass; frame-rate measurement; Excel opening check for `.xlsx`.
- Lufga web licence confirmation.

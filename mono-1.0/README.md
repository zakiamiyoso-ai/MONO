# MONO 1.0 · synthetic build (design frozen, ready for Codex integration)

The source now has a separate, isolated Apps Script DEV build. The synthetic preview instructions below still apply to the demo build. For the Google Sheets connection, scope, and release gates, see [MONO 1.0 Apps Script DEV handoff](../docs/MONO_1_DEV_RELEASE.md).

A complete, working, **synthetic** MONO 1.0: three layers (Data / State / View), a truthful in-memory backend with deterministic faults, the approved visual design (light and dark), motion, and tests. It never talks to Google Sheets or `google.script.run`, never touches production storage, and does not modify the deployed v0.9.1.

## Quick start
```
npm test                                   # 105 unit/contract tests
node tools/build.mjs                       # esbuild required (ESBUILD=/path or npm i -D esbuild)
open dist/mono-preview.html                # single file, no network; add ?ephemeral to keep storage in memory
NODE_PATH=$(npm root -g) node tests/browser/flows.cjs      # 96 Chromium checks (playwright required)
NODE_PATH=$(npm root -g) node tests/browser/journeys.cjs   # 50 journey / gesture / motion checks
NODE_PATH=$(npm root -g) node tools/overflow.cjs           # overflow at 320/360/430/1280, both themes
NODE_PATH=$(npm root -g) node tools/screenshots.cjs        # regenerate docs/screenshots
```
Settings → Scenario Lab (synthetic only) can lose responses, delay replies, fill storage, close a period on the "server", and more.

## Read in this order
1. `docs/CODEX_HANDOFF.md`: scope, how to replace the synthetic adapter, entry points, contracts, **the open direct-operation blocker**, gates.
2. `docs/FRONTEND_ARCHITECTURE.md`, `docs/PARITY_MATRIX.md` (52 capabilities, honest labels), `docs/TEST_RESULTS.md`.
3. `docs/DESIGN.md`, `docs/MOTION.md` (implemented vs verified vs blocked vs future), `docs/VISUAL_FIDELITY_MATRIX.md`, `docs/BACKLOG.md`.
4. `docs/FONT_LICENSING.md`: **Lufga is not in this package.** The package builds with Figtree (OFL). The approved Lufga look is delivered as a separate preview file.

## Folder map
`src/shared` pure helpers · `src/data` storage, locks, adapter, synthetic backend · `src/state` projection, operation model, orchestration · `src/view` screens, sheets, motion, CSS · `tools` build, screenshots, overflow check, Lufga extractor · `tests` unit and browser · `fixtures` v0.9.1 storage shapes · `icons` Home Screen icons (SVG, PNG 180/192/512/1024) · `LICENSES` Figtree OFL · `dist` build output (open-font build).

## Not verified
Safari, a real iPhone / Home Screen mode, real keyboard behaviour, haptics, Apps Script, Excel opening the exported workbook, frame rate. Insights test 62 is still **open**. Uncertain direct-operation evidence is lost on reload (documented as an integration blocker).

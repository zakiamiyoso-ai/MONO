# Fonts and licensing

| Face | Role | Licence | Shipped in the handoff ZIP? |
|---|---|---|---|
| **Lufga** (Light, Regular, Medium, SemiBold, Italic; Latin subset) | Intended display and UI typeface (approved visual) | **Commercial.** Embedded in the owner's own prototype. Whether the purchased licence covers web-app embedding is **not confirmed**. | **No.** Excluded from the package. |
| **Figtree** (400, 500, 600; Latin subset) | Supporting UI typeface, glyphs Lufga lacks (`•` `–` `’`), fallback | SIL OFL 1.1 (`LICENSES/Figtree-OFL.txt`) | Yes |

## What this means for the package
- `src/view/fonts/` contains Figtree only. The Lufga files live in `assets/restricted-fonts/lufga/`, which is git-ignored and **not** zipped.
- `node tools/build.mjs` detects whether those files exist. It prints `fonts: WITH Lufga` or `fonts: open fonts only (Figtree)`. Without Lufga the matching `@font-face` rules are dropped and the stack (`--font-display`, `--font-body` in `tokens.css`) falls back to Figtree. Layout, stable digit cells and all tests work in both builds.
- The packaged `dist/mono-preview.html` is the **open-font build**. The approved look (Lufga) is the separately delivered `MONO-1.0-preview.html`, built locally from the owner's own prototype; it embeds Lufga and must not be published or shared beyond the licence holder until the licence is confirmed.
- To rebuild the Lufga version from the owner's own prototype: `node tools/extract-lufga.mjs path/to/MONO_prototype.html` then `node tools/build.mjs`.
- Before production: confirm the licence covers (a) web-app embedding, (b) the Latin subset created for the prototype, (c) a self-hosted woff2 at the production origin. If it does not, keep the Figtree build or purchase the web licence.

## Financial digits
Lufga has proportional digits and no tabular feature. Animated amounts therefore place every digit in a fixed-width cell (`.dc`, `0.6em`), so a number's width depends only on its digit count. Figtree has tabular figures; `font-variant-numeric: tabular-nums` is applied to `.money`, `.sensitive` and `.tx-amt`.

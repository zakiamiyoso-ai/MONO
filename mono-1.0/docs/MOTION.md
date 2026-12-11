# MONO 1.0 · Motion (frozen)

**Rule zero: motion never decides what is true.** Every number, status and row is final in State before any animation starts. Animations only travel to that final value, are interruptible, end by writing the final value, and are removed by reduced motion. Code: `src/view/motion.js`, chart choreography in `src/view/main.js`, CSS in `src/view/app.css`.

Verification classes: **B** = Chromium browser test (synthetic backend), **V** = screenshot/visual inspection by me, **U** = unit test. **No Safari, no real iPhone, no frame-rate measurement.** No 60/120 fps claim is made.

## 1. Implemented

### Tokens
press 100 ms · micro 140 ms · navigation 210 ms · sheet 280 ms · shared element 340 ms · number 320 ms · chart 420 ms. Easing `cubic-bezier(.22,.68,.2,1)`; one restrained spring only for sheet snap-back. Animated properties: `transform`, `opacity`, plus short `height`/`bottom` tweens on at most 12 monthly bars and `stroke-width` on donut segments.

### Numbers
| Pattern | Behaviour | Verified |
|---|---|---|
| Rolling digits (odometer) | Only changed characters move, aligned from the right (digit count and minus sign work). No intermediate number is ever shown. A newer value retargets from the previous exact value. | B final value equals computed value in `reduce` and `full`; B digit-count/sign/retarget |
| **Stable digit cells** | Every digit of an animated amount sits in a fixed-width cell (`.dc`, 0.6em). Width depends only on digit count, so rolling never shifts layout. | B: 1111111, 8888888, 1234567 have equal width; B: width varies < 2.5 px while rolling |
| Applied to | Available, wallet balances, income, expenses, savings, remaining budget, investment totals, trip remaining, donut centre, category amount | B (hero, category amount, donut centre); V (others) |

### Charts
| Pattern | Behaviour | Verified |
|---|---|---|
| Daily cumulative chart | Line draws in once when Insights opens or the view/mode changes; area fades in; crosshair, dot and floating values update in place while scrubbing; hatched future days; no replay on filter, category or sync | B scrub and keyboard; V |
| **Monthly bars** | Bars **interpolate** between values (height, over-budget segment, budget mark) when the category or year changes; heights are measured from the live DOM so an interrupted tween continues from where the bar is. A staggered rise plays **only** when a category page opens, never on filter, sync or period selection. Selected bar lime, others muted. | B tap/scrub/keyboard/touch; interpolation: V + no page errors (frame-by-frame values not asserted) |
| **Donut selection** | SVG ring. Drag across the ring, arrow keys, or hover/focus a legend row: the segment widens, others dim (CSS transitions), the centre shows the category and its amount, rolled. Tapping the selected segment again clears. Legend rows still navigate. | B pointer and touch drag, rapid taps stay coherent |
| Income/Expenses | Sliding indicator; amount rolls, chart accent colour changes, breakdowns and activity crossfade; no expense budget warnings on income | B |
| Cash Flow bars | `scaleY` growth | V |

### Navigation and sheets
| Pattern | Behaviour | Verified |
|---|---|---|
| Shared element, pages | Category icon morphs into Category Detail header via native `document.startViewTransition`; fallback fade/slide; none when reduced. Scroll, period, selection preserved on return. | B uses the helper, back restores scroll; V |
| Shared element, sheets | Wallet, Trip, Available, Investment, Pocket, Project, Transaction, Category grow from the tapped element and **shrink back into it** (`expandFrom/collapseTo`); slide fallback when the origin is gone. | V |
| Circular reveal | Add button opens the transaction sheet with a `clip-path` circle | V |
| Gesture sheet | Drag from the handle or top of scroll area; flick or > 120 px dismisses; pointer capture only after 8 px; **resistance and a Discard prompt when the form holds input** | B: swipe on dirty form keeps it open and asks (touch events); taps never swallowed |
| Form fields | Only fields that appear/change animate; Save & add another shows a short confirmation tick | B |
| Keyboard inset | `--kb` lifts the sheet by the visual-viewport inset; Save stays reachable | B (simulated inset only) |
| Dock | Moving active indicator; scroll-aware compact header; returning to Insights via the dock shows the overview, not an old category page | B |
| Segmented controls | One indicator slides, also across re-renders | B |
| Trip Total/Daily | Two KPI sets crossfade/translate 6 px; indicator slides; state kept across re-render | B toggle; V |
| Lists | Inserted rows slide in (max 3), neighbours glide (FLIP) | B pending row appears; V |

### Render architecture
Clock ticks update labels only (`MONO.tick`). State changes schedule one coalesced `requestAnimationFrame` render of `#view`. Renders are **deferred while a pointer is down** on a chart, monthly bars, donut, calendar, reorder grip or sheet (8 s failsafe). Input sheets are never replaced under the user's fingers. B: hero node survives a tick; a render requested mid-scrub is deferred.

### Reduced motion
System / Reduced / Full. `data-motion="reduce"` zeroes CSS transitions and makes JS helpers jump to final values. B: no running Web Animations after an Income/Expenses switch and after opening a category page; final heights/values immediate. Haptics (`navigator.vibrate`) only where supported (Android); not on iPhone Safari.

## 2. Verified summary
Chromium only: interruption (8 rapid mode toggles, 10 rapid tab taps, 8 rapid donut taps), repeated taps (double Save creates one transaction), keyboard (arrow keys on chart/donut/monthly), reduced motion, touch-emulated drag on daily chart, monthly bars, donut and sheet.

## 3. Live-integration / device blockers
Safari `startViewTransition` support and `clip-path` animation, `backdrop-filter` cost, real touch feel, real keyboard behaviour, frame rate and jank: **all unmeasured**. Treat every "V" row as unverified until an iPhone pass.

## 4. Not implemented (BACKLOG.md)
Parallax (declined: not worth any scroll cost), Income Detail shared element, skeleton-to-content transitions, per-component patching instead of whole-`#view` render, widget-reorder drop line, hover value tooltips on bars/donut.

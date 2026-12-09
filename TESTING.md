# MONO testing

The existing local suites passed on v0.8.4 revision `d53e95e` on 9 December 2026 Jakarta time. They ran on copies of the checked-in inputs with synthetic data.

| Command | Requirements | Verified result |
| --- | --- | --- |
| `node test_backend.js` | Node.js 18 or newer. The harness uses built-in Node modules. | 13 passed |
| `python test_frontend.py` | Python with Playwright and Jakarta timezone data, plus Chromium. The default Chromium executable is `/usr/lib/chromium/chromium`. Set `CHROMIUM_PATH` to override it. | 25 passed |

Run from the repository root. Both scripts write a report beside their fixtures on success. The existing reports are tracked, so use a scratch copy to preserve them during verification. These commands run both suites from a scratch copy.

```sh
mkdir -p work
MONO_TEST_DIR="$(mktemp -d work/baseline.XXXXXX)"
cp Index.html WebApp.gs.txt Code.gs.reference.txt test_backend.js test_frontend.py "$MONO_TEST_DIR/"
(
  cd "$MONO_TEST_DIR" &&
  node test_backend.js &&
  python test_frontend.py
)
```

## Frontend coverage

The test loads the actual HTML into headless Chromium at a 390 px viewport using Playwright's `page.set_content`. It intercepts HTTPS requests and injects synthetic `localStorage` and `google.script.run` adapters. It opens the ordinary transaction editor and calls its submit handler from the test. It checks the following behavior.

- Fresh-cache Home render without boot RPC, plus stale-cache refresh and manual sync deferred until boot completes.
- An ordinary bank-wallet expense date correction across the 25th boundary, repeated pending edits, stable ID, and unchanged wallet balance.
- Ordered sync and ACKs, checkpoint failure, simulated HTTP 0, invalid ACK retention, retry, and cleanup after reloading a confirmed checkpoint.
- Read-only and malformed queue handling, trim normalization, and absence of page exceptions in the exercised flows.

Sources [frontend harness](test_frontend.py) and [tracked frontend report](TEST_RESULTS.txt).

## Backend coverage

The Node VM executes `WebApp.gs.txt` and `Code.gs.reference.txt` against in-memory Sheets, properties, utilities and locks. It checks the following behavior.

- One cash effect for an ordinary wallet expense create, legacy description normalization, stable ID and timestamps, period reassignment and row count after corrections.
- Retry of acknowledged edits or an already committed create, create and correction in one batch, conflict rejection, and closed destination period rejection.
- Metadata without balance changes, zero-limit and remove budget semantics, and mock lock release.

Sources [backend harness](test_backend.js) and [tracked backend report](BACKEND_TEST_RESULTS.txt).

## Limits and regression requirements

- Both date-edit fixtures use bank wallets. The backend's synthetic Mandiri account is `BANK` and the frontend fixture has no cards. These checks leave the reported Mandiri card correction and delete sequence uncovered.
- The suites leave the full Save and Save & add another button flows, linked deletion and repayment cases, and Customize Home across sync and reload uncovered. They do not exercise every historical, FX, bill, pocket, investment, project or export path.
- Simulated storage survives reloads through data supplied by the test. The frontend suite gives no evidence about Safari, iPhone Home Screen lifecycle, the real Apps Script iframe origin or storage eviction. Simulated HTTP 0 exercises client handling only. The backend adapters give no evidence about real locks, quotas, latency or the timing of a commit with a lost response.
- `testStartup084` is an Apps Script read-only smoke check for the configured database. Run it only in an isolated Apps Script copy connected to an independently configured synthetic spreadsheet. The tracked [changelog](CHANGELOG.md) reports historical syntax checks. The results above are from the two local suites.
- Every fix needs a failing regression through the relevant entry point, then the full relevant suites and financial verification. For cross-layer or lifecycle bugs, use a synthetic integration fixture for outcomes the local harnesses cannot establish. See [AGENTS.md](AGENTS.md) for review and rollback requirements.

## Phase 1 audit regressions

Use `python audit/test_core_stability.py --controls` for the passing controls and `python audit/test_core_stability.py` for the complete Chromium audit. The complete run exits nonzero for the six explicitly tracked remaining defects. The audit uses a locally intercepted HTTPS origin so multiple pages can exercise native Web Locks and storage without accessing Google Sheets. The original frontend and backend tests keep their prior commands. See [TRANSACTION_RECOVERY.md](TRANSACTION_RECOVERY.md).

Phase 1B adds tests 42–50 and keeps the same six known audit failures visible. See [the review remediation and diagnostic instructions](PHASE_1B_REMEDIATION.md).

## v0.9.0 integration

Run the same original suites and the full 55-case audit from the candidate branch. The former six known-failure assertions are now part of the passing control selection. Tests 51–55 cover the two Phase 1B acceptance blockers, Sync Center, product flows at mobile widths, and the same-timestamp investment cutover. The [implementation report](V090_IMPLEMENTATION.md) records device and integration limits.

## v0.9.0 RC1

The expanded audit now includes tests 56–60 for opt-in coalescing, compact reply verification, stale-history fallback, cross-tab submission and reload after a lost callback. The final run passed 60/60. See the [RC1 report](V090_RELEASE_RC1.md) for the synthetic performance measurements and DEV acceptance gates.

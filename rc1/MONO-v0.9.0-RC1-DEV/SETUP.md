# MONO DEV v0.9.0 RC1 — iPhone setup

This package is based on [MONO commit 0548660](https://github.com/zakiamiyoso-ai/MONO/tree/05486608fb80e95e89443e98975ce29aa8d8c558) from [draft PR #4](https://github.com/zakiamiyoso-ai/MONO/pull/4). It contains complete files, an isolated setup script and a restricted-access manifest. Allow roughly 10–15 minutes to set up, depending on Google authorization and Apps Script execution time.

## If you already made a MONO DEV project

Keep that workbook and bound Apps Script project. Replace the five files together as described in section 2, then run `diagnoseMonoDev` from its editor. The first log line confirms execution reached the diagnostic. The next line reports whether the spreadsheet is bound, the title and configured ID match, and whether binding, schema and seed have already been recorded. It does not log IDs or financial records.

Then run `initializeMonoDev` to continue the isolated setup. If setup was already complete, synthetic records stay in place. If Apps Script still shows a generic error before any diagnostic output, inspect the latest execution in **Executions**. That generic Google-side failure has not been reproduced locally. Do not try this package in production.

## 1. Make a new spreadsheet and project

1. On a computer, sign in to the Google account you will use on your iPhone. Create a **blank spreadsheet** at [sheets.new](https://sheets.new/). Name it exactly **MONO DEV v0.9.0**. Leave its single blank tab empty.
2. Copy the spreadsheet ID from its URL. It is the text between `/spreadsheets/d/` and the next slash. Copy the ID only.
3. In that spreadsheet choose **Extensions → Apps Script**. This creates a separate, bound Apps Script project. Rename the script project **MONO DEV v0.9.0** for easy identification.

## 2. Copy the complete files

1. In the Apps Script editor replace the entire default **Code.gs** with `Code.gs` from this package.
2. Next to **Files**, click **+ → Script**, name it **WebApp**, and paste the complete `WebApp.gs`. Repeat for **DevSetup** using `DevSetup.gs`.
3. Click **+ → HTML**, name it **Index**, and paste the complete `Index.html`. Apps Script appends the extension for you.
4. Open **Project Settings** using the gear icon. Enable **Show “appsscript.json” manifest file in editor**. Return to the editor, replace the entire manifest with `appsscript.json`, and save all files.

| Apps Script file | Package file |
| --- | --- |
| Code.gs | Code.gs |
| WebApp.gs | WebApp.gs |
| DevSetup.gs | DevSetup.gs |
| Index.html | Index.html |
| appsscript.json | appsscript.json |

## 3. Configure, initialize and seed

1. Open **Project Settings → Script properties → Add script property**. Set `MONO_DEV_EXPECTED_ID` to the ID from step 1. Save it. This is the only property to enter manually.
2. Return to the editor. Select **initializeMonoDev** from the function menu and click **Run**. Authorize your new DEV project using the same account. If access is restricted by your organization's policy, use an account where you are allowed to create and deploy a private web app.
3. Wait for **Execution completed**. The execution log should show **28 schema tabs**, **80 physical transactions**, **80 effective transactions**, and **8 financial periods**. It reports seed balances for the later comparison. Keep the default blank tab and the generated schema tabs.
4. If setup times out, rerun **initializeMonoDev** in the same project. The seed date and transaction IDs stay fixed, and completed setup runs leave the data in place. If the script rejects a workbook or property mismatch, confirm you are in the new bound project before retrying. Leave the generated properties and workbook metadata intact.
5. Optional later check: in the editor select **testDatabase** to verify the schema and the 25th-to-24th period rules. To log the latest totals after your UAT, run **initializeMonoDev** again after the seed has completed. It skips seeding and prints the current summary.

The setup script verifies the new bound spreadsheet before initialization. The web app checks the project ID, pinned DEV spreadsheet ID and the workbook's DEV metadata. It has its own `mono07:dev-v090-…` browser storage namespace. The app starts in **Manual only** mode. Keep this mode for predictable first tests, then try a scheduled interval if you want to check scheduled behavior. Smart Sync is off by default. Enable it explicitly only for the isolated validation cases.

## 4. Deploy the isolated DEV web app

1. In the DEV script project click **Deploy → New deployment**. Click the gear beside **Select type**, then choose **Web app**.
2. Enter **MONO DEV v0.9.0** as the description. Use **Execute as: Me** and **Who has access: Only myself**. Deploy and complete Google's authorization if prompted. Keep any organization-mandated access restrictions.
3. Copy the **Web app URL** ending in **/exec**. Open it in a normal browser signed in with the deploying account. Confirm the page displays **MONO DEV v0.9.0**, the **DEV Demo** workspace, and the synthetic wallets. The separate test deployment uses a different URL ending in `/dev`. Use **/exec** for these UAT steps.
4. If you later update files, use **Deploy → Manage deployments → Edit → New version** in the same DEV project to retain the DEV URL.

## 5. Add the DEV app to your iPhone Home Screen

1. Open the DEV **/exec** URL in **Safari** and sign in to the same Google account. Confirm the **MONO DEV v0.9.0** indicator.
2. Tap **Share → Add to Home Screen**. Name the icon **MONO DEV**. If Safari offers **Open as Web App**, leave it enabled.
3. Launch from the new icon. Confirm **MONO DEV v0.9.0** again. If it opens in Safari or stops at a sign-in screen, record the launch method and result. The Safari session can still be used for UAT while the standalone context is being checked.
4. Follow [the acceptance checklist](UAT.md). Safari and Home Screen may keep separate copies of their pending queues. Run each recovery scenario within the same launch context where you saved it.

## PR review and merge sequence

Review and merge [PR #3](https://github.com/zakiamiyoso-ai/MONO/pull/3) first using **Create a merge commit** when separately approved and repository settings allow. That preserves the Phase 1B commit ancestry already included in [PR #4](https://github.com/zakiamiyoso-ai/MONO/pull/4). Refresh PR #4's **Files changed** against the updated `main`, and verify the Phase 1B work drops out of the comparison before reviewing and merging PR #4.

If PR #3 must be squash-merged or rebase-merged, its new hashes will differ. Before merging PR #4, rebuild its comparison on updated `main` using only commits after the original Phase 1B head `97a7093`, resolve any overlaps and rerun the suites. This DEV package is intentionally kept separate from both merge candidates.

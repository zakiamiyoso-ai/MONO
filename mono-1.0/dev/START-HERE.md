# MONO 1.0 isolated Apps Script DEV

Use this package only for a new synthetic workbook. The app reads and writes that workbook through the existing Apps Script engine. Transaction creation, manual sync, create recovery, ordinary edits and voids, linked correction recovery, metadata, category budgets and investment valuation recovery are enabled. Several financial settings remain gated while integration parity is verified.

1. Create a **blank** Google Sheet named exactly **MONO DEV 1.0**. Leave its only tab empty. Open **Extensions → Apps Script** from this sheet.
2. Paste the complete `Code.gs`, `WebApp.gs` and `DevSetup.gs` into files with those names. Add an HTML file named **Index** and use the full `Index.html` provided here. Enable **Show “appsscript.json” manifest file in editor** in Project Settings and paste the included manifest. Keep the timezone `Asia/Jakarta`.
3. In **Project Settings → Script Properties**, add `MONO_DEV_EXPECTED_ID`. Its value is the full DEV spreadsheet ID between `/d/` and `/edit` in the spreadsheet URL. Use the spreadsheet ID and omit the URL and the Script ID. The initializer sets the internal properties.
4. Save, select **initializeMonoDev**, and click **Run**. Approve the spreadsheet permission for this DEV project. The script checks the blank workbook and records a binding to that workbook and this Apps Script project before creating the schema or seeding anything. A different workbook or project causes setup to refuse access. Open **Executions** for details if the run fails. Run **verifyMonoDev** if you need to check the schema or totals again.
5. In this DEV project select **Deploy → New deployment → Web app**. Choose **Execute as me** and **Who has access: Only myself**. Open that deployment's **/exec** URL signed in to the deploying account. Confirm the header reads **1.0 DEV** and the accounts have synthetic names. Leave the production deployment and saved Home Screen icon alone.
6. In iPhone Safari use **Share → Add to Home Screen** and name the icon **MONO 1.0 DEV**. The HTML has icon metadata. Apps Script's top-level frame may still control the chosen icon.

## iPhone checks

- Open Home, Activity, Insights, Wealth and Settings. Compare current balances and the Net allocated figure with the detail. Review historical categories with and without an explicit period budget.
- Use **Save** and **Save & add another**, then close and reopen in the same launch context. Verify queued requests appear in Sync Center, with wallet balances still reflecting the last confirmed Sheets state. Use **Sync now** and compare IDs, dates, amount, wallet and period with the isolated DEV Sheet.
- Confirm that **Refresh only** leaves queued items unsent. For a pending credit card settlement, select a specific DEV purchase and verify its remaining liability after sync.
- Save an investment valuation. If a response is lost or you reopen during submission, use **Check Sheets**. Verify there is at most one valuation row for the originating ID.
- Check Safari and Home Screen separately for keyboard, safe areas, reduced motion, browser storage and Web Locks. Storage or lock failure must preserve pending work and prevent an unsafe write.

Keep DEV and production browser storage. For a DEV rollback, restore a previously verified DEV frontend/backend pair in the same DEV deployment and signed-in context. Reconcile outstanding writes first and retain the backend that understands their fences. No production upgrade files are included.

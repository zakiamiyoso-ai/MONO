# DEV package verification

The complete packaged Apps Script files passed syntax checks and ran against an in-memory Sheets harness. Initialization and a repeat run succeeded for example clocks in the middle of the financial period and on the 25th. Checks covered 28 schema tabs, 80 physical and effective transactions, eight periods, Rp625,000 of card liabilities, Rp3,200,000 in the Emergency Fund and an investment valued at Rp6,000,000 with Rp5,550,000 of capital. The harness verified that incorrect IDs or project identities stop access before opening the workbook, and that a missing workbook marker blocks boot.

A Chromium smoke test loaded the packaged HTML at a 390 px mobile viewport with the synthetic seed snapshot. It verified the DEV label, Manual only mode, wallet rendering and Sync Center. Google Apps Script deployment, Google account authorization and iPhone Home Screen behavior still require manual validation.

RC1 additionally verified recovery of the prior initializer's orphan workbook marker and preserved the same seed generation. The actual generic Apps Script editor failure remains unconfirmed.

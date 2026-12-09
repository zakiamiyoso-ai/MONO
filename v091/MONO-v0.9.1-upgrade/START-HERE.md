# MONO v0.9.1 upgrade

This package contains the complete, ready-to-copy **Index.html** from commit `2138feba6ce33f11bc5542213682855ea96616a6`. The backend is byte-for-byte identical to MONO v0.9.0 RC1. Its Git blob is `5427486f7d12a82088949b707140bc7da6db4eb7`.

1. Test v0.9.1 with an isolated Apps Script project and synthetic data. On iPhone, check the existing Home Screen URL, account widths, category chart selection, the finance sheets and both save buttons.
2. Once separately approved, back up your current production HTML and reconcile pending or uncertain transactions first. Keep all browser storage, history and financial data in place.
3. Replace **only Index.html** in the existing production Apps Script project. Leave `WebApp.gs`, `Code.gs`, manifest, script properties, and the existing Google Sheets database in place.
4. Edit the existing Web App deployment and choose **New version** when approving the release. Keep its `/exec` URL and access settings.
5. To roll back after reconciling outstanding requests, restore the previously saved RC1 HTML as a new version of the same deployment. Leave the backend and workbook in place.

No database initialization or migration is required. Smart Sync remains off by default. Verify the deployed backend matches RC1 before changing the production HTML. [Full release report, screenshots and limitations](https://github.com/zakiamiyoso-ai/MONO/blob/feature/mono-v091/V091_RELEASE.md)

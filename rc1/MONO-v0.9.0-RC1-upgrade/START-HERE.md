# MONO v0.9.0 RC1 — production upgrade files

These are the complete production `Index.html` and `WebApp.gs` from commit `05486608fb80e95e89443e98975ce29aa8d8c558`. Replace only those two files when the controlled upgrade is approved. Keep production Code.gs, appsscript.json, script properties, workbook, deployment ID and existing browser data. There is no initialization or schema migration.

Run the isolated DEV acceptance checks first. Smart Sync is off by default. See the [release and upgrade guide](https://github.com/zakiamiyoso-ai/MONO/blob/322d3564f14b8eaef64d43436b3959daccde419b/V090_RELEASE_RC1.md), including backups, pending transaction reconciliation, reuse of the existing /exec URL and rollback limitations.

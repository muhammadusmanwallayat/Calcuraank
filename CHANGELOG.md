# CalcuRank Changelog

All notable engineering, security, Audit Suite, calculator, SEO, and Android asset synchronization changes are documented chronologically in this file.

## [Unreleased] - 2026-12-02

### Investigated (Phase 1 Audit)
- Identified exact root causes of Audit Suite blank screen when opening Clients & Engagements, switching engagements, or encountering partial local/cloud state:
  - `audit-views-core.js:102` invoked `root.CalcuRankCurrency.listCurrencyCodes()`, which did not exist on `CalcuRankCurrency` (`getSupportedCurrencies()` was exported instead), causing an uncaught `TypeError` that left `#audit-view-host` empty.
  - `audit-app.js` lacked error boundaries around module renders, global `error`/`unhandledrejection` handlers, and render concurrency sequencing.
  - `audit-state.js` lacked schema normalization (`normalizeEngagementData`) on loaded snapshots/cloud bundles, explicit sync state tracking, and non-destructive merge of unsynced local clients/engagements during `hydrateFromCloud()`.
  - `audit-views-core.js` lacked inline form validation messages and client/engagement edit/archive controls.
- Identified Firebase security, collaboration, and storage defects:
  - `modules/leadSchedules` nested array writes could bypass per-workpaper `validReviewSignoff()` enforcement in `firestore.rules`.
  - `listClients()` / `listEngagements()` only queried `ownerUid`, omitting collaborators in `memberRoles`.
  - `storage.rules` checked `< 10 * 1024 * 1024` while JS checked `> 10 * 1024 * 1024`, storage paths were uploader-UID-scoped instead of engagement-scoped, and SHA-256 integrity hashes/evidence metadata were missing.
  - `firestore.test.js` used hardcoded `/usr/local/lib/node_modules/...` paths instead of a reproducible `package.json`.
- Identified interactive feature gaps across `Receivables & Payables` and `Inventory & Fixed Assets` (read-only views without CRUD/CSV/XLSX import/export), Lead Schedules (missing opening/adjustments/reclasses/closing/comments/approval history), Trial Balance (missing import preview & rejected-row reporting), Analytics (missing SVG trend chart & threshold controls), and JE Testing (missing disposition status updates & weighted score explanation).

### Fixed (Milestone 1 — Blank-Screen Elimination & Resilience)
- Exposed `listCurrencyCodes()` and `formatCurrency()` on `CalcuRankCurrency` (`website/assets/currency-engine.js`) plus safe multi-tier currency fallbacks inside `audit-views-core.js` so currency dropdown rendering never throws.
- Added module & global error boundaries with recovery UI (`Retry Module`, `Return to Dashboard`, `Export Local Backup JSON`), async render sequencing lock (`renderSeq`), explicit cloud sync state machine (`Local Saved`, `Sync Pending`, `Syncing`, `Cloud Synced`, `Sync Failed` + exponential backoff retry), draft preservation, and non-destructive cloud merge (`audit-app.js`, `audit-state.js`).
- Added inline validation banners, duplicate submit guards, client Edit/Archive controls with linked-engagement guardrails, and 2-step engagement delete confirmation (`audit-views-core.js`).
- Verified 18/18 mandatory blank-screen regression tests in `website/tests/audit-regression.test.js` (58/58 total at Milestone 1).

### Security & Storage Hardened (Milestone 2)
- Hardened `firestore.rules` and `firebase-blueprint.json`: blocked `modules/leadSchedules` and `modules/reports` nested sign-off bypasses, enforced strict `workpapers/{wpId}` independent review & payload validation, added `memberUids` collaborator query rules, added invitation `Pending`/`Accepted`/`Declined`/`Revoked` transitions & collection-group discovery, added `evidence/{evidenceId}` SHA-256 & `< 10485760` byte rules, and added owner-scoped `/users/{userId}/notifications/{notifId}`.
- Updated `storage.rules` (`engagements/{engagementId}/attachments/{uploaderUid}/{fileName}`, `> 0 && < 10 * 1024 * 1024`) and aligned `audit-cloud.js` (`>= 10 * 1024 * 1024` check + SHA-256 hashing + access logging + collaborator queries).
- Added root `package.json`, removed hardcoded global paths from `firestore.test.js`, passed 7/7 live Firestore emulator rules tests (`FIRESTORE_EMULATOR_HOST=127.0.0.1:8085`) and 62/62 web unit tests (`npm test`), and deployed verified rules via `fax.DeployRules`.

### Added & Upgraded (Phases 5–12 — Complete Fieldwork, Subledgers, SEO, Documentation & Android Sync)
- **Phase 5 (Audit Suite Fieldwork, Subledgers, Analytics & RBAC):**
  - Added weighted anomaly scoring (`RULE_WEIGHTS`, `weightedScore`, `scoreBreakdown`) inside `website/assets/audit-engines.js` and persisted interactive JE Disposition Status updates plus accessible inline SVG charts & threshold highlighting in `website/assets/audit-views-completion.js`.
  - Created `website/assets/audit-views-subledgers.js` providing full Add/Edit/Delete CRUD + CSV/XLSX import/export for Accounts Receivable, Accounts Payable, Inventory (Cost vs NRV), and Fixed Assets (StraightLine & ReducingBalance rollforwards).
  - Upgraded `website/assets/audit-views-fieldwork.js` with Trial Balance column mapping preview (`#tb-preview-box`), rejected-row diagnostics, comparative period toggle, Audit Adj inputs, Lead Schedules Opening/Adj/Reclass/Closing/Comments/Approval history & SHA-256 evidence actions persisted via `saveLeadScheduleWorkpaper()`, procedure Edit/Delete + `custom_csv` sampling mode, and Bank Reconciliation match/unmatch/hold + conclusion sign-off.
  - Enhanced Report Generator (`saveReportEntity` subcollection persistence, readiness/SECP KAM warnings, independent Partner finalize sign-off) and Team RBAC (inline role change, invitation Revoke/Accept/Decline actions); fixed normalized engagement object identity (`__crNormalized`) in `website/assets/audit-state.js`.
  - Added 4 Phase 5 end-to-end tests in `website/tests/audit-phase5.test.js`.
- **Phase 6 (All 24 Calculators Verified):**
  - Added automated `vm` DOM-binding, SEO metadata, and `calculators.js` execution verification across all 24 HTML calculator pages in `website/tests/math.test.js` (Test #25).
- **Phase 7–10 (Technical SEO, Security Headers & Documentation):**
  - Fixed escaped quotes in `<meta name="google-site-verification" content="" data-cr-gsc />` across 42 HTML pages.
  - Created `docs/SEO_KEYWORD_MAPPING.md`, `website/audit/documentation/index.html`, `website/audit/user-manual.html`, and the 14-chapter `docs/CALCURANK_AUDIT_SUITE_USER_MANUAL.md`; added a public SEO capabilities section below `#audit-suite-root` on `website/audit/index.html`; updated `website/sitemap/index.html` and `tools/build_sitemap.py` (`46` URLs indexed, `0` audit errors).
  - Hardened Content-Security-Policy (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) across `website/_headers`, `website/netlify.toml`, and `website/vercel.json` while preserving `/embed/*` iframe embedding.
- **Phase 11–12 (Android Sync, Final Builds & Documentation):**
  - Synced all `83` production web files (excluding `website/tests/`) to `app/src/main/assets/website/`, updated `app/src/main/assets/website/asset_manifest.txt`, and expanded `ExampleRobolectricTest.kt` bundle assertions.
  - Added `docs/FINAL_TEST_REPORT.md`, `PRODUCTION_DEPLOYMENT_CHECKLIST.md`, and `KNOWN_LIMITATIONS.md`.



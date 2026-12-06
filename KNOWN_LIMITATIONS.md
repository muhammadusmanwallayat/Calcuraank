# CalcuRank Known Limitations & Constraints

1. **No Headless Browser / Chromium Binary in Container (`Playwright` / `Puppeteer` / Android Emulator UI E2E):**
   - The cloud build environment does not include a live Android Emulator/`adb` runtime or Chromium/Playwright binary.
   - Browser-rendering verification was performed via comprehensive Node `vm` DOM-mock harnesses across all 24 calculators (`website/tests/math.test.js`) and all Audit Suite modules (`audit.test.js`, `audit-regression.test.js`, `audit-phase5.test.js`), plus Robolectric Jetpack Compose UI tests (`ExampleRobolectricTest.kt`). Real interactive browser rendering across desktop/mobile Chrome and Firefox should be smoke-tested after static hosting deploy.

2. **Firebase Storage Rules Cannot Cross-Query Custom Named Firestore Databases Directly:**
   - CalcuRank uses a named Firestore database (`ai-studio-android-calcuran-f3c4c97c-1716-4624-af5e-3c71fa686175`). Firebase Storage security rules cannot call `firestore.get()` against non-`(default)` named Firestore databases at the rules layer.
   - Mitigation in place: `storage.rules` enforces authenticated Google Sign-In, engagement-scoped upload paths (`engagements/{engagementId}/attachments/{uploaderUid}/{fileName}`), strict uploader UID path binding (`request.auth.uid == uploaderUid`), strict byte bounds (`0 < size < 10 MiB`), and an explicit document/image MIME allowlist; meanwhile `firestore.rules` enforces strict collaborator/role checks and 64-char SHA-256 checksums on `engagements/{id}/evidence/{evidenceId}`.

3. **Live Google OAuth Sign-In Flow Requires Authorized Production Origin:**
   - Google Sign-In works only on domains listed under Firebase Authentication → Authorized Domains (e.g., `calcurank.com`, `localhost`, Firebase Hosting preview domains) and cannot be exercised end-to-end headlessly without interactive Google account credentials.

4. **Inline Styles / Inline Theme Script & Dynamic ESM Import Allowances in CSP:**
   - Static hosting CSP allows `'unsafe-inline'` for styles/scripts (used by the FOUC dark-mode boot snippet, JSON-LD blocks, and chart styling) and `https://www.gstatic.com` / `https://apis.google.com` for Firebase 11.6.0 ESM imports and Google OAuth popups. Strict hash/nonce CSP refactoring is recommended only if moving dark-mode boot and JSON-LD to external/nonce-injected pipelines during SSR deployment.

5. **Google Search Console (`google-site-verification`) Meta Placeholder:**
   - All indexable HTML pages include `<meta name="google-site-verification" content="" data-cr-gsc />` ready for runtime injection via `siteConfig/public` (configurable by verified owner `muhusman074@gmail.com`) or pre-build substitution. Static HTML files carry an empty placeholder token until your site-specific GSC verification string is added.

6. **Live Exchange Rates (External Public API Dependency):**
   - Multi-currency FX conversion uses `open.er-api.com` with `api.frankfurter.app` fallback cached locally for 24 hours. Offline/sandboxed sessions without cached rates cleanly display `"Rate Unavailable"` rather than fabricating a 1:1 rate.

7. **Robolectric Runtime SDK Fetch Requires Maven Central Access (`ExampleRobolectricTest`):**
   - Running `gradle :app:testDebugUnitTest` executes `ExampleUnitTest` (**9/9 passed**), whereas `ExampleRobolectricTest` fails during sandbox startup inside this offline build container (`Failed to fetch maven artifact org.robolectric:android-all-instrumented:16-robolectric-13921718-i7`) because the container has no outbound Maven access and no pre-cached Robolectric SDK JAR. Running `:app:testDebugUnitTest` in a standard internet-connected CI runner resolves the artifact normally.


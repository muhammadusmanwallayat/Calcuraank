# Security Summary

CalcuRank has been hardened across both its static web application (`website/`) and companion Android Kotlin/Compose application (`app/`) using zero-trust data access, strict credential hygiene, direct currency math without implicit FX distortion, and verified escaping/header controls:

- **Zero-Trust Cloud Firestore Rules (`/firestore.rules`)**: Deployed to project `gen-lang-client-0350460940` and database `ai-studio-android-calcuran-f3c4c97c-1716-4624-af5e-3c71fa686175`. All user documents (`/users/{userId}`), saved reports (`/users/{userId}/reports/{reportId}`), and support tickets (`/users/{userId}/supportRequests/{requestId}`) enforce `request.auth.uid == userId`, strict field allowlists (`keys().hasOnly(...)`), immutable ownership/timestamp checks (`uid`, `ownerUid`, `createdAt == request.time`), and bounded string/list lengths.
- **Client-Side Privilege-Escalation Prevention**: `/users/{userId}/membership/{docId}` allows owner `read` only and sets `allow create, update, delete: if false;` so Pro entitlements can never be modified from web or Android clients.
- **Authentication & Credential Hygiene**: Android (`AuthManager.kt`) uses Google Sign-In via Jetpack `CredentialManager` (`GetSignInWithGoogleOption` / `GetGoogleIdOption`) with `NonCancellable` sign-out and zero `signInAnonymously()` or hardcoded `.apps.googleusercontent.com` IDs. Web Firebase config (`website/assets/firebase-config.js`) uses no hardcoded `apiKey`/`appId` secrets and fails gracefully into local mode unless a verified runtime config is injected.
- **Direct Active-Currency Engine & Missing FX Guard**: Both `website/assets/currency-engine.js` and `app/src/main/java/com/example/data/CurrencyUtils.kt` interpret inputs directly in the user's selected currency (no hidden USD-to-FX double-conversion) and return `null`/explicit error notices when live FX rates are unavailable instead of silently falling back to `1:1`.
- **Canonical Domain & Web Security Headers**: Standardized canonical URLs, `sitemap.xml`, `robots.txt`, and `PreferencesRepository` to `https://calcurank.com` and `hello@calcurank.com`, with `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin` in `website/_headers`.

## PoC Verification

All checks below were executed directly in the workspace after final edits:

1. **Firestore Security Rules Verification (`firestore.test.js` against Firebase Emulator on port 8085)**:
   - Command: `firebase emulators:exec --only firestore --project gen-lang-client-0350460940 'FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node --test firestore.test.js'`
   - Result: **5/5 passed** (unauthenticated read/write denial, owner-only profile CRUD + extra-field/`uid` tampering rejection, owner-only report CRUD + forged `ownerUid` rejection, `membership/status` client privilege-escalation denial, and `supportRequests` status-tampering/update denial).

2. **Web Mathematical & Direct-Currency Verification**:
   - Command: `node --test website/tests/math.test.js && node tools/test_math.js`
   - Result: **24/24 subtests passed** (`pass 24, fail 0`) covering all 24 calculators across baseline, zeros, negative values, large decimals, PKR direct non-double-conversion, and missing FX rate `null` guards, plus `ALL 24-CALCULATOR MATH, STATS, FX & REPORT ASSERTIONS PASSED!`.

3. **SEO Sitemap & Static Web Audit**:
   - Command: `python3 tools/build_sitemap.py && python3 tools/audit.py`
   - Result: **43 urls written, 0 problem(s)** (`noindex` workspace routes `/dashboard/`, `/reports/`, `/login/`, `/account/` excluded from `sitemap.xml` and verified).

4. **Android Build, Unit Tests & Robolectric Compose Verification**:
   - Command: `compile_applet` -> **Build succeeded**.
   - Command: `gradle :app:testDebugUnitTest` -> **12/12 passed** (`ExampleUnitTest`: 9/9 passed; `ExampleRobolectricTest`: 3/3 passed), verifying all 24 Android `CalculatorConfigs`, PKR 250,000 direct loan EMI (`PKR 5,561.11` with zero USD FX multiplication), missing FX `null` safety, `WebsiteExporter` 69-asset ZIP packaging, and Compose `DynamicCalculatorForm` UI interaction.

5. **Static Credential & Legacy-Domain Scan**:
   - Command: `grep -rnE 'workers\.dev|pages\.dev|calcurank\.io|muhusman074|signInAnonymously|signInWithEmailAndPassword|\.apps\.googleusercontent\.com' app/src/main website --exclude-dir=build --exclude-dir=.gradle --exclude-dir=tests`
   - Result: **0 forbidden occurrences** (only the defensive migration filter in `PreferencesRepository.kt:43` matched).

Note: Interactive browser E2E automation (headless Chromium/Playwright) was not run because no headless browser runtime is installed in this container; web logic, markup/SEO audit, and Firestore security rules were verified via Node test suites, Python audit scripts, and the Firebase Firestore Emulator.

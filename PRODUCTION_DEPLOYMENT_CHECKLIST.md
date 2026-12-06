# CalcuRank Production Deployment Checklist

Canonical Domain: `https://calcurank.com/`
Owner / Administrator: **Muhammad Usman** (`muhusman074@gmail.com`)
Firebase Project: `gen-lang-client-0350460940`
Firestore Database ID: `ai-studio-android-calcuran-f3c4c97c-1716-4624-af5e-3c71fa686175`

---

## 1. Pre-Deployment Code & Rules Verification
- [x] Run `npm test` — confirm **67/67** tests pass across `math.test.js`, `audit.test.js`, `audit-regression.test.js`, `audit-phase5.test.js`, and `storage-cloud.test.js`.
- [x] Run Firestore Emulator security tests (`FIRESTORE_EMULATOR_HOST="127.0.0.1:8085" npm run test:rules`) — confirm **7/7** pass.
- [x] Run `python3 tools/build_sitemap.py && python3 tools/audit.py` — confirm **46 URLs written** and **0 problem(s)**.
- [x] Run Android verification (`gradle :app:testDebugUnitTest` and `compile_applet`) — confirm **0 errors** and synced `app/src/main/assets/website/asset_manifest.txt`.
- [x] Verify Firestore rules deployed to target named DB (`ai-studio-android-calcuran-...`).

## 2. Firebase Console & Cloud Security Checks
- [ ] In Firebase Authentication → **Sign-in method**, ensure **Google** is enabled and Email/Password + Anonymous sign-in remain **Disabled**.
- [ ] In Firebase Authentication → **Settings → Authorized domains**, verify `calcurank.com`, `www.calcurank.com`, and staging domains are authorized.
- [ ] Deploy Firebase Storage rules (`firebase deploy --only storage`) referencing `/storage.rules` if using Firebase Storage on a Blaze plan.
- [ ] Verify Firebase App Check (reCAPTCHA v3 / Play Integrity) enforcement before heavy production traffic.

## 3. Google Search Console & Hosting Configuration
- [ ] Sign in to `/audit/` as `muhusman074@gmail.com` → open **Owner Site Settings**, paste your **Google Search Console Verification Token**, and click **Publish Owner Site Settings** (and optionally update static `<meta name="google-site-verification" content="...">` for immediate HTML meta crawler verification prior to JS execution).
- [ ] Deploy the `website/` directory to Cloudflare Pages (`_headers`, `_redirects`), Netlify (`netlify.toml`), or Vercel (`vercel.json`) serving strict HTTPS and CSP headers.
- [ ] Verify HTTP response headers on `https://calcurank.com/` and `https://calcurank.com/audit/` (confirm `Content-Security-Policy`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`).
- [ ] Verify `/embed/loan-calculator/` or `/embed/compound-interest-calculator/` allows third-party iframe embedding (`frame-ancestors *`).
- [ ] Submit `https://calcurank.com/sitemap.xml` inside Google Search Console and inspect indexing status for `/`, `/audit/`, `/audit/documentation/`, `/audit/user-manual.html`, and sample `/tools/*/` URLs.

## 4. Post-Deploy Smoke Test (Live Browser)
- [ ] Load `/` and test live currency switching (e.g. `USD` -> `PKR`) on Loan Calculator and Compound Interest Calculator — verify direct active currency formatting without double FX multiplication.
- [ ] Open `/audit/` signed out — confirm Google Sign-In gate blocks workspace access cleanly with zero uncaught console errors.
- [ ] Sign in with Google on `/audit/` — test client/engagement creation, TB `.xlsx` import preview, Lead Schedule workpaper save & independent review sign-off rule, and cloud sync badge (`Cloud Synced`).
- [ ] Export Android release APK/AAB via AI Studio Build / Gradle and verify Calculator + Website Exporter ZIP flow on physical/emulator device.

# Roamio Test & Verification Report

## 1. Automated Unit, Engine & API Security Tests (`npm test`)

- **Command:** `npm test` (`vitest run`)
- **Result:** **3 test files passed (39 tests passed)**, **1 test file skipped (`firestore.rules.test.ts` — 11 tests skipped; blocked on missing `java` runtime for Firestore Emulator)**.

### Executed & Passing Suites (39/39)
1. **`src/server/__tests__/security.test.ts` (9/9 passed)**
   - Missing, malformed, and invalid Firebase ID tokens rejected with `401` on `/api/gemini/stop-insights` and `/api/gemini/trip-summary`.
   - Unverified Google accounts rejected with `403`.
   - Strict Zod validation (`400`) and malformed JSON safe error response (`400`).
   - Per-user (`12/10m`) and global (`60/10m`) sliding-window rate limits (`429`, `Retry-After`, `X-RateLimit-*`) and window recovery.
   - Non-leaking `503` (missing `GEMINI_API_KEY`) and `502` (upstream failure) responses.
   - Explicit upstream timeout (`504`) and oversized payload `>256kb` (`413`) handling.
   - Control-character sanitization, `<untrusted_trip_data>` XML escaping, bounded rate-limiter memory, `/api/health` (`roamio-server`), authenticated happy paths, and stripping of `stops[].notes` before calling Gemini.
2. **`src/engine/__tests__/engine.test.ts` (23/23 passed)**
   - Late-joiner and early-leaver eligibility boundaries, timezone-normalized comparisons, invalid expense timestamps, and fail-closed handling when `leftAt` is non-empty and unparseable.
   - Integer minor-unit parsing/formatting across `INR`, `USD`, `EUR`, `GBP`, `JPY` (`0` decimals), floating-point edge cases (`19.99`, `0.1 + 0.2`), safe large integers (`10_000_000_000`), and invalid format rejections.
   - Equal splits with duplicate participant deduplication, payer-as-participant non-self-debt, exact split sum validation, ledger invariant checks, circular debt cancellation, exact subset-backtracking vs greedy, and large-group (`>12`) greedy fallback.
   - Randomized property-based test across 50 seeded multi-payer trips verifying zero-sum conservation (`sum(paid) === sum(consumed) === totalSpend`, `sum(netBalance) === 0`, zero residual after `simplifyDebts`).
   - Rajasthan Heritage Loop scenario (`₹12,600`, Day-4 Neha `₹300` share, 3 transfers) and 50-stop route reconciliation with duplicate stop names and distinct IDs.
3. **`src/security/__tests__/firestoreRulesStatic.test.ts` (7/7 passed)**
   - Default-deny catch-all, `isVerifiedUser()`, strict ID/code regexes, `/users` / `/invitations` / `/trips` list restrictions, atomic invite-join `existsAfter`/`getAfter` coupling, `isActiveTripMember(tripId)` on settlements & activity logs, `sharesMinor` key parity, `currency == baseCurrency`, `fromMemberId != toMemberId`, immutable activity logs, and `SCHEMA_LIMITS` / enum sync with `firebase-blueprint.json`.

### Blocked / Skipped Suite (11/11 skipped in-container)
- **`firestore.rules.test.ts` (`@firebase/rules-unit-testing`)**
  - **Exact Blocker:** `which java` returned nothing (`java` runtime not installed in container). Firebase Firestore Emulator requires Java to run locally, so `FIRESTORE_EMULATOR_HOST` cannot be started here (`11` tests skipped cleanly via `describe.skipIf(!HAS_EMULATOR)`).
  - **Action to Execute:** Run `firebase emulators:exec --only firestore "npm run test:rules"` on a host with Java 17+.

## 2. TypeScript, Build, ESLint & Live Server Checks

- **`npx tsc --noEmit` (`npm run lint`):** **Passed** (exit code 0).
- **`npx eslint firestore.rules`:** **Passed** (exit code 0, 0 errors/warnings). Note: `eslint.config.mjs` configures ESLint solely for `firestore.rules`.
- **`npm run build` (`vite build`):** **Passed** in 1.95s with **0 chunk-size warnings** (`vendor-firestore` 471.46 kB, `index` 457.21 kB, `vendor-charts` 436.35 kB).
- **Rules Deployment (`DeployRules` RPC):** **Passed** (`{}`).
- **Live Browser E2E Verification:** **Blocked** — `playwright`, `chromium`, `google-chrome`, and `firefox` are absent in-container (`which` returned empty).

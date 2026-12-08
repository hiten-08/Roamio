# TripSplit Test & Verification Report

## 1. Automated Unit & Integration Tests (`npm test` / Vitest)
- **Command:** `npm test` (`vitest run`)
- **Summary:** **3 test files passed (33 tests passed)**, **1 emulator test file skipped (9 tests skipped — blocked on missing Java runtime)**.

### Passed Suites (33/33)
1. **`src/server/__tests__/security.test.ts` (7/7 passed)**
   - Rejects unauthenticated requests (`401`) and unverified-email ID tokens (`403`) on both `POST /api/gemini/stop-insights` and `POST /api/gemini/trip-summary`.
   - Enforces strict Zod request schema validation (`400`) and safe malformed JSON handling (`400`).
   - Verifies per-user sliding-window rate limiting (`12` req / `10 min`) and window expiry recovery (`429` + `Retry-After` + `X-RateLimit-*`).
   - Verifies global ceiling (`60` req / `10 min`) across distinct users (`429`).
   - Verifies non-leaking `503` / `502` error messages when `GEMINI_API_KEY` is missing or upstream fails.
   - Verifies control-character prompt sanitization and bounded rate-limiter memory eviction.
2. **`src/engine/__tests__/engine.test.ts` (19/19 passed)**
   - Dynamic late-joiner & early-leaver eligibility boundaries (including timezone offset normalization and invalid timestamps).
   - Minor-unit parsing/formatting (`toMinorUnits`, `formatMinorUnits`) across `INR`, `USD`, `EUR`, `JPY` (`0` decimals), floating-point tricky decimals (`19.99`, `0.1 + 0.2`), and invalid format rejections.
   - Deterministic equal splits, payer-as-participant non-self-debt, exact split sum validation, unbalanced ledger invariant rejection, circular debt cancellation, and exact backtracking beating greedy (`4` vs `5` transfers).
   - Large-group (`> 12` balances) greedy fallback flagged transparently (`isGuaranteedOptimal: false`).
   - Rajasthan Heritage Loop scenario (`₹12,600` total, Neha `₹300` share, 3 transfers to Aman) & zero-expense empty trip.
   - Route reconciler: mid-route insertion preserving unaffected legs, reordering, deletion, 0/1-stop routes, reversed pairs (`A->B` vs `B->A`), index clamping, and out-of-bounds guards.
3. **`src/security/__tests__/firestoreRulesStatic.test.ts` (7/7 passed)**
   - Verifies global default-deny catch-all, `isVerifiedUser()` enforcement, strict ID/code regex checks, `/users` & `/invitations` & `/trips` list restrictions, `resource.data` list bindings, atomic `existsAfter`/`getAfter` invite-join coupling, settlement `markedBy == request.auth.uid`, immutable activity logs, and exact `SCHEMA_LIMITS` / enum synchronicity with `firebase-blueprint.json`.

### Blocked / Skipped Suite (9/9 skipped in-container)
- **`firestore.rules.test.ts` (`@firebase/rules-unit-testing`)**
  - **Blocker:** `java -version` returned `java: not found`. The Firebase Firestore Emulator requires a Java runtime to boot locally, so `FIRESTORE_EMULATOR_HOST` could not be started in this container (`9` runtime emulator tests skipped cleanly via `describe.skipIf(!HAS_EMULATOR)`). Run `firebase emulators:exec --only firestore "npm run test:rules"` in an environment with Java installed to execute live emulator assertions.

## 2. TypeScript, Build, Security Rules & Server Health
- **`npm run lint` (`tsc --noEmit`):** **Passed** (exit code 0).
- **`npm run build` (`vite build`):** **Passed** — code-split vendor chunks (`vendor-firestore`, `vendor-firebase`, `vendor-charts`, `vendor-d3`, `vendor-icons`) and lazy-loaded workspace routes/tabs.
- **`npx eslint firestore.rules` (`@firebase/eslint-plugin-security-rules`):** **Passed** (0 errors, 0 warnings). Note: `eslint.config.mjs` scopes ESLint strictly to Firestore security rules.
- **`DeployRules` RPC:** **Passed** — deployed hardened `firestore.rules` to Firebase project `driven-overview-bc43l`.
- **Live Server Checks (`http://localhost:3000`):**
  - `GET /api/health` → `200 OK` (`{"ok":true,"service":"tripsplit-server"}`).
  - `POST /api/gemini/stop-insights` (no token) → `401 Unauthorized`.
  - `POST /api/gemini/trip-summary` (invalid Bearer token) → `401 Unauthorized`.

## 3. Dependency Audit (`bun audit --audit-level=high`)
- Reported 1 transitive high advisory in `@grpc/grpc-js` (`<1.13.6`, pulled transitively via `firebase` / `firebase-admin`).

## 4. Live Browser & OAuth Flows — **Not executed**
- **Blocker:** No headless browser (`playwright`, `chromium`, `google-chrome`) is installed in this container, so interactive Google OAuth login, Firestore emulator/live browser mutations, and multi-viewport visual/accessibility checks require interactive verification in the AI Studio preview or a local browser.

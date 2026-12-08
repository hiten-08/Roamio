# TripSplit Test & Verification Report

## 1. Automated Unit Tests (`npm test` / Vitest) — **Passed**
- **File:** `src/engine/__tests__/engine.test.ts`
- **Result:** 14 passed, 0 failed (`vitest run`).
- **Covered Scenarios:**
  1. Mid-trip joiner excluded from earlier expenses by default.
  2. Early leaver excluded from expenses after `leftAt` boundary.
  3. Selective participant splitting affects only chosen members.
  4. Payer who also consumes does not owe themselves.
  5. Uneven splits (e.g., 100 paise / 3 = 34 + 33 + 33) sum exactly to total.
  6. Circular debts (`A -> B -> C -> A`) cancel to 0 transfers.
  7. Exact opposite pairs & small groups (`<= 12` non-zero balances) solved via optimal backtracking.
  8. Large groups (`> 12` non-zero balances) settle cleanly via greedy fallback flagged `isGuaranteedOptimal: false`.
  9. Zero/negative/invalid exact splits rejected; large integer minor units preserved.
  10. Rajasthan Heritage Loop Demo verified (`₹12,600` total, Neha `₹300` share only, 3 transfers to Aman).
  11. Empty trip analytics with zero expenses handled without NaN or errors.
  12. Historical expense immutability on late joiner, comma-formatted amount parsing (`12,600.50`), and ledger invariant (`sum(paidMinor) === totalSpendMinor === sum(consumedMinor)`).
  13. Inserting a stop (`Ajmer`) between `Jaipur` and `Pushkar` preserves `Delhi->Jaipur` (`train`) and `Pushkar->Udaipur` (`bus`) and replaces only the split leg.
  14. Reordering and deleting stops updates stop ordering and route legs deterministically.

## 2. TypeScript, Build, Security Rules & Server Health — **Passed**
- `npm run lint` (`tsc --noEmit`): **Passed** (exit code 0).
- `npm run build` (`vite build`): **Passed** (built `dist/` cleanly).
- `npx eslint firestore.rules` (`@firebase/eslint-plugin-security-rules`): **Passed** (0 errors, 0 warnings).
- `DeployRules` RPC: **Passed** — deployed updated `firestore.rules` (including `existsAfter`/`getAfter` atomic batch support for Rajasthan demo cloning) to Firebase project `driven-overview-bc43l`.
- Express + Vite dev server (`http://localhost:3000/` and `http://localhost:3000/api/health`): **Passed** (HTTP 200 OK).

## 3. Code Audit Fixes Verified via Static & Unit Checks — **Passed**
- Google Sign-In concurrent `users/{uid}` `setDoc` race resolved via `inFlightProfileSyncs` deduplication and friendly `formatAuthError` handling (`src/context/AuthContext.tsx`).
- Rajasthan Demo Firestore cloning `PERMISSION_DENIED` batch failure resolved via atomic `existsAfter`/`getAfter` rules (`firestore.rules`) and schema truncation/upsert guards (`src/services/firestoreTripService.ts`).
- Raw `FirestoreErrorInfo` JSON error leakage eliminated across UI components using `formatUserFacingError` (`src/lib/firebase.ts`).
- Added 2-step inline delete/leave confirmations and `try/catch` error handling across `Dashboard.tsx`, `ExpensesTab.tsx`, `RoutePlannerTab.tsx`, `MembersTab.tsx`, and `AnalyticsSettlementTab.tsx`.
- Added automatic exact-split prefill when switching from equal split in `ExpenseModal.tsx`.

## 4. Live Interactive Browser & OAuth Flows — **Not tested**
- **Reason:** Headless Chromium / Playwright is not installed in this container environment (`which playwright chromium google-chrome` returned none), and live Google Sign-In popup/Firestore writes require interactive browser authentication.
- **Items Not Tested in Live Browser:** Multi-viewport visual inspection (`360×800`, `390×844`, `768×1024`, `1024×768`, `1440×900`, `1920×1080`), scroll-driven backdrop FPS profiling in a real browser window, live Google OAuth popup flow, and live Firestore clone persistence end-to-end in the browser.

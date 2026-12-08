# Roamio — Final Verification Report

**Application:** Roamio (*Plan together. Travel freely. Settle smarter.*)  
**Verdict:** **Ready for controlled beta testing.**

## 1. Hardening Summary Across Phases
- **Phase 1 — Security Hardening:**
  - `firestore.rules`: Enforced `isActiveTripMember(tripId)` on `settlements` create/update and `activityLogs` create (blocking former/left members from writing financial records or logs while retaining historical reads); enforced `currency == trip.baseCurrency` and `payerMemberId` existence on `expenses`; enforced `sharesMinor` 1-to-1 key parity with `participantMemberIds`; enforced `fromMemberId != toMemberId`, `markedBy.size() >= 1`, and `settledAt` status parity on `settlements`; enforced `existing().status == 'active'` + `leftAt` length on member self-leave; deployed to `driven-overview-bc43l` via `DeployRules` RPC.
  - `src/services/firestoreTripService.ts`: Converted `joinTripWithCode` and `markSettlementInFirestore` to Firestore `runTransaction`; enforced pre-write validation on trip creation, expense keys/shares/integers, and settlement currency/distinct-party/no-duplicate rules.
  - `server.ts` & `src/server/security.ts`: Added `withTimeout(..., 15_000)` / `GeminiTimeoutError` (`504`), `entity.too.large` (`413`), `<untrusted_trip_data>` XML escaping + `systemInstruction` prompt-injection defense, client + server stripping of `stops[].notes`, production missing-key warning, and `roamio-server` `/api/health`.
- **Phase 2 — Financial & Route Engines:**
  - `src/engine/money.ts`: Fixed `isMemberEligibleForExpense` fail-open edge case when `member.leftAt` is non-empty and unparseable (now fails closed: `false`).
  - `src/engine/route.ts`: Verified 0-stop, 1-stop, 50-stop, reversed-pair, and duplicate-stop-name reconciliation.
- **Phase 3 — Automated Testing:**
  - `npm test` (`vitest run`): **39 passed** (`security.test.ts` 9, `engine.test.ts` 23 including 50-seed randomized conservation-of-money property test, `firestoreRulesStatic.test.ts` 7), **11 skipped** (`firestore.rules.test.ts` — blocked on missing `java` in-container).
- **Phase 4 — Accessibility (WCAG 2.2 AA):**
  - Created `src/hooks/useAccessibleDialog.ts` and wired initial focus placement, `Tab`/`Shift+Tab` trapping, `Escape` closing, and **focus restoration** across all 8 modal dialogs (`Dashboard.tsx`, `TripWorkspace.tsx`, `RoutePlannerTab.tsx`, `ExpenseModal.tsx`, `MembersTab.tsx`). Fixed `LandingPage.tsx` Chapter 4 heading (`<h3>` -> `<h2>`) and modal headings.
- **Phase 5 — Performance & Reliability:**
  - Updated `vite.config.ts` `manualChunks` (`vendor-charts-layers`, `vendor-charts`, `vendor-firestore`, `vendor-firebase`, etc.) eliminating all `>500 kB` build warnings (`vite build` in `1.95s`). Stabilized callbacks in `src/App.tsx`.
- **Phase 6 — Branding Polish:**
  - Updated user-facing copy, HTML `<title>`/`og:*`, `package.json`, `server.ts`, CSV/print exports, and fallback auth domain to **Roamio** (*Plan together. Travel freely. Settle smarter.*), preserving internal migration DB ID (`ai-studio-tripsplit-c325f0f3-3202-4cf0-91cb-e5fd64a21a19` in `firebase-applet-config.json`) and `metadata.json` name per platform constraint.

## 2. Known Environment Blockers (Not Executed In-Container)
1. **Firestore Emulator (`firestore.rules.test.ts`):** `java` is not installed (`which java` empty), so `11` emulator tests were skipped.
2. **Browser E2E & Live DOM/axe Checks:** No `playwright`, `chromium`, or `firefox` binary is installed in-container.
3. **Transitive Advisory:** `bun audit` notes `@grpc/grpc-js` inside Firebase SDK dependencies (no direct upgrade available without breaking upstream SDK pins).

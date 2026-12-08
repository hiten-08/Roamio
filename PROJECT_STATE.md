# TripSplit — Project State

- **Current Implementation Status:** Security-hardened full-stack application with verified Firebase ID-token authentication, per-user/global rate limiting, and Zod validation on Gemini endpoints; hardened Firestore security rules (`firestore.rules`) deployed via `DeployRules`; expanded financial/route edge-case unit tests; accessibility landmarks/ARIA/label bindings across modals and workspaces; and lazy-loaded route/tab code splitting.
- **Database Configuration:** Provisioned Firebase project `driven-overview-bc43l`, Firestore database `ai-studio-tripsplit-c325f0f3-3202-4cf0-91cb-e5fd64a21a19` (Enterprise Edition) via `ProvisionFirebase` RPC; latest hardened `firestore.rules` linted and deployed via `DeployRules` RPC.
- **Files Created & Modified:**
  - `server.ts`, `src/server/security.ts`, `src/server/__tests__/security.test.ts`
  - `firestore.rules`, `firestore.rules.test.ts`, `src/security/__tests__/firestoreRulesStatic.test.ts`, `firebase-blueprint.json`
  - `src/context/AuthContext.tsx`, `src/services/firestoreTripService.ts`, `src/types/tripsplit.ts`
  - `src/engine/money.ts`, `src/engine/route.ts`, `src/engine/__tests__/engine.test.ts`
  - `package.json`, `vite.config.ts`, `src/App.tsx`, `src/components/LandingPage.tsx`, `src/components/Dashboard.tsx`, `src/components/TripWorkspace.tsx`, `src/components/RoutePlannerTab.tsx`, `src/components/ExpensesTab.tsx`, `src/components/ExpenseModal.tsx`, `src/components/MembersTab.tsx`, `src/components/AnalyticsSettlementTab.tsx`
- **Known Blockers & Limitations:**
  - `java: not found` in this container prevents booting the local Firestore Emulator to execute `firestore.rules.test.ts` (`9` tests skipped when `FIRESTORE_EMULATOR_HOST` is unset).
  - No headless browser (`playwright` / `chromium` / `google-chrome`) is installed in-container for live OAuth popup or browser rendering E2E verification.
  - `bun audit` notes 1 transitive advisory in `@grpc/grpc-js` from `firebase` / `firebase-admin`.
- **Next Actions:** Run `firebase emulators:exec --only firestore "npm run test:rules"` in an environment with Java installed, test Google Sign-In and Gemini concierge features in the live preview, and review `firestore.rules` before broad public rollout.

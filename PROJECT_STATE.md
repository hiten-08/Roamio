# TripSplit — Project State

- **Current Implementation Status:** Audited full-stack application, resolved Google Sign-In profile sync race and Rajasthan Demo cloning batch permissions, hardened UI error handling and confirmations, and implemented a scroll-responsive atmospheric backdrop system across all views.
- **Database Configuration:** Provisioned Firebase project `driven-overview-bc43l`, Firestore database `ai-studio-tripsplit-c325f0f3-3202-4cf0-91cb-e5fd64a21a19` (Enterprise Edition) via `ProvisionFirebase` RPC; audited rules deployed via `DeployRules` RPC.
- **Files Created & Modified:**
  - `firebase-blueprint.json`, `firestore.rules`, `security_spec.md`, `eslint.config.mjs`
  - `server.ts`, `package.json`, `index.html`, `metadata.json`, `src/index.css`
  - `src/types/tripsplit.ts`, `src/engine/money.ts`, `src/engine/route.ts`, `src/engine/__tests__/engine.test.ts`
  - `src/data/rajasthanDemo.ts`, `src/lib/firebase.ts`, `src/context/AuthContext.tsx`, `src/services/firestoreTripService.ts`
  - `src/components/DynamicBackdrop.tsx`, `src/components/Reveal.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/LandingPage.tsx`, `src/components/Dashboard.tsx`, `src/components/TripWorkspace.tsx`, `src/components/RoutePlannerTab.tsx`, `src/components/ExpensesTab.tsx`, `src/components/ExpenseModal.tsx`, `src/components/MembersTab.tsx`, `src/components/AnalyticsSettlementTab.tsx`, `src/App.tsx`
- **Completed Features:** All Sections 4.1–4.6 requirements, Rajasthan Heritage Loop demo sandbox + 1-click Firestore cloning, Google Sign-In auth, real-time Firestore sync, optimistic concurrency checks, CSV & print/PDF exports, server-side Gemini route/summary concierge, and GPU-composited scroll-responsive atmospheric backdrop.
- **Known Limitations:** Debt simplification uses exact optimal backtracking for up to 12 remaining non-zero balances and falls back to sorted greedy matching for larger groups (>12). Interactive browser OAuth & viewport rendering could not be executed in-container because no headless browser is installed.
- **Last Verified State:** `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`), `npm test` (14/14 Vitest tests), `npx eslint firestore.rules`, and `http://localhost:3000/` + `/api/health` (HTTP 200) all passed.
- **Next Actions:** Test Google Sign-In and "Clone Rajasthan Demo" directly in the live AI Studio preview, review `firestore.rules` before broad sharing, and publish when ready.

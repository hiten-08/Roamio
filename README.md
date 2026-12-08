# Roamio

**Plan together. Travel freely. Settle smarter.**

Roamio is a collaborative group trip planner with multi-stop route management, dynamic mid-trip membership, integer minor-unit expense splitting, live balances, and minimum-transaction debt settlement.

## Problem Statement
Group trips rarely stay a simple A-to-B journey with a static list of travelers. Friends join mid-trip, leave early, insert intermediate stops, change travel modes per leg, and pay uneven or fixed advance costs. Roamio models these real-world dynamics deterministically in real time.

## Key Features
- **Multi-User Collaboration & RBAC:** Google Sign-In via Firebase Auth, real-time Cloud Firestore `onSnapshot` listeners, shareable invite links (`?join=CODE`) & 8-character join codes, and strict `Trip Admin` vs. `Member` roles enforced in `firestore.rules`.
- **Multi-Stop Route Planner:** Unlimited intermediate stops, insert-between-stops workflow, stop reordering/deletion, independent travel modes per leg (`car`, `bus`, `train`, `flight`, `bike`, `walking`), planned arrival/departure timestamps, stay durations, and a topological route schematic.
- **Dynamic Membership & Late-Joiner Logic:** Records `joinedAt` and `leftAt` timestamps per member. Expenses dated before a member joined or after they left exclude them automatically by default (with optional Trip Admin override).
- **Deterministic Minor-Unit Financial Engine:** Stores all amounts in integer minor units (e.g., paise for INR). Supports equal splits (with deterministic remainder distribution) and exact splits (with strict sum validation).
- **Live Balances & Analytics:** Real-time Paid, Consumed, and Net Balance tracking plus Recharts visualizations (Category Breakdown, Day-Wise Spending Trend, Paid vs. Consumed).
- **Minimum-Transaction Settlement:** Eliminates circular debts (`A -> B -> C -> A`) using optimal backtracking for small groups (`<= 12` non-zero balances) and greedy matching fallback for larger groups.
- **Additional Capabilities:** Isolated interactive **Rajasthan Heritage Loop** demo sandbox, CSV export, Print/PDF settlement report, chronological activity timeline, and optional server-side Gemini route/food/recap concierge (`@google/genai`).

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend & Persistence:** Express (`server.ts`), Firebase Auth (Google Sign-In), Cloud Firestore, Firestore Security Rules
- **AI Concierge (Non-Financial Only):** Google GenAI SDK (`gemini-4-hydrogen`) via `/api/gemini/*` with Firebase ID-token auth, sliding-window rate limits, Zod validation, and 15s timeouts
- **Testing & Linting:** Vitest (`npm test`), TypeScript (`tsc --noEmit`), ESLint Security Rules (`npx eslint firestore.rules`)

## Database Model
- `/users/{userId}` & `/users/{userId}/tripRefs/{tripId}`
- `/invitations/{inviteCode}`
- `/trips/{tripId}` with subcollections: `members`, `stops`, `routeLegs`, `expenses`, `settlements`, `activityLogs`

## Late-Joiner & Settlement Logic
- **Eligibility:** A member is eligible by default when `joinedAt <= expenseTimestamp` and (`leftAt` is empty or `expenseTimestamp <= leftAt`); malformed non-empty `leftAt` fails closed. Fixed advance expenses retain their explicit participant list and never auto-add later joiners.
- **Settlement:** All net balances are verified to sum to `0`. Exact opposite pairs cancel first; remaining balances up to 12 members are solved via optimal backtracking search so debtors never pay more than their net debt and circular debts collapse to zero transfers.

## Local Setup
1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (optional, only for AI travel guides/recaps).
2. Ensure `firebase-applet-config.json` points to your Firebase project and deploy `firestore.rules`.
3. Install dependencies and start the server:
   ```bash
   npm install
   npm run dev
   ```
4. Run unit/security tests, type checks, and production build:
   ```bash
   npm test
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```
5. Run Firestore Emulator rules tests (requires Java 17+):
   ```bash
   firebase emulators:exec --only firestore "npm run test:rules"
   ```

# Roamio Security Audit

**Product:** Roamio (*Plan together. Travel freely. Settle smarter.*)  
**Firebase Project:** `driven-overview-bc43l`  
**Firestore Database:** `ai-studio-tripsplit-c325f0f3-3202-4cf0-91cb-e5fd64a21a19`

## 1. Firestore Authorization & Membership Isolation (`firestore.rules`)

- **Default Deny Catch-All:** `match /{document=**} { allow read, write: if false; }` at the top of `firestore.rules`.
- **Verified Identity & Strict IDs:** All state-mutating rules enforce `isVerifiedUser()` (`request.auth != null && request.auth.token.email_verified == true`), strict document ID regex `^[a-zA-Z0-9_\-]+$`, and invite code regex `^[A-Z0-9]+$`.
- **PII & Enumeration Controls:**
  - `/users/{userId}`: `get` restricted to `isOwner(userId)`; `list: if false`; `delete: if false`.
  - `/users/{userId}/tripRefs/{tripId}`: `list` bound to `resource.data.uid == request.auth.uid`; `create`/`update` verify member doc exists (`exists` or `existsAfter`).
  - `/invitations/{inviteCode}`: `list: if false` (no invite enumeration); `get` requires authentication + valid code format; `update` allows either admin metadata edits or atomic `useCount == existing().useCount + 1` strictly coupled with `existsAfter(.../members/$(request.auth.uid))` (`role == 'member'`).
  - `/trips/{tripId}`: `list: if false`; `get` requires `isTripMember(tripId)`; updates strictly admin-only with monotonically increasing `version == existing().version + 1`.
- **Former / Left Member Isolation:**
  - `isActiveTripMember(tripId)` checks both membership existence and `getMember(tripId).status == 'active'`.
  - Active membership is required on **all financial and timeline writes**: `stops` (create/update/delete), `routeLegs` (create/update/delete), `expenses` (create/update/delete), `settlements` (create/update), and `activityLogs` (create).
  - Former/left members retain historical read-only access (`isTripMember(tripId)`) so they can review past balances and exports, while being blocked from creating, updating, or deleting financial records or activity logs.
  - Self-leave updates on `/members/{memberId}` require `existing().status == 'active'`, `incoming().status == 'left'`, and `incoming().leftAt.size() >= 10`.

## 2. Financial Integrity & Settlement Concurrency (`firestore.rules` + `firestoreTripService.ts`)

- **Integer Minor Units:** All monetary amounts are validated as positive integers (`1 <= amountMinor <= 10,000,000,000`) in Rules and `Number.isSafeInteger` in TypeScript.
- **Database Boundary Validation on Expenses:**
  - `currency == get(.../trips/$(tripId)).data.baseCurrency` enforced on create and update.
  - `exists(.../members/$(incoming().payerMemberId))` enforced on create and update.
  - `sharesMinor` map keys must match `participantMemberIds` 1-to-1 (`keys().hasAll(...)` and `keys().hasOnly(...)`).
  - `overriddenMemberIds.size() > 0` requires `isTripAdmin(tripId)`.
- **Documented Rules Language Limitation (Arbitrary Map Summation):**
  - Firestore Security Rules CEL does not support looping over up to 50 dynamic map keys to compute `sum(sharesMinor.values()) == amountMinor` inside Rules.
  - **Mitigation:** Pre-write strict validation in `saveExpenseInFirestore` (integer check, unique participants, exact key parity, and sum invariance), plus fail-closed invariant checks in `computeMemberBalances` and `validateExactSplitMinor`.
- **Concurrency-Safe Invites & Settlements (`runTransaction`):**
  - `joinTripWithCode` runs inside Firestore `runTransaction` to prevent race conditions when incrementing `invitations.useCount` near `maxUses`.
  - `markSettlementInFirestore` runs inside Firestore `runTransaction`: verifies distinct `fromMemberId !== toMemberId`, checks both member docs exist, validates `trip.baseCurrency === currency`, rejects duplicate `'settled'` submissions (`CONFLICT`), rejects stale amount/currency edits (`CONFLICT`), and writes `activityLogs` atomically.
  - In `firestore.rules`: `isValidSettlement` enforces `fromMemberId != toMemberId`, `settledAt` parity (`pending` -> empty, `settled` -> `>= 10` chars), `markedBy == request.auth.uid`, and `(existing().status == 'pending' || isTripAdmin(tripId))` so completed settlements cannot be silently overwritten by non-admins.

## 3. Gemini API Endpoint Hardening (`server.ts`, `src/server/security.ts`)

- **Authentication:** `createFirebaseAuthMiddleware` verifies Bearer Firebase ID tokens via `firebase-admin/auth` (`verifyIdToken`) and rejects missing/tampered tokens (`401`) and unverified emails (`403`).
- **Rate Limiting:** Three-tier sliding-window limiters: pre-auth IP ceiling (`60 / 10 min`), per-user authenticated UID (`12 / 10 min`), and global ceiling (`60 / 10 min`) with `X-RateLimit-*` and `Retry-After` headers (`429`).
- **Payload Validation & Size Limits:**
  - `express.json({ limit: '256kb' })` with explicit `entity.too.large` -> HTTP `413` and `entity.parse.failed` -> HTTP `400`.
  - Strict Zod schemas (`StopInsightsRequestSchema`, `TripSummaryRequestSchema`) cap array lengths (`<= 100` stops/legs) and string lengths.
- **Explicit Timeout & Safe Errors:** Both routes and `createDefaultGeminiGateway` enforce `withTimeout(..., 15_000)` mapping timeouts to HTTP `504` (`{ error: 'AI service timed out. Please try again.' }`), missing `GEMINI_API_KEY` to HTTP `503`, and upstream SDK failures to HTTP `502` without exposing stack traces or keys.
- **Prompt Injection Defense & Data Minimization:**
  - Untrusted trip/stop/category strings pass through `sanitizePromptText` (strips ASCII control characters), are serialized via `serializeUntrustedPromptJson` (escaping `<` and `>`), and are isolated inside `<untrusted_trip_data>...</untrusted_trip_data>` paired with a strict `systemInstruction`.
  - Private `stops[].notes` are omitted on the client (`RoutePlannerTab.tsx`) and stripped again on the server before calling Gemini. No member UIDs, emails, or expense ledgers are sent to Gemini.
- **Architecture Note (Starter Tier Admin SDK IAM):** On Google-hosted Firebase Starter Tier deployments, `firebase-admin` Firestore reads (`adminDb.get`) fail with `7 PERMISSION_DENIED` due to GCP IAM restrictions, whereas `verifyIdToken()` requires no IAM and works reliably. Accordingly, Express verifies Firebase ID tokens while all Firestore trip data stays behind client SDK + `firestore.rules`.

## 4. Secrets & Deployment Hygiene

- `GEMINI_API_KEY` is read exclusively server-side in `server.ts` (`getGeminiClient()`).
- `.env` is ignored via `.gitignore` (`.env*`, `!.env.example`); `.env.example` contains placeholders only; no private service-account JSON keys exist in the repository.
- Hardened `firestore.rules` was linted (`npx eslint firestore.rules`, exit 0) and deployed via `DeployRules` RPC.

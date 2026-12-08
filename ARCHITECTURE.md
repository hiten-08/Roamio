# TripSplit Architecture

## System Overview
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Recharts.
- **Server Runtime:** Express (`server.ts`) hosting Vite middleware in dev (`tsx server.ts`), static `dist/` in production (`node server.ts`), and server-side `@google/genai` (`gemini-4-hydrogen`) endpoints for non-financial travel suggestions and narrative trip recaps.
- **Database & Auth:** Firebase Authentication (Google Sign-In) and Cloud Firestore with real-time `onSnapshot` listeners and hardened Security Rules (`firestore.rules`).

## Firestore Data Model
- `/users/{userId}` — Private user profile (PII isolated to owner).
- `/users/{userId}/tripRefs/{tripId}` — Per-user trip index for O(1) dashboard loading.
- `/invitations/{inviteCode}` — Get-only invite code validation docs (listing blocked).
- `/trips/{tripId}` — Root trip metadata (`status`, `version`, `baseCurrency`, `joinCode`).
  - `/members/{memberId}` — Role (`admin`/`member`), `status` (`active`/`left`), `joinedAt`, `leftAt`.
  - `/stops/{stopId}` — Ordered route stops (`order`, arrival/departure, stay duration, notes).
  - `/routeLegs/{legId}` — Directed consecutive stop pairs (`fromStopId`, `toStopId`, `travelMode`).
  - `/expenses/{expenseId}` — Integer minor-unit amounts (`amountMinor`), `sharesMinor`, `overriddenMemberIds`, `version`.
  - `/settlements/{settlementId}` — Confirmed settlement transfer statuses.
  - `/activityLogs/{logId}` — Immutable chronological audit log.

## Deterministic Engine
All financial math (`src/engine/money.ts`) and route leg reconciliation (`src/engine/route.ts`) execute as pure, deterministic TypeScript functions independent of UI and LLMs.

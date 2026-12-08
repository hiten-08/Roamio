# TripSplit Requirements Checklist (Sections 4.1–4.7)

## 4.1 Trip & Group Management
- [x] Create trip with name, origin, destination, start/end dates, and base currency.
- [x] Invite others via shareable `?join=CODE` link and 8-char cryptographic join code.
- [x] Join ongoing trips anytime with recorded `joinedAt` timestamp.
- [x] Mark members left/inactive from a specified `leftAt` timestamp.
- [x] Roles: Trip Admin (manages members, settings, overrides, close/reopen) and Member.
- [x] Real-time shared data via Cloud Firestore `onSnapshot` listeners.

## 4.2 Route Planning with Multiple Stops
- [x] Support origin, destination, and unlimited intermediate stops.
- [x] Add, edit, remove, reorder, and insert stops between existing stops.
- [x] Independent travel mode (`car`, `bus`, `train`, `flight`, `bike`, `walking`) per consecutive leg.
- [x] Planned arrival, departure, stay duration, and stop notes.
- [x] Real-time route synchronization across group members without scrambling leg associations.

## 4.3 Expense Tracking
- [x] Title, amount (integer minor units), 6 categories (`Stay`, `Food`, `Transport`, `Activities`, `Shopping`, `Other`), timestamp, single payer, selected participants.
- [x] Equal split with deterministic minor-unit remainder distribution and Exact split with strict sum validation.
- [x] Late-joiner & early-leaver default eligibility (`joinedAt <= expenseTimestamp <= leftAt`) with explicit Trip Admin override.
- [x] Fixed/advance cost checkbox locking explicit participant list.

## 4.4–4.5 Live Balances, End-of-Trip Analytics & Settlement
- [x] Running paid, consumed, and net balances per member (sum strictly equals zero).
- [x] Total trip cost, per-member spend, category-wise Recharts bar chart, day-wise spending area chart, paid-vs-consumed grouped bar chart.
- [x] Minimized-transaction settlement plan with settled status persistence.

## 4.6–4.7 Experience & Extras
- [x] Mobile-first responsive UI with loading, empty, and error states.
- [x] Offline SVG topological route schematic map.
- [x] CSV export, Print/PDF report, Activity timeline, and server-side Gemini route & recap concierge.
- [x] Isolated pre-filled Rajasthan Heritage Loop demo scenario.

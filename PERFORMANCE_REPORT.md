# Roamio Performance Report

## Production Bundle Analysis (`vite build`)

- **Build Tool:** Vite v8.4.2 (Rolldown)
- **Total Build Time:** `1.95s`
- **Chunk Warning Status:** **0 warnings** (every generated JS chunk is under Vite's `500 kB` threshold).

### Chunk Breakdown
| Chunk | Size (Minified) | Gzip | Notes |
| --- | ---: | ---: | --- |
| `vendor-firestore` | `471.46 kB` | `141.79 kB` | Firebase Firestore SDK (lazy-split from main entry) |
| `index` | `457.21 kB` | `135.60 kB` | React runtime, motion, auth shell, landing page |
| `vendor-charts` | `436.35 kB` | `126.58 kB` | Recharts core + Redux state (loaded only on Settlement tab) |
| `vendor-firebase` | `99.69 kB` | `30.40 kB` | Firebase App + Auth |
| `vendor-charts-layers` | `74.60 kB` | `21.07 kB` | Recharts cartesian/polar/shape layers (lazy-split) |
| `TripWorkspace` | `42.12 kB` | `10.05 kB` | Lazy-loaded workspace route |
| `RoutePlannerTab` | `30.15 kB` | `6.40 kB` | Lazy-loaded tab |
| `useAccessibleDialog` | `30.08 kB` | `8.37 kB` | Shared accessible modal/helper chunk |
| `Dashboard` | `25.95 kB` | `4.97 kB` | Lazy-loaded dashboard route |
| `AnalyticsSettlementTab` | `23.20 kB` | `5.25 kB` | Lazy-loaded settlement & analytics tab |
| `MembersTab` | `21.48 kB` | `4.26 kB` | Lazy-loaded members tab |
| `ExpenseModal` | `16.50 kB` | `4.50 kB` | Lazy-loaded modal |
| `ExpensesTab` | `12.53 kB` | `3.10 kB` | Lazy-loaded expenses tab |
| `vendor-icons` | `12.28 kB` | `4.50 kB` | Lucide icon tree-shaken bundle |
| `index.css` | `60.43 kB` | `10.33 kB` | Tailwind CSS v4 bundle |

## Runtime Optimizations Applied

1. **Lazy Route & Tab Splitting (`App.tsx`, `TripWorkspace.tsx`):** `Dashboard`, `TripWorkspace`, `RoutePlannerTab`, `ExpensesTab`, `ExpenseModal`, `MembersTab`, and `AnalyticsSettlementTab` (which pulls `recharts`) all load on demand via `React.lazy` + `Suspense`.
2. **Stabilized View Callbacks (`App.tsx`):** Wrapped navigation and `onConsumeJoinCode` handlers in `useCallback` to avoid redundant `Dashboard` invite-lookup effect re-runs.
3. **Listener Lifecycle Cleanup:** `subscribeUserTrips` and `subscribeTripWorkspace` return composite unsubscribe functions invoked cleanly on unmount or trip switch.
4. **O(N) Deterministic Engines:** `computeTripAnalytics` and `reconcileRouteLegs` avoid repeated linear scans via `Map` lookups (`paidMap`, `consumedMap`, `existingByPair`) and memoization (`useMemo`).

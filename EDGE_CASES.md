# Edge Cases & Expected Behavior

1. **Mid-Trip Joiner (`joinedAt > expenseTimestamp`):** Excluded by default in `ExpenseModal`; historical expenses never retroactively include new joiners unless Trip Admin explicitly overrides.
2. **Early Leaver (`leftAt < expenseTimestamp`):** Excluded by default from all expenses dated after `leftAt` while retaining read access to settle prior balances.
3. **Selective Split & Payer Self-Consumption:** `computeMemberBalances` credits the payer `amountMinor` and debits each participant `sharesMinor[id]`; if the payer is also a participant, their net balance is `amountMinor - sharesMinor[payer]`.
4. **Uneven Rounding:** `calculateEqualSplitMinor` uses integer floor division in minor units (e.g., paise) and distributes remainder minor units deterministically in sorted `memberId` order so shares always sum to `amountMinor`.
5. **Circular Debts (`A -> B -> C -> A`):** Net balances cancel to `0`, producing `0` settlement transfers.
6. **Concurrent Edits:** Trips, stops, route legs, and expenses carry `version` counters checked inside Firestore `runTransaction` updates; version mismatches throw explicit `CONFLICT:` feedback instead of silently overwriting.
7. **Route Stop Insertion & Reordering:** `reconcileRouteLegs` keys legs by `(fromStopId, toStopId)`, preserving valid unchanged legs and creating only newly formed consecutive pairs.
8. **External API Failures:** Gemini endpoints (`/api/gemini/*`) are strictly non-financial and return clear HTTP error responses if unavailable without affecting core routing, splitting, or settlement math.

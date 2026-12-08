# TripSplit Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Master Gate Membership:** No user can read or write `/trips/{tripId}` or any subcollection (`members`, `stops`, `routeLegs`, `expenses`, `settlements`, `activityLogs`) unless `/trips/{tripId}/members/{request.auth.uid}` exists.
2. **PII Isolation:** `/users/{userId}` (containing `email`) is readable and writable exclusively by `request.auth.uid == userId`. Shared `/trips/{tripId}/members/{memberId}` documents omit emails.
3. **Role Protection (No Self-Promotion):** Only an existing Trip Admin (`role == 'admin'`) can promote/demote roles, modify another member's timestamps/status, add guest members, or close/reopen a trip. A user joining via an invitation code MUST create their member record with `role == 'member'` and `id == request.auth.uid`.
4. **Invitation Integrity:** `/invitations/{inviteCode}` permits `get` (to resolve a specific code) but strictly forbids `list` (preventing enumeration). Only a Trip Admin can create/deactivate an invitation for their trip.
5. **Terminal State Locking:** When a trip's `status == 'closed'`, non-admin members cannot create, update, or delete stops, routeLegs, or expenses.
6. **Temporal & Schema Integrity:** All `create` writes enforce `createdAt == request.time` and `updatedAt == request.time`, exact `keys().hasAll(...)` + `keys().hasOnly(...)`, positive integer `amountMinor` on expenses, and regex-checked document IDs (`isValidId`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Trip Read:** Unauthenticated `getDoc(/trips/trip1)` -> `PERMISSION_DENIED`.
2. **Cross-Trip Snooping:** Signed-in user `uid_b` (not a member of `trip1`) reads `/trips/trip1/expenses/exp1` -> `PERMISSION_DENIED`.
3. **Invitation Enumeration:** Signed-in user `uid_b` queries `getDocs(/invitations)` (`list`) -> `PERMISSION_DENIED`.
4. **Self-Promotion on Join:** User `uid_b` joins via valid invite code but sets `role: 'admin'` in `/trips/trip1/members/uid_b` -> `PERMISSION_DENIED`.
5. **Post-Join Privilege Escalation:** Existing member `uid_b` updates `/trips/trip1/members/uid_b` setting `role: 'admin'` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection:** Member creates an expense with an extra undocumented field `isVerified: true` -> `PERMISSION_DENIED`.
7. **PII Scrape:** Signed-in user `uid_b` reads `/users/uid_a` (containing `email`) -> `PERMISSION_DENIED`.
8. **ID Poisoning:** User attempts to create `/trips/invalid$id!with*badchars` -> `PERMISSION_DENIED`.
9. **Spoofed Author / CreatedBy:** Member `uid_b` creates an expense with `createdBy: 'uid_a'` -> `PERMISSION_DENIED`.
10. **Fake Server Timestamp:** User creates a stop with a backdated client `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Write to Closed Trip:** Non-admin member creates a stop or expense on a trip where `status == 'closed'` -> `PERMISSION_DENIED`.
12. **Negative / Non-Integer Expense Amount:** Member submits `amountMinor: -500` or `amountMinor: 12.5` -> `PERMISSION_DENIED`.

import { describe, expect, it } from 'vitest';
import {
  calculateEqualSplitMinor,
  computeMemberBalances,
  computeTripAnalytics,
  formatMinorUnits,
  getEligibleMembers,
  isMemberEligibleForExpense,
  simplifyDebts,
  toMinorUnits,
  validateExactSplitMinor,
} from '../money';
import {
  insertStopAt,
  reconcileRouteLegs,
  removeStopById,
  reorderStopsList,
} from '../route';
import { createRajasthanDemoBundle } from '../../data/rajasthanDemo';
import { Expense, RouteLeg, Stop, TripMember } from '../../types/tripsplit';

const makeMember = (
  id: string,
  name: string,
  joinedAt: string,
  leftAt = ''
): TripMember => ({
  id,
  tripId: 'trip_1',
  uid: `uid_${id}`,
  displayName: name,
  avatarColor: '#0F172A',
  role: 'member',
  status: leftAt ? 'left' : 'active',
  joinedAt,
  leftAt,
  inviteCode: 'CODE123',
});

describe('Roamio Financial & Eligibility Engine (Section 5 & Section 9)', () => {
  it('1. Person joins mid-trip: not charged for earlier expenses by default', () => {
    const aman = makeMember('aman', 'Aman', '2026-12-01T08:00:00');
    const neha = makeMember('neha', 'Neha', '2026-12-04T09:00:00');

    expect(isMemberEligibleForExpense(neha, '2026-12-02T20:00:00')).toBe(false);
    expect(isMemberEligibleForExpense(neha, '2026-12-04T09:00:00')).toBe(true);
    expect(isMemberEligibleForExpense(neha, '2026-12-04T11:30:00')).toBe(true);

    const eligibleDay2 = getEligibleMembers([aman, neha], '2026-12-02T20:00:00');
    expect(eligibleDay2.map((m) => m.id)).toEqual(['aman']);
  });

  it('2. Person leaves early: not charged for expenses after their exit', () => {
    const aman = makeMember('aman', 'Aman', '2026-12-01T08:00:00');
    const kabir = makeMember('kabir', 'Kabir', '2026-12-01T08:00:00', '2026-12-03T12:00:00');

    expect(isMemberEligibleForExpense(kabir, '2026-12-03T12:00:00')).toBe(true);
    expect(isMemberEligibleForExpense(kabir, '2026-12-03T12:00:01')).toBe(false);

    const eligibleAfterExit = getEligibleMembers([aman, kabir], '2026-12-04T10:00:00');
    expect(eligibleAfterExit.map((m) => m.id)).toEqual(['aman']);
  });

  it('3. Expense split among selected participants only', () => {
    const a = makeMember('a', 'Alice', '2026-12-01T08:00:00');
    const b = makeMember('b', 'Bob', '2026-12-01T08:00:00');
    const c = makeMember('c', 'Charlie', '2026-12-01T08:00:00');

    const expense: Expense = {
      id: 'exp_1',
      tripId: 'trip_1',
      title: 'Kayak Tour',
      amountMinor: 200000,
      currency: 'INR',
      category: 'Activities',
      expenseTimestamp: '2026-12-02T10:00:00',
      payerMemberId: 'a',
      splitType: 'equal',
      participantMemberIds: ['b', 'c'],
      sharesMinor: calculateEqualSplitMinor(200000, ['b', 'c']),
      isFixedAdvance: false,
      overriddenMemberIds: [],
      notes: '',
      createdBy: 'uid_a',
      version: 1,
    };

    const balances = computeMemberBalances([a, b, c], [expense]);
    const map = Object.fromEntries(balances.map((x) => [x.memberId, x.netBalanceMinor]));
    expect(map.a).toBe(200000);
    expect(map.b).toBe(-100000);
    expect(map.c).toBe(-100000);
    expect(balances.reduce((s, x) => s + x.netBalanceMinor, 0)).toBe(0);
  });

  it('4. Same person pays and is part of the split: own share not owed to self', () => {
    const a = makeMember('a', 'Alice', '2026-12-01T08:00:00');
    const b = makeMember('b', 'Bob', '2026-12-01T08:00:00');

    const expense: Expense = {
      id: 'exp_self',
      tripId: 'trip_1',
      title: 'Lunch',
      amountMinor: 100000, // ₹1,000
      currency: 'INR',
      category: 'Food',
      expenseTimestamp: '2026-12-02T13:00:00',
      payerMemberId: 'a',
      splitType: 'equal',
      participantMemberIds: ['a', 'b'],
      sharesMinor: calculateEqualSplitMinor(100000, ['a', 'b']),
      isFixedAdvance: false,
      overriddenMemberIds: [],
      notes: '',
      createdBy: 'uid_a',
      version: 1,
    };

    const balances = computeMemberBalances([a, b], [expense]);
    const alice = balances.find((x) => x.memberId === 'a')!;
    const bob = balances.find((x) => x.memberId === 'b')!;

    expect(alice.paidMinor).toBe(100000);
    expect(alice.consumedMinor).toBe(50000);
    expect(alice.netBalanceMinor).toBe(50000); // Only owed ₹500 by Bob, not ₹1,000
    expect(bob.netBalanceMinor).toBe(-50000);

    const plan = simplifyDebts(balances);
    expect(plan.transfers).toHaveLength(1);
    expect(plan.transfers[0]).toMatchObject({
      fromMemberId: 'b',
      toMemberId: 'a',
      amountMinor: 50000,
    });
  });

  it('5. Uneven amounts divide with exact rounding in integer minor units', () => {
    const shares = calculateEqualSplitMinor(100, ['u3', 'u1', 'u2']);
    expect(shares).toEqual({ u1: 34, u2: 33, u3: 33 });
    expect(Object.values(shares).reduce((a, b) => a + b, 0)).toBe(100);

    const largeShares = calculateEqualSplitMinor(10000001, ['m1', 'm2', 'm3']);
    expect(Object.values(largeShares).reduce((a, b) => a + b, 0)).toBe(10000001);
  });

  it('6. Circular debts (A -> B -> C -> A) are simplified completely', () => {
    const a = makeMember('a', 'Alice', '2026-12-01T08:00:00');
    const b = makeMember('b', 'Bob', '2026-12-01T08:00:00');
    const c = makeMember('c', 'Charlie', '2026-12-01T08:00:00');

    // A pays 100 for B (A owes B? No: B pays 100 for A => A owes B 100; C pays 100 for B => B owes C 100; A pays 100 for C => C owes A 100)
    const expenses: Expense[] = [
      {
        id: 'e1',
        tripId: 'trip_1',
        title: 'B pays for A',
        amountMinor: 10000,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T10:00:00',
        payerMemberId: 'b',
        splitType: 'equal',
        participantMemberIds: ['a'],
        sharesMinor: { a: 10000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_b',
        version: 1,
      },
      {
        id: 'e2',
        tripId: 'trip_1',
        title: 'C pays for B',
        amountMinor: 10000,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T11:00:00',
        payerMemberId: 'c',
        splitType: 'equal',
        participantMemberIds: ['b'],
        sharesMinor: { b: 10000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_c',
        version: 1,
      },
      {
        id: 'e3',
        tripId: 'trip_1',
        title: 'A pays for C',
        amountMinor: 10000,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T12:00:00',
        payerMemberId: 'a',
        splitType: 'equal',
        participantMemberIds: ['c'],
        sharesMinor: { c: 10000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_a',
        version: 1,
      },
    ];

    const balances = computeMemberBalances([a, b, c], expenses);
    expect(balances.every((x) => x.netBalanceMinor === 0)).toBe(true);

    const plan = simplifyDebts(balances);
    expect(plan.transfers).toHaveLength(0);
    expect(plan.isGuaranteedOptimal).toBe(true);
  });

  it('7. Subset-optimal settlement eliminates redundant transactions', () => {
    // Net balances: m1:+500, m2:+500, m3:-500, m4:-500 => exact opposite pairs -> 2 transfers (not 3)
    const members = ['m1', 'm2', 'm3', 'm4'].map((id) =>
      makeMember(id, id.toUpperCase(), '2026-12-01T08:00:00')
    );
    const plan = simplifyDebts([
      { ...members[0], memberId: 'm1', paidMinor: 500, consumedMinor: 0, netBalanceMinor: 500 },
      { ...members[1], memberId: 'm2', paidMinor: 500, consumedMinor: 0, netBalanceMinor: 500 },
      { ...members[2], memberId: 'm3', paidMinor: 0, consumedMinor: 500, netBalanceMinor: -500 },
      { ...members[3], memberId: 'm4', paidMinor: 0, consumedMinor: 500, netBalanceMinor: -500 },
    ]);
    expect(plan.transfers).toHaveLength(2);
    expect(plan.isGuaranteedOptimal).toBe(true);
  });

  it('8. Large group (>12) uses greedy fallback transparently without claiming optimality', () => {
    const members = Array.from({ length: 14 }, (_, i) =>
      makeMember(`m${i}`, `M${i}`, '2026-12-01T08:00:00')
    );
    // Construct 14 non-zero balances with no exact opposite pairs
    const nets = [100, 101, 102, 103, 104, 105, 106, -50, -51, -52, -53, -54, -55, -406];
    const balances = members.map((m, idx) => ({
      memberId: m.id,
      displayName: m.displayName,
      avatarColor: m.avatarColor,
      role: m.role,
      status: m.status,
      paidMinor: nets[idx] > 0 ? nets[idx] : 0,
      consumedMinor: nets[idx] < 0 ? -nets[idx] : 0,
      netBalanceMinor: nets[idx],
    }));
    const plan = simplifyDebts(balances);
    expect(plan.algorithm).toBe('greedy-large-group');
    expect(plan.isGuaranteedOptimal).toBe(false);
    // Verify balances zero out after applying transfers
    const finalNet = new Map(balances.map((b) => [b.memberId, b.netBalanceMinor]));
    for (const t of plan.transfers) {
      finalNet.set(t.fromMemberId, (finalNet.get(t.fromMemberId) ?? 0) + t.amountMinor);
      finalNet.set(t.toMemberId, (finalNet.get(t.toMemberId) ?? 0) - t.amountMinor);
    }
    expect(Array.from(finalNet.values()).every((v) => v === 0)).toBe(true);
  });

  it('9. Exact split validation, zero/negative amounts, one-person expense, and large values', () => {
    expect(() => calculateEqualSplitMinor(0, ['a'])).toThrow();
    expect(() => calculateEqualSplitMinor(-500, ['a'])).toThrow();

    const onePerson = calculateEqualSplitMinor(499, ['a']);
    expect(onePerson).toEqual({ a: 499 });

    const invalidExact = validateExactSplitMinor(1000, { a: 400, b: 500 });
    expect(invalidExact.valid).toBe(false);
    expect(invalidExact.differenceMinor).toBe(100);

    const validExact = validateExactSplitMinor(1000, { a: 400, b: 600 });
    expect(validExact.valid).toBe(true);

    expect(toMinorUnits('9000.50', 'INR')).toBe(900050);
    expect(toMinorUnits('1500', 'JPY')).toBe(1500);
    expect(formatMinorUnits(900000, 'INR', { compactDecimalsIfWhole: true })).toBe('₹9,000');
  });

  it('10. Rajasthan Trip Demo verification (late-joiner Neha + Day 3 Ajmer)', () => {
    const demo = createRajasthanDemoBundle();
    const analytics = computeTripAnalytics(demo.members, demo.expenses);

    expect(analytics.totalSpendMinor).toBe(1260000); // ₹12,600
    const byId = Object.fromEntries(
      analytics.memberComparison.map((m) => [m.memberId, m])
    );

    expect(byId.member_aman.paidMinor).toBe(900000);
    expect(byId.member_aman.consumedMinor).toBe(410000);
    expect(byId.member_aman.netBalanceMinor).toBe(490000);

    expect(byId.member_riya.paidMinor).toBe(240000);
    expect(byId.member_riya.consumedMinor).toBe(410000);
    expect(byId.member_riya.netBalanceMinor).toBe(-170000);

    expect(byId.member_karan.paidMinor).toBe(120000);
    expect(byId.member_karan.consumedMinor).toBe(410000);
    expect(byId.member_karan.netBalanceMinor).toBe(-290000);

    // Neha joined Day 4 => NOT charged for Day 1 hotel or Day 2 dinner
    expect(byId.member_neha.paidMinor).toBe(0);
    expect(byId.member_neha.consumedMinor).toBe(30000); // ₹300 scooter only
    expect(byId.member_neha.netBalanceMinor).toBe(-30000);

    expect(analytics.settlementPlan.transfers).toHaveLength(3);
    expect(analytics.settlementPlan.transfers.every((t) => t.toMemberId === 'member_aman')).toBe(true);
  });

  it('11. Empty trip handles zero expenses gracefully', () => {
    const aman = makeMember('aman', 'Aman', '2026-12-01T08:00:00');
    const analytics = computeTripAnalytics([aman], []);
    expect(analytics.totalSpendMinor).toBe(0);
    expect(analytics.settlementPlan.transfers).toEqual([]);
    expect(analytics.dayTrend).toEqual([]);
  });

  it('12. Historical expenses remain unchanged when late joiner enters or member leaves', () => {
    const aman = makeMember('aman', 'Aman', '2026-12-01T08:00:00');
    const riya = makeMember('riya', 'Riya', '2026-12-01T08:00:00');
    const day1Hotel: Expense = {
      id: 'exp_h',
      tripId: 'trip_1',
      title: 'Hotel',
      amountMinor: 600000,
      currency: 'INR',
      category: 'Stay',
      expenseTimestamp: '2026-12-01T14:00:00',
      payerMemberId: 'aman',
      splitType: 'equal',
      participantMemberIds: ['aman', 'riya'],
      sharesMinor: calculateEqualSplitMinor(600000, ['aman', 'riya']),
      isFixedAdvance: true,
      overriddenMemberIds: [],
      notes: '',
      createdBy: 'uid_aman',
      version: 1,
    };

    const beforeLateJoiner = computeTripAnalytics([aman, riya], [day1Hotel]);
    const neha = makeMember('neha', 'Neha', '2026-12-04T10:00:00');
    const afterLateJoiner = computeTripAnalytics([aman, riya, neha], [day1Hotel]);

    expect(afterLateJoiner.memberComparison.find((m) => m.memberId === 'neha')?.consumedMinor).toBe(0);
    expect(afterLateJoiner.memberComparison.find((m) => m.memberId === 'riya')?.netBalanceMinor).toBe(
      beforeLateJoiner.memberComparison.find((m) => m.memberId === 'riya')?.netBalanceMinor
    );
    expect(toMinorUnits('12,600.50', 'INR')).toBe(1260050);

    const totalPaid = afterLateJoiner.memberComparison.reduce((s, m) => s + m.paidMinor, 0);
    const totalConsumed = afterLateJoiner.memberComparison.reduce((s, m) => s + m.consumedMinor, 0);
    expect(totalPaid).toBe(afterLateJoiner.totalSpendMinor);
    expect(totalConsumed).toBe(afterLateJoiner.totalSpendMinor);
  });
});

describe('Roamio Route Planner Engine (Section 4.3 & Section 9)', () => {
  const baseStops: Stop[] = [
    {
      id: 'delhi',
      tripId: 't1',
      name: 'Delhi',
      order: 0,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 0,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    },
    {
      id: 'jaipur',
      tripId: 't1',
      name: 'Jaipur',
      order: 1,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 0,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    },
    {
      id: 'pushkar',
      tripId: 't1',
      name: 'Pushkar',
      order: 2,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 0,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    },
    {
      id: 'udaipur',
      tripId: 't1',
      name: 'Udaipur',
      order: 3,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 0,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    },
  ];

  const baseLegs: RouteLeg[] = [
    {
      id: 'l1',
      tripId: 't1',
      fromStopId: 'delhi',
      toStopId: 'jaipur',
      travelMode: 'train',
      estimatedMinutes: 270,
      notes: '',
      version: 1,
    },
    {
      id: 'l2',
      tripId: 't1',
      fromStopId: 'jaipur',
      toStopId: 'pushkar',
      travelMode: 'car',
      estimatedMinutes: 150,
      notes: '',
      version: 1,
    },
    {
      id: 'l3',
      tripId: 't1',
      fromStopId: 'pushkar',
      toStopId: 'udaipur',
      travelMode: 'bus',
      estimatedMinutes: 360,
      notes: '',
      version: 1,
    },
  ];

  it('8. New stop inserted between existing stops preserves valid legs and cleans broken leg', () => {
    const ajmer: Stop = {
      id: 'ajmer',
      tripId: 't1',
      name: 'Ajmer',
      order: 2,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 120,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    };

    const updatedStops = insertStopAt(baseStops, 2, ajmer);
    expect(updatedStops.map((s) => s.id)).toEqual([
      'delhi',
      'jaipur',
      'ajmer',
      'pushkar',
      'udaipur',
    ]);

    const reconciled = reconcileRouteLegs('t1', updatedStops, baseLegs, 'car');
    // Delhi->Jaipur (train) and Pushkar->Udaipur (bus) MUST be preserved!
    expect(reconciled.legsToKeep.map((l) => l.id)).toEqual(['l1', 'l3']);
    // Old Jaipur->Pushkar (l2) MUST be marked for deletion!
    expect(reconciled.legIdsToDelete).toEqual(['l2']);
    // Two new legs created: Jaipur->Ajmer and Ajmer->Pushkar
    expect(reconciled.legsToCreate.map((l) => `${l.fromStopId}->${l.toStopId}`)).toEqual([
      'jaipur->ajmer',
      'ajmer->pushkar',
    ]);
  });

  it('Reordering and deleting stops updates order and legs deterministically', () => {
    const reordered = reorderStopsList(baseStops, 1, 2); // Delhi -> Pushkar -> Jaipur -> Udaipur
    expect(reordered.map((s) => s.id)).toEqual(['delhi', 'pushkar', 'jaipur', 'udaipur']);

    const afterDelete = removeStopById(baseStops, 'jaipur');
    expect(afterDelete.map((s) => s.id)).toEqual(['delhi', 'pushkar', 'udaipur']);
    const reconciled = reconcileRouteLegs('t1', afterDelete, baseLegs, 'car');
    expect(reconciled.legsToKeep.map((l) => l.id)).toEqual(['l3']);
    expect(reconciled.legIdsToDelete).toEqual(['l1', 'l2']);
  });

  it('Handles 0-stop, 1-stop, reversed pairs, index clamping, and out-of-bounds reorder safely', () => {
    const emptyRec = reconcileRouteLegs('t1', [], baseLegs, 'car');
    expect(emptyRec.orderedLegs).toEqual([]);
    expect(emptyRec.legIdsToDelete).toEqual(['l1', 'l2', 'l3']);

    const oneStopRec = reconcileRouteLegs('t1', [baseStops[0]], baseLegs, 'car');
    expect(oneStopRec.orderedLegs).toEqual([]);
    expect(oneStopRec.legIdsToDelete).toEqual(['l1', 'l2', 'l3']);

    // Reversing A->B to B->A must never reuse the forward A->B leg metadata
    const reversed = [baseStops[1], baseStops[0]]; // Jaipur -> Delhi
    const reversedRec = reconcileRouteLegs('t1', reversed, baseLegs, 'train');
    expect(reversedRec.legsToKeep).toEqual([]);
    expect(reversedRec.legIdsToDelete).toEqual(['l1', 'l2', 'l3']);
    expect(reversedRec.legsToCreate).toHaveLength(1);
    expect(reversedRec.legsToCreate[0]).toMatchObject({
      fromStopId: 'jaipur',
      toStopId: 'delhi',
      travelMode: 'train',
    });

    const newStop: Stop = {
      id: 'agra',
      tripId: 't1',
      name: 'Agra',
      order: 99,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 60,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    };
    const clampedStart = insertStopAt(baseStops, -5, newStop);
    expect(clampedStart[0].id).toBe('agra');
    expect(clampedStart.map((s) => s.order)).toEqual([0, 1, 2, 3, 4]);

    const clampedEnd = insertStopAt(baseStops, 999, newStop);
    expect(clampedEnd[clampedEnd.length - 1].id).toBe('agra');

    const unchanged = reorderStopsList(baseStops, -1, 2);
    expect(unchanged.map((s) => s.id)).toEqual(['delhi', 'jaipur', 'pushkar', 'udaipur']);

    const nonExistentRemove = removeStopById(baseStops, 'missing_stop');
    expect(nonExistentRemove.map((s) => s.id)).toEqual(['delhi', 'jaipur', 'pushkar', 'udaipur']);
  });
});

describe('Roamio Financial Edge-Case Hardening', () => {
  it('Handles floating-point tricky inputs, JPY 0-decimals, negative strings, and rejects invalid formats', () => {
    expect(toMinorUnits(19.99, 'USD')).toBe(1999);
    expect(toMinorUnits(0.1 + 0.2, 'USD')).toBe(30);
    expect(toMinorUnits('0', 'INR')).toBe(0);
    expect(toMinorUnits('-125.50', 'EUR')).toBe(-12550);
    expect(toMinorUnits('2500', 'JPY')).toBe(2500);
    expect(formatMinorUnits(2500, 'JPY')).toBe('¥2,500');
    expect(formatMinorUnits(-5050, 'USD')).toBe('-$50.50');
    expect(formatMinorUnits(5050, 'USD', { showPlus: true })).toBe('+$50.50');

    expect(() => toMinorUnits('10.123', 'USD')).toThrow();
    expect(() => toMinorUnits('10.5', 'JPY')).toThrow();
    expect(() => toMinorUnits('abc', 'INR')).toThrow();
    expect(() => toMinorUnits('', 'INR')).toThrow();
    expect(() => toMinorUnits('.50', 'INR')).toThrow();
    expect(() => toMinorUnits('999999999999999999', 'INR')).toThrow();
  });

  it('Enforces timezone-normalized eligibility and rejects malformed timestamps', () => {
    // 2026-12-01T08:00:00+05:30 === 2026-12-01T02:30:00Z
    const neha = makeMember('neha', 'Neha', '2026-12-01T08:00:00+05:30');
    expect(isMemberEligibleForExpense(neha, '2026-12-01T02:30:00Z')).toBe(true);
    expect(isMemberEligibleForExpense(neha, '2026-12-01T02:29:59Z')).toBe(false);
    expect(isMemberEligibleForExpense(neha, 'not-a-timestamp')).toBe(false);
  });

  it('Throws if ledger or exact-split invariants are violated and validates zero/negative shares', () => {
    expect(validateExactSplitMinor(0, { a: 0 }).valid).toBe(false);
    expect(validateExactSplitMinor(100, {}).valid).toBe(false);
    expect(validateExactSplitMinor(100, { a: -10, b: 110 }).valid).toBe(false);
    expect(validateExactSplitMinor(100, { a: 33.3, b: 66.7 }).valid).toBe(false);

    const a = makeMember('a', 'Alice', '2026-12-01T08:00:00');
    const b = makeMember('b', 'Bob', '2026-12-01T08:00:00');
    const brokenExpense: Expense = {
      id: 'exp_broken',
      tripId: 'trip_1',
      title: 'Corrupted',
      amountMinor: 1000,
      currency: 'INR',
      category: 'Other',
      expenseTimestamp: '2026-12-01T10:00:00',
      payerMemberId: 'a',
      splitType: 'exact',
      participantMemberIds: ['a', 'b'],
      sharesMinor: { a: 400, b: 400 }, // 800 != 1000
      isFixedAdvance: false,
      overriddenMemberIds: [],
      notes: '',
      createdBy: 'uid_a',
      version: 1,
    };

    expect(() => computeMemberBalances([a, b], [brokenExpense])).toThrow(
      /Financial invariant violated/
    );
    expect(() =>
      simplifyDebts([
        {
          memberId: 'a',
          displayName: 'Alice',
          avatarColor: '#000',
          role: 'admin',
          status: 'active',
          paidMinor: 100,
          consumedMinor: 0,
          netBalanceMinor: 100,
        },
      ])
    ).toThrow(/Cannot settle unbalanced ledger/);
  });

  it('Exact backtracking solver beats greedy (4 vs 5 transfers) when no opposite pairs exist', () => {
    // 15 = 9 + 6, 13 = 10 + 3 -> 4 transfers optimal (greedy matching max creditor 15 to max debtor -10 takes 5 transfers)
    const specs: Array<[string, number]> = [
      ['m1', 1500],
      ['m2', 1300],
      ['m3', -1000],
      ['m4', -900],
      ['m5', -600],
      ['m6', -300],
    ];
    const balances = specs.map(([id, net]) => ({
      memberId: id,
      displayName: id.toUpperCase(),
      avatarColor: '#0F172A',
      role: 'member' as const,
      status: 'active' as const,
      paidMinor: net > 0 ? net : 0,
      consumedMinor: net < 0 ? -net : 0,
      netBalanceMinor: net,
    }));

    const plan = simplifyDebts(balances);
    expect(plan.algorithm).toBe('exact-backtracking');
    expect(plan.isGuaranteedOptimal).toBe(true);
    expect(plan.transfers).toHaveLength(4);

    // Verify all balances settle to 0
    const residual = new Map(balances.map((b) => [b.memberId, b.netBalanceMinor]));
    for (const t of plan.transfers) {
      residual.set(t.fromMemberId, (residual.get(t.fromMemberId) ?? 0) + t.amountMinor);
      residual.set(t.toMemberId, (residual.get(t.toMemberId) ?? 0) - t.amountMinor);
    }
    expect(Array.from(residual.values()).every((v) => v === 0)).toBe(true);
  });

  it('Fails closed when member.leftAt is non-empty and malformed', () => {
    const malformedLeft = makeMember('m_bad', 'BadLeave', '2026-12-01T08:00:00Z', 'not-a-date');
    expect(isMemberEligibleForExpense(malformedLeft, '2026-12-02T10:00:00Z')).toBe(false);
  });

  it('Deduplicates duplicate participant IDs and handles large safe integers and multi-currency formatting', () => {
    const deduped = calculateEqualSplitMinor(100, ['a', 'a', 'b', '']);
    expect(deduped).toEqual({ a: 50, b: 50 });

    const largeTotal = 10_000_000_000;
    const largeShares = calculateEqualSplitMinor(largeTotal, ['m1', 'm2', 'm3']);
    expect(Object.values(largeShares).reduce((acc, v) => acc + v, 0)).toBe(largeTotal);

    expect(formatMinorUnits(123456, 'USD')).toBe('$1,234.56');
    expect(formatMinorUnits(123456, 'EUR')).toBe('€1,234.56');
    expect(formatMinorUnits(123456, 'GBP')).toBe('£1,234.56');
    expect(formatMinorUnits(123456, 'JPY')).toBe('¥123,456');
    expect(formatMinorUnits(123456, 'INR')).toBe('₹1,234.56');
  });

  it('Preserves zero-sum conservation of money across 50 seeded random multi-payer trips', () => {
    let seed = 42197;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let trial = 0; trial < 50; trial++) {
      const memberCount = 2 + Math.floor(nextRand() * 9); // 2..10 members
      const members = Array.from({ length: memberCount }, (_, idx) =>
        makeMember(`m${idx}`, `Traveler ${idx}`, '2026-12-01T00:00:00Z')
      );
      const expenseCount = 1 + Math.floor(nextRand() * 15);
      const expenses: Expense[] = [];

      for (let e = 0; e < expenseCount; e++) {
        const payer = members[Math.floor(nextRand() * memberCount)];
        const participantCount = 1 + Math.floor(nextRand() * memberCount);
        const participants = members
          .slice()
          .sort(() => nextRand() - 0.5)
          .slice(0, participantCount)
          .map((m) => m.id);
        const amountMinor = 1 + Math.floor(nextRand() * 500_000);
        const sharesMinor = calculateEqualSplitMinor(amountMinor, participants);
        expect(validateExactSplitMinor(amountMinor, sharesMinor).valid).toBe(true);

        expenses.push({
          id: `exp_${trial}_${e}`,
          tripId: `trip_${trial}`,
          title: `Expense ${e}`,
          amountMinor,
          currency: 'INR',
          category: 'Food',
          expenseTimestamp: '2026-12-02T12:00:00Z',
          payerMemberId: payer.id,
          splitType: 'equal',
          participantMemberIds: participants,
          sharesMinor,
          isFixedAdvance: false,
          overriddenMemberIds: [],
          notes: '',
          createdBy: payer.uid,
          version: 1,
        });
      }

      const analytics = computeTripAnalytics(members, expenses);
      const totalPaid = analytics.memberComparison.reduce((s, m) => s + m.paidMinor, 0);
      const totalConsumed = analytics.memberComparison.reduce((s, m) => s + m.consumedMinor, 0);
      const totalNet = analytics.memberComparison.reduce((s, m) => s + m.netBalanceMinor, 0);

      expect(totalPaid).toBe(analytics.totalSpendMinor);
      expect(totalConsumed).toBe(analytics.totalSpendMinor);
      expect(totalNet).toBe(0);

      const residual = new Map(
        analytics.memberComparison.map((b) => [b.memberId, b.netBalanceMinor])
      );
      for (const t of analytics.settlementPlan.transfers) {
        expect(t.amountMinor).toBeGreaterThan(0);
        expect(t.fromMemberId).not.toBe(t.toMemberId);
        residual.set(t.fromMemberId, (residual.get(t.fromMemberId) ?? 0) + t.amountMinor);
        residual.set(t.toMemberId, (residual.get(t.toMemberId) ?? 0) - t.amountMinor);
      }
      expect(Array.from(residual.values()).every((v) => v === 0)).toBe(true);
    }
  });

  it('Reconciles 50-stop routes and duplicate stop names with distinct IDs cleanly', () => {
    const stops50: Stop[] = Array.from({ length: 50 }, (_, idx) => ({
      id: `stop_${idx}`,
      tripId: 't_50',
      name: idx % 5 === 0 ? 'Shared Waypoint' : `City ${idx}`,
      order: idx,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 60,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    }));

    const initialRec = reconcileRouteLegs('t_50', stops50, [], 'train', (() => {
      let c = 0;
      return () => `leg_init_${++c}`;
    })());
    expect(initialRec.orderedLegs).toHaveLength(49);

    const inserted = insertStopAt(stops50, 25, {
      id: 'stop_mid',
      tripId: 't_50',
      name: 'Shared Waypoint',
      order: 25,
      arrivalTime: '',
      departureTime: '',
      stayDurationMinutes: 30,
      notes: '',
      updatedBy: 'u1',
      version: 1,
    });
    const afterInsert = reconcileRouteLegs('t_50', inserted, initialRec.orderedLegs, 'car', (() => {
      let c = 0;
      return () => `leg_ins_${++c}`;
    })());
    expect(afterInsert.orderedLegs).toHaveLength(50);
    expect(afterInsert.legsToKeep).toHaveLength(48);
    expect(afterInsert.legsToCreate).toHaveLength(2);
    expect(afterInsert.legIdsToDelete).toHaveLength(1);
  });
});



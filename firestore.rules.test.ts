/**
 * Runtime Firestore Security Rules Test Suite (@firebase/rules-unit-testing).
 *
 * Executes against the Firestore Emulator when FIRESTORE_EMULATOR_HOST is set
 * (for example via `firebase emulators:exec --only firestore "npm run test:rules"`).
 * When FIRESTORE_EMULATOR_HOST is absent (e.g., containers without Java), the
 * emulator-dependent suite skips transparently while `firestoreRulesStatic.test.ts`
 * verifies structural rules and blueprint synchronicity.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'driven-overview-bc43l';
const HAS_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

function parseEmulatorHost(): { host?: string; port?: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST;
  if (!raw) return {};
  const [host, portStr] = raw.split(':');
  const port = Number(portStr);
  return {
    host: host || '127.0.0.1',
    port: Number.isFinite(port) && port > 0 ? port : 8080,
  };
}

describe.skipIf(!HAS_EMULATOR)('Firestore Security Rules (Emulator Suite)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const { host, port } = parseEmulatorHost();
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host,
        port,
      },
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  async function seedActiveTrip(tripId = 'trip_1', inviteCode = 'RAJ2026') {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'uid_a'), {
        uid: 'uid_a',
        displayName: 'Aman',
        email: 'aman@example.com',
        photoURL: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'trips', tripId), {
        id: tripId,
        name: 'Rajasthan Road Trip',
        origin: 'Delhi',
        destination: 'Udaipur',
        startDate: '2026-12-01',
        endDate: '2026-12-06',
        baseCurrency: 'INR',
        status: 'active',
        joinCode: inviteCode,
        createdBy: 'uid_a',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'trips', tripId, 'members', 'uid_a'), {
        id: 'uid_a',
        tripId,
        uid: 'uid_a',
        displayName: 'Aman',
        avatarColor: '#0F172A',
        role: 'admin',
        status: 'active',
        joinedAt: '2026-12-01T08:00:00Z',
        leftAt: '',
        inviteCode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'invitations', inviteCode), {
        code: inviteCode,
        tripId,
        tripName: 'Rajasthan Road Trip',
        origin: 'Delhi',
        destination: 'Udaipur',
        baseCurrency: 'INR',
        createdBy: 'uid_a',
        isActive: true,
        expiresAt: '',
        maxUses: 10,
        useCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'trips', tripId, 'expenses', 'exp1'), {
        id: 'exp1',
        tripId,
        title: 'Hotel Deposit',
        amountMinor: 500000,
        currency: 'INR',
        category: 'Stay',
        expenseTimestamp: '2026-12-01T10:00:00Z',
        payerMemberId: 'uid_a',
        splitType: 'equal',
        participantMemberIds: ['uid_a'],
        sharesMinor: { uid_a: 500000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_a',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  it('1. Denies unauthenticated trip read', async () => {
    await seedActiveTrip();
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'trips', 'trip_1')));
  });

  it('2. Denies cross-trip snooping by non-member', async () => {
    await seedActiveTrip();
    const outsiderDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(outsiderDb, 'trips', 'trip_1', 'expenses', 'exp1')));
  });

  it('3. Denies listing /invitations to prevent enumeration while permitting direct get', async () => {
    await seedActiveTrip();
    const userDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();
    await assertFails(getDocs(collection(userDb, 'invitations')));
    await assertSucceeds(getDoc(doc(userDb, 'invitations', 'RAJ2026')));
  });

  it('4. Denies self-promotion to admin when joining via invitation', async () => {
    await seedActiveTrip();
    const userDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();
    const batch = writeBatch(userDb);
    batch.update(doc(userDb, 'invitations', 'RAJ2026'), {
      useCount: 1,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(userDb, 'trips', 'trip_1', 'members', 'uid_b'), {
      id: 'uid_b',
      tripId: 'trip_1',
      uid: 'uid_b',
      displayName: 'Bob',
      avatarColor: '#2563EB',
      role: 'admin', // Escalation attempt
      status: 'active',
      joinedAt: '2026-12-02T09:00:00Z',
      leftAt: '',
      inviteCode: 'RAJ2026',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('5. Permits valid atomic invite join as member and prevents invite exhaustion without joining', async () => {
    await seedActiveTrip();
    const userDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();

    // Standalone invite useCount increment without creating member doc must fail
    await assertFails(
      updateDoc(doc(userDb, 'invitations', 'RAJ2026'), {
        useCount: 1,
        updatedAt: serverTimestamp(),
      })
    );

    // Atomic join batch succeeds when role === 'member' and useCount increments by 1
    const batch = writeBatch(userDb);
    batch.update(doc(userDb, 'invitations', 'RAJ2026'), {
      useCount: 1,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(userDb, 'trips', 'trip_1', 'members', 'uid_b'), {
      id: 'uid_b',
      tripId: 'trip_1',
      uid: 'uid_b',
      displayName: 'Bob',
      avatarColor: '#2563EB',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-02T09:00:00Z',
      leftAt: '',
      inviteCode: 'RAJ2026',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(userDb, 'users', 'uid_b', 'tripRefs', 'trip_1'), {
      tripId: 'trip_1',
      uid: 'uid_b',
      role: 'member',
      membershipStatus: 'active',
      tripName: 'Rajasthan Road Trip',
      origin: 'Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      baseCurrency: 'INR',
      tripStatus: 'active',
      joinedAt: '2026-12-02T09:00:00Z',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());

    // Post-join privilege escalation attempt fails
    await assertFails(
      updateDoc(doc(userDb, 'trips', 'trip_1', 'members', 'uid_b'), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('6. Denies shadow/ghost field injection and unverified emails', async () => {
    await seedActiveTrip();
    const adminDb = testEnv
      .authenticatedContext('uid_a', { email: 'a@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(adminDb, 'trips', 'trip_1', 'expenses', 'exp_ghost'), {
        id: 'exp_ghost',
        tripId: 'trip_1',
        title: 'Snack',
        amountMinor: 1000,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T12:00:00Z',
        payerMemberId: 'uid_a',
        splitType: 'equal',
        participantMemberIds: ['uid_a'],
        sharesMinor: { uid_a: 1000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_a',
        version: 1,
        isVerified: true, // Ghost field
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const unverifiedDb = testEnv
      .authenticatedContext('uid_unverified', { email: 'u@example.com', email_verified: false })
      .firestore();
    await assertFails(
      setDoc(doc(unverifiedDb, 'users', 'uid_unverified'), {
        uid: 'uid_unverified',
        displayName: 'Unverified',
        email: 'u@example.com',
        photoURL: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('7. Isolates /users/{userId} PII strictly to owner', async () => {
    await seedActiveTrip();
    const otherDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(otherDb, 'users', 'uid_a')));
    const ownerDb = testEnv
      .authenticatedContext('uid_a', { email: 'aman@example.com', email_verified: true })
      .firestore();
    await assertSucceeds(getDoc(doc(ownerDb, 'users', 'uid_a')));
  });

  it('8. Denies ID poisoning, spoofed createdBy, backdated createdAt, and negative amountMinor', async () => {
    await seedActiveTrip();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'trips', 'trip_1', 'members', 'uid_b'), {
        id: 'uid_b',
        tripId: 'trip_1',
        uid: 'uid_b',
        displayName: 'Bob',
        avatarColor: '#2563EB',
        role: 'member',
        status: 'active',
        joinedAt: '2026-12-01T08:00:00Z',
        leftAt: '',
        inviteCode: 'RAJ2026',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const memberDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();

    await assertFails(
      setDoc(doc(memberDb, 'trips', 'invalid$id!with*badchars'), {
        id: 'invalid$id!with*badchars',
      })
    );

    await assertFails(
      setDoc(doc(memberDb, 'trips', 'trip_1', 'expenses', 'exp_spoof'), {
        id: 'exp_spoof',
        tripId: 'trip_1',
        title: 'Spoof',
        amountMinor: 1000,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T12:00:00Z',
        payerMemberId: 'uid_b',
        splitType: 'equal',
        participantMemberIds: ['uid_b'],
        sharesMinor: { uid_b: 1000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_a', // Spoofed author
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(memberDb, 'trips', 'trip_1', 'stops', 'stop_backdated'), {
        id: 'stop_backdated',
        tripId: 'trip_1',
        name: 'Jaipur',
        order: 0,
        arrivalTime: '',
        departureTime: '',
        stayDurationMinutes: 60,
        notes: '',
        updatedBy: 'uid_b',
        version: 1,
        createdAt: new Date('2025-01-01T00:00:00Z'), // Not serverTimestamp()
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      setDoc(doc(memberDb, 'trips', 'trip_1', 'expenses', 'exp_neg'), {
        id: 'exp_neg',
        tripId: 'trip_1',
        title: 'Negative',
        amountMinor: -500,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T12:00:00Z',
        payerMemberId: 'uid_b',
        splitType: 'equal',
        participantMemberIds: ['uid_b'],
        sharesMinor: { uid_b: -500 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_b',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('9. Enforces closed-trip lock for non-admins and markedBy integrity on settlements', async () => {
    await seedActiveTrip();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'trips', 'trip_1'), { status: 'closed' });
      await setDoc(doc(db, 'trips', 'trip_1', 'members', 'uid_b'), {
        id: 'uid_b',
        tripId: 'trip_1',
        uid: 'uid_b',
        displayName: 'Bob',
        avatarColor: '#2563EB',
        role: 'member',
        status: 'active',
        joinedAt: '2026-12-01T08:00:00Z',
        leftAt: '',
        inviteCode: 'RAJ2026',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const memberDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();

    // Closed trip stops/expenses blocked for non-admin
    await assertFails(
      setDoc(doc(memberDb, 'trips', 'trip_1', 'stops', 'stop_closed'), {
        id: 'stop_closed',
        tripId: 'trip_1',
        name: 'Ajmer',
        order: 0,
        arrivalTime: '',
        departureTime: '',
        stayDurationMinutes: 60,
        notes: '',
        updatedBy: 'uid_b',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Spoofed markedBy in settlement blocked
    await assertFails(
      setDoc(doc(memberDb, 'trips', 'trip_1', 'settlements', 'set_spoof'), {
        id: 'set_spoof',
        tripId: 'trip_1',
        fromMemberId: 'uid_b',
        toMemberId: 'uid_a',
        amountMinor: 5000,
        currency: 'INR',
        status: 'settled',
        settledAt: '2026-12-06T10:00:00Z',
        markedBy: 'uid_a', // Must be request.auth.uid
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Valid settlement with markedBy == request.auth.uid succeeds
    await assertSucceeds(
      setDoc(doc(memberDb, 'trips', 'trip_1', 'settlements', 'set_valid'), {
        id: 'set_valid',
        tripId: 'trip_1',
        fromMemberId: 'uid_b',
        toMemberId: 'uid_a',
        amountMinor: 5000,
        currency: 'INR',
        status: 'settled',
        settledAt: '2026-12-06T10:00:00Z',
        markedBy: 'uid_b',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Non-admin cannot delete settlement
    await assertFails(deleteDoc(doc(memberDb, 'trips', 'trip_1', 'settlements', 'set_valid')));
  });

  it('10. Blocks former/left members from creating settlements or activity logs while preserving reads', async () => {
    await seedActiveTrip();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'trips', 'trip_1', 'members', 'uid_b'), {
        id: 'uid_b',
        tripId: 'trip_1',
        uid: 'uid_b',
        displayName: 'Bob',
        avatarColor: '#2563EB',
        role: 'member',
        status: 'left',
        joinedAt: '2026-12-01T08:00:00Z',
        leftAt: '2026-12-03T10:00:00Z',
        inviteCode: 'RAJ2026',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const leftDb = testEnv
      .authenticatedContext('uid_b', { email: 'b@example.com', email_verified: true })
      .firestore();

    // Historical read allowed
    await assertSucceeds(getDoc(doc(leftDb, 'trips', 'trip_1', 'expenses', 'exp1')));

    // Left member cannot create a settlement
    await assertFails(
      setDoc(doc(leftDb, 'trips', 'trip_1', 'settlements', 'set_left'), {
        id: 'set_left',
        tripId: 'trip_1',
        fromMemberId: 'uid_b',
        toMemberId: 'uid_a',
        amountMinor: 5000,
        currency: 'INR',
        status: 'settled',
        settledAt: '2026-12-06T10:00:00Z',
        markedBy: 'uid_b',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Left member cannot create new activity log
    await assertFails(
      setDoc(doc(leftDb, 'trips', 'trip_1', 'activityLogs', 'log_left'), {
        id: 'log_left',
        tripId: 'trip_1',
        actorUid: 'uid_b',
        actorName: 'Bob',
        action: 'Test',
        details: 'Unauthorized log',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('11. Enforces currency match, sharesMinor key parity, and distinct settlement parties', async () => {
    await seedActiveTrip();
    const adminDb = testEnv
      .authenticatedContext('uid_a', { email: 'a@example.com', email_verified: true })
      .firestore();

    // Wrong currency for INR trip
    await assertFails(
      setDoc(doc(adminDb, 'trips', 'trip_1', 'expenses', 'exp_usd'), {
        id: 'exp_usd',
        tripId: 'trip_1',
        title: 'Currency mismatch',
        amountMinor: 1000,
        currency: 'USD',
        category: 'Food',
        expenseTimestamp: '2026-12-01T12:00:00Z',
        payerMemberId: 'uid_a',
        splitType: 'equal',
        participantMemberIds: ['uid_a'],
        sharesMinor: { uid_a: 1000 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_a',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Mismatched sharesMinor keys
    await assertFails(
      setDoc(doc(adminDb, 'trips', 'trip_1', 'expenses', 'exp_key_mismatch'), {
        id: 'exp_key_mismatch',
        tripId: 'trip_1',
        title: 'Key mismatch',
        amountMinor: 1000,
        currency: 'INR',
        category: 'Food',
        expenseTimestamp: '2026-12-01T12:00:00Z',
        payerMemberId: 'uid_a',
        splitType: 'equal',
        participantMemberIds: ['uid_a'],
        sharesMinor: { uid_a: 500, uid_ghost: 500 },
        isFixedAdvance: false,
        overriddenMemberIds: [],
        notes: '',
        createdBy: 'uid_a',
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Self-settlement blocked (fromMemberId === toMemberId)
    await assertFails(
      setDoc(doc(adminDb, 'trips', 'trip_1', 'settlements', 'set_self'), {
        id: 'set_self',
        tripId: 'trip_1',
        fromMemberId: 'uid_a',
        toMemberId: 'uid_a',
        amountMinor: 500,
        currency: 'INR',
        status: 'settled',
        settledAt: '2026-12-06T10:00:00Z',
        markedBy: 'uid_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });
});

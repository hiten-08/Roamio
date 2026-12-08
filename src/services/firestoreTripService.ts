import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  ActivityLog,
  CurrencyCode,
  Expense,
  Invitation,
  MemberRole,
  MemberStatus,
  RouteLeg,
  SCHEMA_LIMITS,
  SettlementRecord,
  Stop,
  TravelMode,
  Trip,
  TripMember,
  TripStatus,
  UserTripRef,
} from '../types/tripsplit';
import { reconcileRouteLegs } from '../engine/route';
import { createRajasthanDemoBundle } from '../data/rajasthanDemo';

const AVATAR_PALETTE = [
  '#0F172A',
  '#EA580C',
  '#0284C7',
  '#0D9488',
  '#4F46E5',
  '#B45309',
  '#BE123C',
  '#047857',
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function generateSafeId(prefix: string): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (const b of bytes) {
    suffix += chars[b % chars.length];
  }
  return `${prefix}_${Date.now().toString(36)}_${suffix}`;
}

export function generateJoinCode(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = '';
  for (const b of bytes) {
    code += chars[b % chars.length];
  }
  return code;
}

export function subscribeUserTrips(
  uid: string,
  onData: (refs: UserTripRef[]) => void,
  onError?: (err: unknown) => void
) {
  const path = `users/${uid}/tripRefs`;
  const q = query(
    collection(db, 'users', uid, 'tripRefs'),
    where('uid', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserTripRef);
      list.sort((a, b) => b.startDate.localeCompare(a.startDate));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export interface LiveTripCallbacks {
  onTrip: (trip: Trip | null) => void;
  onMembers: (members: TripMember[]) => void;
  onStops: (stops: Stop[]) => void;
  onRouteLegs: (legs: RouteLeg[]) => void;
  onExpenses: (expenses: Expense[]) => void;
  onSettlements: (settlements: SettlementRecord[]) => void;
  onActivityLogs: (logs: ActivityLog[]) => void;
  onError: (err: Error) => void;
}

export function subscribeTripWorkspace(tripId: string, callbacks: LiveTripCallbacks): () => void {
  const unsubs: Array<() => void> = [];

  const handleErr = (op: OperationType, path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, 'trips', tripId),
      (snap) => {
        callbacks.onTrip(snap.exists() ? (snap.data() as Trip) : null);
      },
      handleErr(OperationType.GET, `trips/${tripId}`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'members'), where('tripId', '==', tripId), limit(50)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as TripMember);
        rows.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
        callbacks.onMembers(rows);
      },
      handleErr(OperationType.LIST, `trips/${tripId}/members`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'stops'), where('tripId', '==', tripId), limit(100)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Stop);
        rows.sort((a, b) => a.order - b.order);
        callbacks.onStops(rows);
      },
      handleErr(OperationType.LIST, `trips/${tripId}/stops`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'routeLegs'), where('tripId', '==', tripId), limit(100)),
      (snap) => {
        callbacks.onRouteLegs(snap.docs.map((d) => d.data() as RouteLeg));
      },
      handleErr(OperationType.LIST, `trips/${tripId}/routeLegs`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'expenses'), where('tripId', '==', tripId), limit(250)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Expense);
        rows.sort((a, b) => b.expenseTimestamp.localeCompare(a.expenseTimestamp));
        callbacks.onExpenses(rows);
      },
      handleErr(OperationType.LIST, `trips/${tripId}/expenses`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'settlements'), where('tripId', '==', tripId), limit(100)),
      (snap) => {
        callbacks.onSettlements(snap.docs.map((d) => d.data() as SettlementRecord));
      },
      handleErr(OperationType.LIST, `trips/${tripId}/settlements`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'activityLogs'), where('tripId', '==', tripId), limit(100)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as ActivityLog);
        rows.sort((a, b) => {
          const toMs = (v: unknown) => {
            if (!v) return 0;
            if (typeof v === 'string') return Date.parse(v) || 0;
            if (typeof v === 'object' && v !== null && 'toMillis' in v && typeof (v as { toMillis: () => number }).toMillis === 'function') {
              return (v as { toMillis: () => number }).toMillis();
            }
            return 0;
          };
          return toMs(b.createdAt) - toMs(a.createdAt);
        });
        callbacks.onActivityLogs(rows);
      },
      handleErr(OperationType.LIST, `trips/${tripId}/activityLogs`)
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

export async function createTripInFirestore(
  user: User,
  input: {
    name: string;
    origin: string;
    destination: string;
    startDate: string;
    endDate: string;
    baseCurrency: CurrencyCode;
    initialTravelMode?: TravelMode;
  }
): Promise<string> {
  const trimmedName = input.name.trim().slice(0, SCHEMA_LIMITS.TRIP_NAME_MAX);
  const trimmedOrigin = input.origin.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX);
  const trimmedDestination = input.destination.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX);
  if (!trimmedName || !trimmedOrigin || !trimmedDestination) {
    throw new Error('Trip name, origin, and destination are required.');
  }
  if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
    throw new Error('End date cannot be earlier than start date.');
  }

  const tripId = generateSafeId('trip');
  const joinCode = generateJoinCode(8);
  const nowIso = new Date().toISOString().slice(0, 19);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Trip Admin').slice(
    0,
    SCHEMA_LIMITS.DISPLAY_NAME_MAX
  );

  const originStopId = generateSafeId('stop');
  const destStopId = generateSafeId('stop');
  const legId = generateSafeId('leg');
  const logId = generateSafeId('log');

  const batch = writeBatch(db);

  batch.set(doc(db, 'trips', tripId), {
    id: tripId,
    name: input.name.trim().slice(0, SCHEMA_LIMITS.TRIP_NAME_MAX),
    origin: input.origin.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    destination: input.destination.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    startDate: input.startDate,
    endDate: input.endDate,
    baseCurrency: input.baseCurrency,
    status: 'active',
    joinCode,
    createdBy: user.uid,
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'trips', tripId, 'members', user.uid), {
    id: user.uid,
    tripId,
    uid: user.uid,
    displayName,
    avatarColor: pickAvatarColor(user.uid),
    role: 'admin',
    status: 'active',
    joinedAt: `${input.startDate}T08:00:00`,
    leftAt: '',
    inviteCode: joinCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'invitations', joinCode), {
    code: joinCode,
    tripId,
    tripName: input.name.trim().slice(0, SCHEMA_LIMITS.TRIP_NAME_MAX),
    origin: input.origin.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    destination: input.destination.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    baseCurrency: input.baseCurrency,
    createdBy: user.uid,
    isActive: true,
    expiresAt: '',
    maxUses: 100,
    useCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', user.uid, 'tripRefs', tripId), {
    tripId,
    uid: user.uid,
    role: 'admin',
    membershipStatus: 'active',
    tripName: input.name.trim().slice(0, SCHEMA_LIMITS.TRIP_NAME_MAX),
    origin: input.origin.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    destination: input.destination.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    startDate: input.startDate,
    endDate: input.endDate,
    baseCurrency: input.baseCurrency,
    tripStatus: 'active',
    joinedAt: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'trips', tripId, 'stops', originStopId), {
    id: originStopId,
    tripId,
    name: input.origin.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    order: 0,
    arrivalTime: `${input.startDate}T08:00`,
    departureTime: `${input.startDate}T09:00`,
    stayDurationMinutes: 60,
    notes: 'Trip origin departure point.',
    updatedBy: user.uid,
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'trips', tripId, 'stops', destStopId), {
    id: destStopId,
    tripId,
    name: input.destination.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
    order: 1,
    arrivalTime: `${input.endDate}T12:00`,
    departureTime: `${input.endDate}T18:00`,
    stayDurationMinutes: 360,
    notes: 'Primary destination.',
    updatedBy: user.uid,
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'trips', tripId, 'routeLegs', legId), {
    id: legId,
    tripId,
    fromStopId: originStopId,
    toStopId: destStopId,
    travelMode: input.initialTravelMode || 'car',
    estimatedMinutes: 180,
    notes: '',
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid: user.uid,
    actorName: displayName,
    action: 'Trip Created',
    details: `Created ${input.name.trim()} (${input.origin.trim()} -> ${input.destination.trim()}).`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return tripId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}`);
  }
}

export async function lookupInvitationByCode(rawCode: string): Promise<Invitation | null> {
  const code = rawCode.trim().toUpperCase();
  if (!SCHEMA_LIMITS.CODE_PATTERN.test(code) || code.length < 6 || code.length > 16) {
    throw new Error('Invalid join code format. Codes must be 6–16 alphanumeric characters.');
  }
  const path = `invitations/${code}`;
  try {
    const snap = await getDoc(doc(db, 'invitations', code));
    if (!snap.exists()) return null;
    const inv = snap.data() as Invitation;
    if (!inv.isActive) {
      throw new Error('This invitation link has been deactivated by the Trip Admin.');
    }
    if (inv.useCount >= inv.maxUses) {
      throw new Error('This invitation has reached its maximum number of uses.');
    }
    if (inv.expiresAt && Date.parse(inv.expiresAt) < Date.now()) {
      throw new Error('This invitation link has expired.');
    }
    return inv;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('invitation') || error.message.includes('Invalid'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinTripWithCode(
  user: User,
  rawCode: string,
  joinedAtIso?: string
): Promise<string> {
  const code = rawCode.trim().toUpperCase();
  const inv = await lookupInvitationByCode(code);
  if (!inv) {
    throw new Error('No active trip found for this join code.');
  }

  const tripId = inv.tripId;
  const memberRef = doc(db, 'trips', tripId, 'members', user.uid);
  const existingMember = await getDoc(memberRef);
  if (existingMember.exists()) {
    // Already a member — ensure user tripRef exists and return tripId
    const tripSnap = await getDoc(doc(db, 'trips', tripId));
    const trip = tripSnap.data() as Trip;
    const member = existingMember.data() as TripMember;
    await setDoc(
      doc(db, 'users', user.uid, 'tripRefs', tripId),
      {
        tripId,
        uid: user.uid,
        role: member.role,
        membershipStatus: member.status,
        tripName: trip.name,
        origin: trip.origin,
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate,
        baseCurrency: trip.baseCurrency,
        tripStatus: trip.status,
        joinedAt: member.joinedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return tripId;
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Traveler').slice(
    0,
    SCHEMA_LIMITS.DISPLAY_NAME_MAX
  );
  const effectiveJoinedAt = joinedAtIso || new Date().toISOString().slice(0, 19);
  const invRef = doc(db, 'invitations', code);

  try {
    await runTransaction(db, async (tx) => {
      const freshInvSnap = await tx.get(invRef);
      if (!freshInvSnap.exists()) {
        throw new Error('CONFLICT: No active trip found for this join code.');
      }
      const freshInv = freshInvSnap.data() as Invitation;
      if (!freshInv.isActive) {
        throw new Error('CONFLICT: This invitation link has been deactivated by the Trip Admin.');
      }
      if (freshInv.useCount >= freshInv.maxUses) {
        throw new Error('CONFLICT: This invitation has reached its maximum number of uses.');
      }
      if (freshInv.expiresAt && Date.parse(freshInv.expiresAt) < Date.now()) {
        throw new Error('CONFLICT: This invitation link has expired.');
      }

      const logId = generateSafeId('log');
      tx.set(memberRef, {
        id: user.uid,
        tripId,
        uid: user.uid,
        displayName,
        avatarColor: pickAvatarColor(user.uid),
        role: 'member',
        status: 'active',
        joinedAt: effectiveJoinedAt,
        leftAt: '',
        inviteCode: code,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(invRef, {
        useCount: freshInv.useCount + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
        id: logId,
        tripId,
        actorUid: user.uid,
        actorName: displayName,
        action: 'Member Joined',
        details: `${displayName} joined the trip via invite code ${code}.`,
        createdAt: serverTimestamp(),
      });
    });

    const tripSnap = await getDoc(doc(db, 'trips', tripId));
    if (tripSnap.exists()) {
      const trip = tripSnap.data() as Trip;
      const tripRefDoc = doc(db, 'users', user.uid, 'tripRefs', tripId);
      const existingTripRef = await getDoc(tripRefDoc);
      if (!existingTripRef.exists()) {
        await setDoc(tripRefDoc, {
          tripId,
          uid: user.uid,
          role: 'member',
          membershipStatus: 'active',
          tripName: trip.name,
          origin: trip.origin,
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          baseCurrency: trip.baseCurrency,
          tripStatus: trip.status,
          joinedAt: effectiveJoinedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(tripRefDoc, {
          membershipStatus: 'active',
          tripName: trip.name,
          origin: trip.origin,
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          baseCurrency: trip.baseCurrency,
          tripStatus: trip.status,
          updatedAt: serverTimestamp(),
        });
      }
    }
    return tripId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('CONFLICT:')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}/members/${user.uid}`);
  }
}

export async function cloneRajasthanDemoToFirestore(user: User): Promise<string> {
  const bundle = createRajasthanDemoBundle();
  const tripId = generateSafeId('trip_raj');
  const joinCode = generateJoinCode(8);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Aman Verma').slice(
    0,
    SCHEMA_LIMITS.DISPLAY_NAME_MAX
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'trips', tripId), {
    ...bundle.trip,
    id: tripId,
    joinCode,
    createdBy: user.uid,
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Creator takes Aman's admin slot so they can administer the cloned demo trip
  const memberIdMap: Record<string, string> = {
    member_aman: user.uid,
    member_riya: generateSafeId('mem'),
    member_karan: generateSafeId('mem'),
    member_neha: generateSafeId('mem'),
  };

  for (const m of bundle.members) {
    const newId = memberIdMap[m.id];
    const isCreator = m.id === 'member_aman';
    batch.set(doc(db, 'trips', tripId, 'members', newId), {
      ...m,
      id: newId,
      tripId,
      uid: isCreator ? user.uid : '',
      displayName: (isCreator ? `${displayName} (Aman)` : m.displayName).slice(
        0,
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      ),
      inviteCode: joinCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const stopIdMap: Record<string, string> = {};
  for (const s of bundle.stops) {
    const newStopId = generateSafeId('stop');
    stopIdMap[s.id] = newStopId;
    batch.set(doc(db, 'trips', tripId, 'stops', newStopId), {
      ...s,
      id: newStopId,
      tripId,
      name: s.name.slice(0, SCHEMA_LIMITS.LOCATION_MAX),
      notes: s.notes.slice(0, SCHEMA_LIMITS.STOP_NOTES_MAX),
      updatedBy: user.uid,
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const l of bundle.routeLegs) {
    const newLegId = generateSafeId('leg');
    batch.set(doc(db, 'trips', tripId, 'routeLegs', newLegId), {
      ...l,
      id: newLegId,
      tripId,
      fromStopId: stopIdMap[l.fromStopId],
      toStopId: stopIdMap[l.toStopId],
      notes: l.notes.slice(0, SCHEMA_LIMITS.LEG_NOTES_MAX),
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const e of bundle.expenses) {
    const newExpId = generateSafeId('exp');
    const remappedShares: Record<string, number> = {};
    for (const [k, v] of Object.entries(e.sharesMinor)) {
      remappedShares[memberIdMap[k]] = v;
    }
    batch.set(doc(db, 'trips', tripId, 'expenses', newExpId), {
      ...e,
      id: newExpId,
      tripId,
      title: e.title.slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX),
      payerMemberId: memberIdMap[e.payerMemberId],
      participantMemberIds: e.participantMemberIds.map((id) => memberIdMap[id]),
      sharesMinor: remappedShares,
      overriddenMemberIds: e.overriddenMemberIds.map((id) => memberIdMap[id]),
      notes: e.notes.slice(0, SCHEMA_LIMITS.EXPENSE_NOTES_MAX),
      createdBy: user.uid,
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'invitations', joinCode), {
    code: joinCode,
    tripId,
    tripName: bundle.trip.name,
    origin: bundle.trip.origin,
    destination: bundle.trip.destination,
    baseCurrency: bundle.trip.baseCurrency,
    createdBy: user.uid,
    isActive: true,
    expiresAt: '',
    maxUses: 100,
    useCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', user.uid, 'tripRefs', tripId), {
    tripId,
    uid: user.uid,
    role: 'admin',
    membershipStatus: 'active',
    tripName: bundle.trip.name,
    origin: bundle.trip.origin,
    destination: bundle.trip.destination,
    startDate: bundle.trip.startDate,
    endDate: bundle.trip.endDate,
    baseCurrency: bundle.trip.baseCurrency,
    tripStatus: 'active',
    joinedAt: bundle.members[0].joinedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid: user.uid,
    actorName: displayName,
    action: 'Demo Cloned',
    details: 'Cloned Rajasthan Heritage Loop sample scenario into personal workspace.',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return tripId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}`);
  }
}

export async function updateTripSettingsInFirestore(
  trip: Trip,
  updates: Partial<Pick<Trip, 'name' | 'origin' | 'destination' | 'startDate' | 'endDate' | 'baseCurrency' | 'status'>>,
  actorUid: string,
  actorName: string
): Promise<void> {
  const tripRef = doc(db, 'trips', trip.id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(tripRef);
      if (!snap.exists()) throw new Error('Trip not found.');
      const current = snap.data() as Trip;
      if (current.version !== trip.version) {
        throw new Error('CONFLICT: Another member updated trip settings. Refreshing latest data.');
      }
      const nextStatus: TripStatus = updates.status ?? current.status;
      tx.update(tripRef, {
        ...(current.status === 'active'
          ? {
              name: (updates.name ?? current.name).slice(0, SCHEMA_LIMITS.TRIP_NAME_MAX),
              origin: (updates.origin ?? current.origin).slice(0, SCHEMA_LIMITS.LOCATION_MAX),
              destination: (updates.destination ?? current.destination).slice(0, SCHEMA_LIMITS.LOCATION_MAX),
              startDate: updates.startDate ?? current.startDate,
              endDate: updates.endDate ?? current.endDate,
              baseCurrency: updates.baseCurrency ?? current.baseCurrency,
              status: nextStatus,
            }
          : {
              status: nextStatus,
            }),
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });

      const logId = generateSafeId('log');
      tx.set(doc(db, 'trips', trip.id, 'activityLogs', logId), {
        id: logId,
        tripId: trip.id,
        actorUid,
        actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        action: updates.status && updates.status !== current.status
          ? updates.status === 'closed'
            ? 'Trip Closed'
            : 'Trip Reopened'
          : 'Trip Updated',
        details: updates.status && updates.status !== current.status
          ? `Trip status changed to ${updates.status}.`
          : `Updated trip settings for ${updates.name ?? current.name}.`,
        createdAt: serverTimestamp(),
      });
    });

    // Keep creator's own tripRef in sync
    await updateDoc(doc(db, 'users', actorUid, 'tripRefs', trip.id), {
      ...(updates.name ? { tripName: updates.name } : {}),
      ...(updates.origin ? { origin: updates.origin } : {}),
      ...(updates.destination ? { destination: updates.destination } : {}),
      ...(updates.startDate ? { startDate: updates.startDate } : {}),
      ...(updates.endDate ? { endDate: updates.endDate } : {}),
      ...(updates.baseCurrency ? { baseCurrency: updates.baseCurrency } : {}),
      ...(updates.status ? { tripStatus: updates.status } : {}),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('CONFLICT:')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `trips/${trip.id}`);
  }
}

export async function saveReconciledRouteInFirestore(
  tripId: string,
  orderedStops: Stop[],
  existingStops: Stop[],
  existingLegs: RouteLeg[],
  actorUid: string,
  actorName: string,
  actionLabel: string,
  actionDetails: string,
  defaultMode: TravelMode = 'car'
): Promise<void> {
  const reconciled = reconcileRouteLegs(
    tripId,
    orderedStops,
    existingLegs,
    defaultMode,
    () => generateSafeId('leg')
  );

  const batch = writeBatch(db);
  const existingStopMap = new Map(existingStops.map((s) => [s.id, s]));
  const nextStopIds = new Set(reconciled.stops.map((s) => s.id));

  for (const oldStop of existingStops) {
    if (!nextStopIds.has(oldStop.id)) {
      batch.delete(doc(db, 'trips', tripId, 'stops', oldStop.id));
    }
  }

  for (const stop of reconciled.stops) {
    const prev = existingStopMap.get(stop.id);
    if (!prev) {
      batch.set(doc(db, 'trips', tripId, 'stops', stop.id), {
        ...stop,
        name: stop.name.slice(0, SCHEMA_LIMITS.LOCATION_MAX),
        notes: stop.notes.slice(0, SCHEMA_LIMITS.STOP_NOTES_MAX),
        updatedBy: actorUid,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (
      prev.name !== stop.name ||
      prev.order !== stop.order ||
      prev.arrivalTime !== stop.arrivalTime ||
      prev.departureTime !== stop.departureTime ||
      prev.stayDurationMinutes !== stop.stayDurationMinutes ||
      prev.notes !== stop.notes
    ) {
      batch.update(doc(db, 'trips', tripId, 'stops', stop.id), {
        name: stop.name.slice(0, SCHEMA_LIMITS.LOCATION_MAX),
        order: stop.order,
        arrivalTime: stop.arrivalTime,
        departureTime: stop.departureTime,
        stayDurationMinutes: stop.stayDurationMinutes,
        notes: stop.notes.slice(0, SCHEMA_LIMITS.STOP_NOTES_MAX),
        updatedBy: actorUid,
        version: prev.version + 1,
        updatedAt: serverTimestamp(),
      });
    }
  }

  for (const legId of reconciled.legIdsToDelete) {
    batch.delete(doc(db, 'trips', tripId, 'routeLegs', legId));
  }

  for (const leg of reconciled.legsToCreate) {
    batch.set(doc(db, 'trips', tripId, 'routeLegs', leg.id), {
      ...leg,
      notes: leg.notes.slice(0, SCHEMA_LIMITS.LEG_NOTES_MAX),
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const logId = generateSafeId('log');
  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid,
    actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    action: actionLabel.slice(0, 80),
    details: actionDetails.slice(0, 400),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}/stops`);
  }
}

export async function updateRouteLegInFirestore(
  tripId: string,
  leg: RouteLeg,
  updates: Partial<Pick<RouteLeg, 'travelMode' | 'estimatedMinutes' | 'notes'>>,
  actorUid: string,
  actorName: string,
  legLabel: string
): Promise<void> {
  const legRef = doc(db, 'trips', tripId, 'routeLegs', leg.id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(legRef);
      if (!snap.exists()) throw new Error('Route leg no longer exists (stops may have changed).');
      const current = snap.data() as RouteLeg;
      if (current.version !== leg.version) {
        throw new Error('CONFLICT: Another member updated this route leg. Refreshing.');
      }
      tx.update(legRef, {
        travelMode: updates.travelMode ?? current.travelMode,
        estimatedMinutes: updates.estimatedMinutes ?? current.estimatedMinutes,
        notes: (updates.notes ?? current.notes).slice(0, SCHEMA_LIMITS.LEG_NOTES_MAX),
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });
      const logId = generateSafeId('log');
      tx.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
        id: logId,
        tripId,
        actorUid,
        actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        action: 'Travel Mode Updated',
        details: `${legLabel} changed to ${updates.travelMode ?? current.travelMode}.`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('CONFLICT:') || error.message.includes('no longer exists'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `trips/${tripId}/routeLegs/${leg.id}`);
  }
}

export async function saveExpenseInFirestore(
  tripId: string,
  expense: Omit<Expense, 'id' | 'tripId' | 'createdBy' | 'version'> & { id?: string; version?: number },
  actorUid: string,
  actorName: string
): Promise<void> {
  const trimmedTitle = expense.title.trim().slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX);
  if (!trimmedTitle) {
    throw new Error('Expense title is required.');
  }
  if (!expense.payerMemberId || !SCHEMA_LIMITS.ID_PATTERN.test(expense.payerMemberId)) {
    throw new Error('A valid payer member is required.');
  }
  if (
    !Number.isSafeInteger(expense.amountMinor) ||
    expense.amountMinor <= 0 ||
    expense.amountMinor > SCHEMA_LIMITS.MAX_AMOUNT_MINOR
  ) {
    throw new Error('Expense amount must be a positive integer within schema limits.');
  }
  const uniqueParticipants = Array.from(new Set(expense.participantMemberIds)).filter(Boolean);
  if (
    uniqueParticipants.length === 0 ||
    uniqueParticipants.length !== expense.participantMemberIds.length ||
    uniqueParticipants.length > SCHEMA_LIMITS.MAX_PARTICIPANTS
  ) {
    throw new Error('Participants list must contain 1 to 50 unique member IDs.');
  }
  const shareKeys = Object.keys(expense.sharesMinor);
  if (
    shareKeys.length !== uniqueParticipants.length ||
    !uniqueParticipants.every((id) => Object.prototype.hasOwnProperty.call(expense.sharesMinor, id))
  ) {
    throw new Error('Participant shares must match selected participants exactly.');
  }
  const shareValues = Object.values(expense.sharesMinor);
  if (
    shareValues.length === 0 ||
    shareValues.some((v) => !Number.isSafeInteger(v) || v < 0) ||
    shareValues.reduce((sum, v) => sum + v, 0) !== expense.amountMinor
  ) {
    throw new Error('Participant shares must be non-negative integers summing to the expense total.');
  }

  const isNew = !expense.id;
  const expenseId = expense.id || generateSafeId('exp');
  const expRef = doc(db, 'trips', tripId, 'expenses', expenseId);

  try {
    if (isNew) {
      const batch = writeBatch(db);
      batch.set(expRef, {
        id: expenseId,
        tripId,
        title: expense.title.trim().slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX),
        amountMinor: expense.amountMinor,
        currency: expense.currency,
        category: expense.category,
        expenseTimestamp: expense.expenseTimestamp,
        payerMemberId: expense.payerMemberId,
        splitType: expense.splitType,
        participantMemberIds: expense.participantMemberIds.slice(0, SCHEMA_LIMITS.MAX_PARTICIPANTS),
        sharesMinor: expense.sharesMinor,
        isFixedAdvance: expense.isFixedAdvance,
        overriddenMemberIds: expense.overriddenMemberIds.slice(0, SCHEMA_LIMITS.MAX_PARTICIPANTS),
        notes: expense.notes.slice(0, SCHEMA_LIMITS.EXPENSE_NOTES_MAX),
        createdBy: actorUid,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const logId = generateSafeId('log');
      batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
        id: logId,
        tripId,
        actorUid,
        actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        action: expense.isFixedAdvance ? 'Fixed Expense Added' : 'Expense Added',
        details: `Added "${expense.title.trim()}" (${expense.category}) across ${expense.participantMemberIds.length} member(s).`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(expRef);
        if (!snap.exists()) throw new Error('Expense was deleted by another member.');
        const current = snap.data() as Expense;
        if (current.version !== (expense.version ?? current.version)) {
          throw new Error('CONFLICT: Another member modified this expense. Please review and try again.');
        }
        tx.update(expRef, {
          title: expense.title.trim().slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX),
          amountMinor: expense.amountMinor,
          currency: expense.currency,
          category: expense.category,
          expenseTimestamp: expense.expenseTimestamp,
          payerMemberId: expense.payerMemberId,
          splitType: expense.splitType,
          participantMemberIds: expense.participantMemberIds.slice(0, SCHEMA_LIMITS.MAX_PARTICIPANTS),
          sharesMinor: expense.sharesMinor,
          isFixedAdvance: expense.isFixedAdvance,
          overriddenMemberIds: expense.overriddenMemberIds.slice(0, SCHEMA_LIMITS.MAX_PARTICIPANTS),
          notes: expense.notes.slice(0, SCHEMA_LIMITS.EXPENSE_NOTES_MAX),
          version: current.version + 1,
          updatedAt: serverTimestamp(),
        });

        const logId = generateSafeId('log');
        tx.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
          id: logId,
          tripId,
          actorUid,
          actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
          action: 'Expense Updated',
          details: `Updated "${expense.title.trim()}".`,
          createdAt: serverTimestamp(),
        });
      });
    }
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('CONFLICT:') || error.message.includes('deleted'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}/expenses/${expenseId}`);
  }
}

export async function deleteExpenseInFirestore(
  tripId: string,
  expense: Expense,
  actorUid: string,
  actorName: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'trips', tripId, 'expenses', expense.id));
  const logId = generateSafeId('log');
  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid,
    actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    action: 'Expense Deleted',
    details: `Removed "${expense.title}".`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `trips/${tripId}/expenses/${expense.id}`);
  }
}

export async function addCompanionMemberInFirestore(
  tripId: string,
  displayName: string,
  joinedAt: string,
  role: MemberRole,
  actorUid: string,
  actorName: string
): Promise<void> {
  const memberId = generateSafeId('mem');
  const batch = writeBatch(db);
  batch.set(doc(db, 'trips', tripId, 'members', memberId), {
    id: memberId,
    tripId,
    uid: '',
    displayName: displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    avatarColor: pickAvatarColor(displayName + memberId),
    role,
    status: 'active',
    joinedAt,
    leftAt: '',
    inviteCode: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid,
    actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    action: 'Member Added',
    details: `Added ${displayName.trim()} (joined ${joinedAt.slice(0, 16).replace('T', ' ')}).`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `trips/${tripId}/members/${memberId}`);
  }
}

export async function updateMemberInFirestore(
  tripId: string,
  member: TripMember,
  updates: Partial<Pick<TripMember, 'role' | 'status' | 'joinedAt' | 'leftAt' | 'displayName'>>,
  actorUid: string,
  actorName: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'trips', tripId, 'members', member.id), {
    ...(updates.displayName !== undefined
      ? { displayName: updates.displayName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX) }
      : {}),
    ...(updates.role !== undefined ? { role: updates.role } : {}),
    ...(updates.status !== undefined ? { status: updates.status } : {}),
    ...(updates.joinedAt !== undefined ? { joinedAt: updates.joinedAt } : {}),
    ...(updates.leftAt !== undefined ? { leftAt: updates.leftAt } : {}),
    updatedAt: serverTimestamp(),
  });

  const logId = generateSafeId('log');
  const statusMsg = updates.status
    ? updates.status === 'left'
      ? `Marked ${member.displayName} as left (${(updates.leftAt || '').slice(0, 16).replace('T', ' ')}).`
      : `Reactivated ${member.displayName}.`
    : `Updated ${member.displayName}'s membership details.`;

  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid,
    actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    action: 'Membership Updated',
    details: statusMsg,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `trips/${tripId}/members/${member.id}`);
  }
}

export async function markSettlementInFirestore(
  tripId: string,
  fromMemberId: string,
  toMemberId: string,
  amountMinor: number,
  currency: CurrencyCode,
  nextStatus: 'settled' | 'pending',
  actorUid: string,
  actorName: string,
  transferLabel: string
): Promise<void> {
  if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
    throw new Error('Settlement requires two distinct trip members.');
  }
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > SCHEMA_LIMITS.MAX_AMOUNT_MINOR
  ) {
    throw new Error('Settlement amount must be a positive integer within schema limits.');
  }

  const settlementId = `settle_${fromMemberId}__${toMemberId}`;
  const ref = doc(db, 'trips', tripId, 'settlements', settlementId);
  const tripRef = doc(db, 'trips', tripId);
  const fromMemberRef = doc(db, 'trips', tripId, 'members', fromMemberId);
  const toMemberRef = doc(db, 'trips', tripId, 'members', toMemberId);

  try {
    await runTransaction(db, async (tx) => {
      const [tripSnap, fromSnap, toSnap, existingSnap] = await Promise.all([
        tx.get(tripRef),
        tx.get(fromMemberRef),
        tx.get(toMemberRef),
        tx.get(ref),
      ]);

      if (!tripSnap.exists()) {
        throw new Error('CONFLICT: Trip no longer exists.');
      }
      const tripData = tripSnap.data() as Trip;
      if (tripData.baseCurrency !== currency) {
        throw new Error(`CONFLICT: Settlement currency (${currency}) does not match trip currency (${tripData.baseCurrency}).`);
      }
      if (!fromSnap.exists() || !toSnap.exists()) {
        throw new Error('CONFLICT: Both settlement participants must belong to this trip.');
      }

      const settledAt = nextStatus === 'settled' ? new Date().toISOString().slice(0, 19) : '';

      if (!existingSnap.exists()) {
        tx.set(ref, {
          id: settlementId,
          tripId,
          fromMemberId,
          toMemberId,
          amountMinor,
          currency,
          status: nextStatus,
          settledAt,
          markedBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = existingSnap.data() as SettlementRecord;
        if (current.status === 'settled' && nextStatus === 'settled') {
          throw new Error('CONFLICT: This settlement has already been marked paid.');
        }
        if (current.currency !== currency || current.amountMinor !== amountMinor) {
          throw new Error('CONFLICT: Settlement balance changed after recent edits. Refreshing latest plan.');
        }
        tx.update(ref, {
          status: nextStatus,
          settledAt,
          markedBy: actorUid,
          updatedAt: serverTimestamp(),
        });
      }

      const logId = generateSafeId('log');
      tx.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
        id: logId,
        tripId,
        actorUid,
        actorName: actorName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        action: nextStatus === 'settled' ? 'Settlement Marked Paid' : 'Settlement Reopened',
        details: `${transferLabel} marked as ${nextStatus}.`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('CONFLICT:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}/settlements/${settlementId}`);
  }
}

export async function leaveTripSelfInFirestore(
  tripId: string,
  uid: string,
  displayName: string,
  leftAtIso: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'trips', tripId, 'members', uid), {
    status: 'left' as MemberStatus,
    leftAt: leftAtIso,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', uid, 'tripRefs', tripId), {
    membershipStatus: 'left',
    updatedAt: serverTimestamp(),
  });
  const logId = generateSafeId('log');
  batch.set(doc(db, 'trips', tripId, 'activityLogs', logId), {
    id: logId,
    tripId,
    actorUid: uid,
    actorName: displayName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    action: 'Member Left',
    details: `${displayName} left the trip effective ${leftAtIso.slice(0, 16).replace('T', ' ')}.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `trips/${tripId}/members/${uid}`);
  }
}

export async function deleteUserTripRef(uid: string, tripId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'tripRefs', tripId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/tripRefs/${tripId}`);
  }
}

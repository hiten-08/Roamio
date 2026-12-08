import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  CopyPlus,
  Edit3,
  Plus,
  Receipt,
  RotateCcw,
  Route as RouteIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { createRajasthanDemoBundle, DemoTripBundle } from '../data/rajasthanDemo';
import { computeTripAnalytics, formatMinorUnits } from '../engine/money';
import { reconcileRouteLegs } from '../engine/route';
import { formatUserFacingError } from '../lib/firebase';
import {
  addCompanionMemberInFirestore,
  cloneRajasthanDemoToFirestore,
  deleteExpenseInFirestore,
  generateSafeId,
  leaveTripSelfInFirestore,
  markSettlementInFirestore,
  pickAvatarColor,
  saveExpenseInFirestore,
  saveReconciledRouteInFirestore,
  subscribeTripWorkspace,
  updateMemberInFirestore,
  updateRouteLegInFirestore,
  updateTripSettingsInFirestore,
} from '../services/firestoreTripService';
import {
  ActivityLog,
  CurrencyCode,
  Expense,
  MemberRole,
  RouteLeg,
  SUPPORTED_CURRENCIES,
  SettlementRecord,
  Stop,
  TravelMode,
  Trip,
  TripMember,
} from '../types/tripsplit';
import { BackdropTheme } from './DynamicBackdrop';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';

const RoutePlannerTab = lazy(() =>
  import('./RoutePlannerTab').then((mod) => ({ default: mod.RoutePlannerTab }))
);
const ExpensesTab = lazy(() =>
  import('./ExpensesTab').then((mod) => ({ default: mod.ExpensesTab }))
);
const ExpenseModal = lazy(() =>
  import('./ExpenseModal').then((mod) => ({ default: mod.ExpenseModal }))
);
const MembersTab = lazy(() =>
  import('./MembersTab').then((mod) => ({ default: mod.MembersTab }))
);
const AnalyticsSettlementTab = lazy(() =>
  import('./AnalyticsSettlementTab').then((mod) => ({ default: mod.AnalyticsSettlementTab }))
);

type WorkspaceTab = 'overview' | 'route' | 'expenses' | 'members' | 'analytics';

interface TripWorkspaceProps {
  mode: 'firestore' | 'demo';
  tripId?: string;
  onBack: () => void;
  onSwitchToTrip: (tripId: string) => void;
}

const TAB_BACKDROP_THEME: Record<WorkspaceTab, BackdropTheme> = {
  overview: 'planning',
  route: 'route',
  expenses: 'expenses',
  members: 'planning',
  analytics: 'analytics',
};

export function TripWorkspace({
  mode,
  tripId,
  onBack,
  onSwitchToTrip,
}: TripWorkspaceProps) {
  const { user, signInWithGoogle } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

  // Firestore real-time state
  const [fsTrip, setFsTrip] = useState<Trip | null>(null);
  const [fsMembers, setFsMembers] = useState<TripMember[]>([]);
  const [fsStops, setFsStops] = useState<Stop[]>([]);
  const [fsLegs, setFsLegs] = useState<RouteLeg[]>([]);
  const [fsExpenses, setFsExpenses] = useState<Expense[]>([]);
  const [fsSettlements, setFsSettlements] = useState<SettlementRecord[]>([]);
  const [fsLogs, setFsLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(mode === 'firestore');
  const [error, setError] = useState<string | null>(null);

  // Isolated Demo Sandbox state
  const [demoBundle, setDemoBundle] = useState<DemoTripBundle>(() => createRajasthanDemoBundle());
  const [demoPersonaId, setDemoPersonaId] = useState<'member_aman' | 'member_neha'>('member_aman');
  const [cloningDemo, setCloningDemo] = useState(false);

  // Modals & UI feedback
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Trip Settings form state
  const [editName, setEditName] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editDest, setEditDest] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>('INR');
  const settingsDialogRef = useRef<HTMLDivElement>(null);
  const closeSettingsModal = useCallback(() => setShowSettingsModal(false), []);
  useAccessibleDialog(showSettingsModal, closeSettingsModal, settingsDialogRef);

  useEffect(() => {
    if (mode !== 'firestore' || !tripId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const unsub = subscribeTripWorkspace(tripId, {
      onTrip: (t) => {
        setFsTrip(t);
        setLoading(false);
      },
      onMembers: setFsMembers,
      onStops: setFsStops,
      onRouteLegs: setFsLegs,
      onExpenses: setFsExpenses,
      onSettlements: setFsSettlements,
      onActivityLogs: setFsLogs,
      onError: (err) => {
        setError(formatUserFacingError(err, 'Unable to load trip workspace.'));
        setLoading(false);
      },
    });
    return unsub;
  }, [mode, tripId]);

  const trip = mode === 'demo' ? demoBundle.trip : fsTrip;
  const members = mode === 'demo' ? demoBundle.members : fsMembers;
  const stops = mode === 'demo' ? demoBundle.stops : fsStops;
  const routeLegs = mode === 'demo' ? demoBundle.routeLegs : fsLegs;
  const expenses = mode === 'demo' ? demoBundle.expenses : fsExpenses;
  const settlements = mode === 'demo' ? demoBundle.settlements : fsSettlements;

  // Normalize newest-first chronological sort in both demo and Firestore modes
  const activityLogs = useMemo(() => {
    const raw = mode === 'demo' ? demoBundle.activityLogs : fsLogs;
    const toMillis = (val: unknown): number => {
      if (typeof val === 'string') {
        const ms = Date.parse(val);
        return Number.isNaN(ms) ? 0 : ms;
      }
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    return [...raw].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  }, [mode, demoBundle.activityLogs, fsLogs]);

  const currentMember = useMemo(() => {
    if (mode === 'demo') {
      return members.find((m) => m.id === demoPersonaId) || members[0] || null;
    }
    if (!user) return null;
    return members.find((m) => m.uid === user.uid || m.id === user.uid) || null;
  }, [mode, members, demoPersonaId, user]);

  const isAdmin = currentMember?.role === 'admin';
  const isMemberActive = currentMember?.status === 'active';
  const canEdit = Boolean(
    trip &&
      isMemberActive &&
      (trip.status === 'active' || isAdmin)
  );

  const actorUid =
    mode === 'demo'
      ? currentMember?.uid || 'demo_aman'
      : user?.uid || 'unknown';
  const actorName =
    mode === 'demo'
      ? currentMember?.displayName || 'Aman Verma'
      : user?.displayName || user?.email?.split('@')[0] || 'Traveler';

  const analytics = useMemo(
    () => computeTripAnalytics(members, expenses),
    [members, expenses]
  );

  // Action handlers dispatching either to Firestore or isolated Demo Bundle
  const handleSaveRoute = async (
    nextStops: Stop[],
    actionLabel: string,
    actionDetails: string,
    defaultMode: TravelMode = 'car'
  ) => {
    if (!trip) return;
    if (mode === 'demo') {
      const reconciled = reconcileRouteLegs(
        trip.id,
        nextStops,
        demoBundle.routeLegs,
        defaultMode,
        () => generateSafeId('leg')
      );
      setDemoBundle((prev) => ({
        ...prev,
        stops: reconciled.stops,
        routeLegs: reconciled.orderedLegs,
        activityLogs: [
          {
            id: generateSafeId('log'),
            tripId: trip.id,
            actorUid,
            actorName,
            action: actionLabel,
            details: actionDetails,
            createdAt: new Date().toISOString().slice(0, 19),
          },
          ...prev.activityLogs,
        ],
      }));
      return;
    }
    await saveReconciledRouteInFirestore(
      trip.id,
      nextStops,
      stops,
      routeLegs,
      actorUid,
      actorName,
      actionLabel,
      actionDetails,
      defaultMode
    );
  };

  const handleUpdateLeg = async (
    leg: RouteLeg,
    updates: Partial<Pick<RouteLeg, 'travelMode' | 'estimatedMinutes' | 'notes'>>,
    legLabel: string
  ) => {
    if (!trip) return;
    if (mode === 'demo') {
      setDemoBundle((prev) => ({
        ...prev,
        routeLegs: prev.routeLegs.map((l) =>
          l.id === leg.id
            ? {
                ...l,
                ...updates,
                version: l.version + 1,
              }
            : l
        ),
        activityLogs: [
          {
            id: generateSafeId('log'),
            tripId: trip.id,
            actorUid,
            actorName,
            action: 'Travel Mode Updated',
            details: `${legLabel} updated (${updates.travelMode ?? leg.travelMode}).`,
            createdAt: new Date().toISOString().slice(0, 19),
          },
          ...prev.activityLogs,
        ],
      }));
      return;
    }
    await updateRouteLegInFirestore(trip.id, leg, updates, actorUid, actorName, legLabel);
  };

  const handleSaveExpense = async (
    payload: Omit<Expense, 'id' | 'tripId' | 'createdBy' | 'version'> & {
      id?: string;
      version?: number;
    }
  ) => {
    if (!trip) return;
    if (mode === 'demo') {
      setDemoBundle((prev) => {
        const isEdit = Boolean(payload.id);
        const expId = payload.id || generateSafeId('exp');
        const nextExpense: Expense = {
          id: expId,
          tripId: trip.id,
          title: payload.title,
          amountMinor: payload.amountMinor,
          currency: payload.currency,
          category: payload.category,
          expenseTimestamp: payload.expenseTimestamp,
          payerMemberId: payload.payerMemberId,
          splitType: payload.splitType,
          participantMemberIds: payload.participantMemberIds,
          sharesMinor: payload.sharesMinor,
          isFixedAdvance: payload.isFixedAdvance,
          overriddenMemberIds: payload.overriddenMemberIds,
          notes: payload.notes,
          createdBy: actorUid,
          version: (payload.version ?? 0) + 1,
        };
        return {
          ...prev,
          expenses: isEdit
            ? prev.expenses.map((e) => (e.id === expId ? nextExpense : e))
            : [nextExpense, ...prev.expenses],
          activityLogs: [
            {
              id: generateSafeId('log'),
              tripId: trip.id,
              actorUid,
              actorName,
              action: isEdit ? 'Expense Updated' : 'Expense Added',
              details: `${isEdit ? 'Updated' : 'Added'} "${payload.title}" (${formatMinorUnits(
                payload.amountMinor,
                trip.baseCurrency
              )}).`,
              createdAt: new Date().toISOString().slice(0, 19),
            },
            ...prev.activityLogs,
          ],
        };
      });
      return;
    }
    await saveExpenseInFirestore(trip.id, payload, actorUid, actorName);
  };

  const handleDeleteExpense = async (exp: Expense) => {
    if (!trip) return;
    if (mode === 'demo') {
      setDemoBundle((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== exp.id),
        activityLogs: [
          {
            id: generateSafeId('log'),
            tripId: trip.id,
            actorUid,
            actorName,
            action: 'Expense Deleted',
            details: `Removed "${exp.title}".`,
            createdAt: new Date().toISOString().slice(0, 19),
          },
          ...prev.activityLogs,
        ],
      }));
      return;
    }
    await deleteExpenseInFirestore(trip.id, exp, actorUid, actorName);
  };

  const handleAddCompanion = async (
    displayName: string,
    joinedAt: string,
    role: MemberRole
  ) => {
    if (!trip) return;
    if (mode === 'demo') {
      const memId = generateSafeId('mem');
      setDemoBundle((prev) => ({
        ...prev,
        members: [
          ...prev.members,
          {
            id: memId,
            tripId: trip.id,
            uid: '',
            displayName,
            avatarColor: pickAvatarColor(displayName + memId),
            role,
            status: 'active',
            joinedAt,
            leftAt: '',
            inviteCode: trip.joinCode,
          },
        ],
        activityLogs: [
          {
            id: generateSafeId('log'),
            tripId: trip.id,
            actorUid,
            actorName,
            action: 'Member Added',
            details: `Added ${displayName} (joined ${joinedAt.slice(0, 16).replace('T', ' ')}).`,
            createdAt: new Date().toISOString().slice(0, 19),
          },
          ...prev.activityLogs,
        ],
      }));
      return;
    }
    await addCompanionMemberInFirestore(
      trip.id,
      displayName,
      joinedAt,
      role,
      actorUid,
      actorName
    );
  };

  const handleUpdateMember = async (
    member: TripMember,
    updates: Partial<Pick<TripMember, 'role' | 'status' | 'joinedAt' | 'leftAt' | 'displayName'>>
  ) => {
    if (!trip) return;
    if (mode === 'demo') {
      setDemoBundle((prev) => ({
        ...prev,
        members: prev.members.map((m) => (m.id === member.id ? { ...m, ...updates } : m)),
        activityLogs: [
          {
            id: generateSafeId('log'),
            tripId: trip.id,
            actorUid,
            actorName,
            action: 'Membership Updated',
            details: `Updated ${member.displayName} (${updates.status ?? member.status}).`,
            createdAt: new Date().toISOString().slice(0, 19),
          },
          ...prev.activityLogs,
        ],
      }));
      return;
    }
    await updateMemberInFirestore(trip.id, member, updates, actorUid, actorName);
  };

  const handleLeaveSelf = async (leftAtIso: string) => {
    if (!trip || !currentMember) return;
    if (mode === 'demo') {
      await handleUpdateMember(currentMember, { status: 'left', leftAt: leftAtIso });
      return;
    }
    if (!user) return;
    await leaveTripSelfInFirestore(trip.id, user.uid, actorName, leftAtIso);
  };

  const handleToggleTripStatus = async (nextStatus: 'active' | 'closed') => {
    if (!trip) return;
    if (mode === 'demo') {
      setDemoBundle((prev) => ({
        ...prev,
        trip: { ...prev.trip, status: nextStatus, version: prev.trip.version + 1 },
        activityLogs: [
          {
            id: generateSafeId('log'),
            tripId: trip.id,
            actorUid,
            actorName,
            action: nextStatus === 'closed' ? 'Trip Closed' : 'Trip Reopened',
            details: `Trip status changed to ${nextStatus}.`,
            createdAt: new Date().toISOString().slice(0, 19),
          },
          ...prev.activityLogs,
        ],
      }));
      return;
    }
    await updateTripSettingsInFirestore(trip, { status: nextStatus }, actorUid, actorName);
  };

  const handleMarkSettlement = async (
    fromMemberId: string,
    toMemberId: string,
    amountMinor: number,
    nextStatus: 'settled' | 'pending',
    label: string
  ) => {
    if (!trip) return;
    if (mode === 'demo') {
      const settlementId = `settle_${fromMemberId}__${toMemberId}`;
      setDemoBundle((prev) => {
        const exists = prev.settlements.some((s) => s.id === settlementId);
        const rec: SettlementRecord = {
          id: settlementId,
          tripId: trip.id,
          fromMemberId,
          toMemberId,
          amountMinor,
          currency: trip.baseCurrency,
          status: nextStatus,
          settledAt: nextStatus === 'settled' ? new Date().toISOString().slice(0, 19) : '',
          markedBy: actorUid,
        };
        return {
          ...prev,
          settlements: exists
            ? prev.settlements.map((s) => (s.id === settlementId ? rec : s))
            : [...prev.settlements, rec],
        };
      });
      return;
    }
    await markSettlementInFirestore(
      trip.id,
      fromMemberId,
      toMemberId,
      amountMinor,
      trip.baseCurrency,
      nextStatus,
      actorUid,
      actorName,
      label
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trip) return;
    if (editEnd < editStart) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    if (mode === 'demo') {
      setDemoBundle((prev) => ({
        ...prev,
        trip: {
          ...prev.trip,
          name: editName.trim(),
          origin: editOrigin.trim(),
          destination: editDest.trim(),
          startDate: editStart,
          endDate: editEnd,
          baseCurrency: editCurrency,
          version: prev.trip.version + 1,
        },
      }));
      setShowSettingsModal(false);
      return;
    }
    try {
      await updateTripSettingsInFirestore(
        trip,
        {
          name: editName.trim(),
          origin: editOrigin.trim(),
          destination: editDest.trim(),
          startDate: editStart,
          endDate: editEnd,
          baseCurrency: editCurrency,
        },
        actorUid,
        actorName
      );
      setShowSettingsModal(false);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save settings.'));
    }
  };

  const handleCloneDemoToAccount = async () => {
    setError(null);
    if (!user) {
      try {
        await signInWithGoogle();
      } catch (err) {
        setError(formatUserFacingError(err, 'Unable to sign in with Google.'));
      }
      return;
    }
    setCloningDemo(true);
    try {
      const id = await cloneRajasthanDemoToFirestore(user);
      onSwitchToTrip(id);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to clone Rajasthan demo.'));
    } finally {
      setCloningDemo(false);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setError('Clipboard unavailable. Copy the join code manually.');
    }
  };

  if (loading) {
    return (
      <div data-bg-theme="planning" className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-slate-900/75 backdrop-blur-xl border border-white/15 rounded-2xl p-8 max-w-md w-full text-center shadow-2xl">
          <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-200">Synchronizing live trip workspace...</p>
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <div data-bg-theme="planning" className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-slate-900/75 backdrop-blur-xl border border-white/15 rounded-2xl p-8 max-w-md w-full text-center shadow-2xl">
          <h2 className="text-lg font-bold text-white mb-2">Trip unavailable</h2>
          <p className="text-sm text-slate-300 mb-5">
            {error || 'This trip could not be found or you do not have membership access.'}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-bg-theme={TAB_BACKDROP_THEME[activeTab]} className="min-h-screen flex flex-col text-slate-100">
      {/* Demo Banner */}
      {mode === 'demo' && (
        <div className="bg-slate-950/85 backdrop-blur-xl text-white border-b border-orange-400/20 no-print">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-orange-400">Interactive Demo Sandbox</span>
              <span className="text-slate-300">
                Isolated from real trips. Viewing as{' '}
                <strong className="text-white">
                  {currentMember?.displayName} ({currentMember?.role === 'admin' ? 'Admin' : 'Member'})
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setDemoPersonaId((p) => (p === 'member_aman' ? 'member_neha' : 'member_aman'))
                }
                className="px-2.5 py-1 bg-white/8 border border-white/15 rounded text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                Switch to {demoPersonaId === 'member_aman' ? 'Neha (Member)' : 'Aman (Admin)'}
              </button>
              <button
                type="button"
                onClick={() => setDemoBundle(createRajasthanDemoBundle())}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/8 border border-white/15 rounded text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Demo
              </button>
              <button
                type="button"
                disabled={cloningDemo}
                onClick={() => void handleCloneDemoToAccount()}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-orange-500 rounded text-white font-semibold hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
              >
                <CopyPlus className="w-3 h-3" />
                {user ? (cloningDemo ? 'Saving...' : 'Save to My Trips') : 'Sign in to Persist'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950/70 backdrop-blur-xl border-b border-white/10 no-print">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/12 rounded-lg shrink-0 cursor-pointer"
              title="Back"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-lg font-bold tracking-tight text-white truncate font-display">
              {trip.name}
            </span>
          </div>

          <nav
            role="tablist"
            aria-label="Trip sections"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            {(
              [
                ['overview', 'Overview'],
                ['route', 'Route'],
                ['expenses', 'Expenses'],
                ['members', 'Members'],
                ['analytics', 'Settlement'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === key
                    ? 'border-orange-400 text-white font-semibold'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingExpense(null);
                  setShowExpenseModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Quick Expense
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div
          role="tablist"
          aria-label="Trip sections mobile"
          className="lg:hidden border-t border-white/10 px-4 flex items-center gap-1 overflow-x-auto"
        >
          {(
            [
              ['overview', 'Overview'],
              ['route', 'Route'],
              ['expenses', 'Expenses'],
              ['members', 'Members'],
              ['analytics', 'Settlement'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === key
                  ? 'border-orange-400 text-white'
                  : 'border-transparent text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="max-w-[1240px] mx-auto w-full px-4 sm:px-6 py-8 flex-1 focus:outline-none">
        {error && (
          <div
            role="alert"
            className="mb-6 bg-rose-950/75 border border-rose-400/30 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4 no-print"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Trip Metadata Header Card */}
            <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-1.5">
                  <span className={trip.status === 'closed' ? 'text-slate-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                    {trip.status === 'closed' ? 'Trip Closed' : 'Active Trip'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {trip.startDate} to {trip.endDate}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Currency: {trip.baseCurrency}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-orange-300">Code: {trip.joinCode}</span>
                </div>
                <h1 className="text-2xl font-bold text-white">
                  {trip.origin} → {trip.destination}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 no-print">
                <button
                  type="button"
                  onClick={() => void handleCopyInviteCode(trip.joinCode)}
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/15 bg-white/8 text-slate-100 text-xs font-semibold rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? 'Copied Code' : `Invite (${trip.joinCode})`}
                </button>
                {isAdmin && trip.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditName(trip.name);
                      setEditOrigin(trip.origin);
                      setEditDest(trip.destination);
                      setEditStart(trip.startDate);
                      setEditEnd(trip.endDate);
                      setEditCurrency(trip.baseCurrency);
                      setShowSettingsModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/15 bg-white/8 text-slate-100 text-xs font-semibold rounded-lg hover:bg-white/15 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit Trip
                  </button>
                )}
              </div>
            </div>

            {/* 4-Column KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('expenses')}
                className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 text-left hover:border-orange-400/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Total Trip Spend</span>
                  <Receipt className="w-4 h-4 text-orange-400" />
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">
                  {formatMinorUnits(analytics.totalSpendMinor, trip.baseCurrency)}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {expenses.length} recorded expense{expenses.length === 1 ? '' : 's'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('route')}
                className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 text-left hover:border-sky-400/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Planned Route</span>
                  <RouteIcon className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">
                  {stops.length} Stops
                </div>
                <div className="text-xs text-slate-400 mt-1 truncate">
                  {[...stops]
                    .sort((a, b) => a.order - b.order)
                    .map((s) => s.name)
                    .join(' → ')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('members')}
                className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 text-left hover:border-indigo-400/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Travelers</span>
                  <Users className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white">
                  {members.filter((m) => m.status === 'active').length} Active
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {members.length} total participant{members.length === 1 ? '' : 's'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 text-left hover:border-emerald-400/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Settlement Plan</span>
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-orange-400">
                  {analytics.settlementPlan.transfers.length} Transfers
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  View charts & close trip
                </div>
              </button>
            </div>

            {/* Balances + Activity Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-white">Live Member Standings</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('analytics')}
                    className="text-xs font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
                  >
                    Full Settlement Plan →
                  </button>
                </div>

                <div className="divide-y divide-white/10">
                  {analytics.memberComparison.map((b) => (
                    <div key={b.memberId} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold text-white">{b.displayName}</div>
                        <div className="text-xs text-slate-400 font-mono tabular-nums">
                          Paid {formatMinorUnits(b.paidMinor, trip.baseCurrency, { compactDecimalsIfWhole: true })} · Consumed{' '}
                          {formatMinorUnits(b.consumedMinor, trip.baseCurrency, { compactDecimalsIfWhole: true })}
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`text-sm font-bold font-mono tabular-nums ${
                            b.netBalanceMinor > 0
                              ? 'text-emerald-300'
                              : b.netBalanceMinor < 0
                                ? 'text-rose-300'
                                : 'text-slate-400'
                          }`}
                        >
                          {formatMinorUnits(b.netBalanceMinor, trip.baseCurrency, {
                            showPlus: true,
                            compactDecimalsIfWhole: true,
                          })}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {b.netBalanceMinor > 0
                            ? 'To Receive'
                            : b.netBalanceMinor < 0
                              ? 'Owes'
                              : 'Settled'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-4">
                  <Activity className="w-4 h-4 text-orange-400" />
                  <h2 className="text-base font-bold text-white">Activity Timeline</h2>
                </div>
                {activityLogs.length === 0 ? (
                  <p className="text-sm text-slate-400">No activity events yet.</p>
                ) : (
                  <div className="space-y-3.5 max-h-80 overflow-y-auto pr-1">
                    {activityLogs.slice(0, 12).map((log) => (
                      <div key={log.id} className="text-xs border-b border-white/10 pb-3 last:border-0">
                        <div className="flex items-center justify-between gap-2 text-slate-400 mb-0.5">
                          <span className="font-semibold text-white">{log.action}</span>
                          <span>{log.actorName}</span>
                        </div>
                        <p className="text-slate-300 leading-relaxed">{log.details}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <Suspense
          fallback={
            <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-10 text-center text-sm text-slate-300" role="status" aria-live="polite">
              Loading section...
            </div>
          }
        >
          {activeTab === 'route' && (
            <RoutePlannerTab
              trip={trip}
              stops={stops}
              routeLegs={routeLegs}
              canEdit={canEdit}
              actorUid={actorUid}
              onSaveRoute={handleSaveRoute}
              onUpdateLeg={handleUpdateLeg}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesTab
              trip={trip}
              members={members}
              expenses={expenses}
              canEdit={canEdit}
              isAdmin={isAdmin}
              actorUid={actorUid}
              onAddExpense={() => {
                setEditingExpense(null);
                setShowExpenseModal(true);
              }}
              onEditExpense={(exp) => {
                setEditingExpense(exp);
                setShowExpenseModal(true);
              }}
              onDeleteExpense={handleDeleteExpense}
            />
          )}

          {activeTab === 'members' && (
            <MembersTab
              trip={trip}
              members={members}
              currentMember={currentMember}
              isAdmin={isAdmin}
              onAddCompanion={handleAddCompanion}
              onUpdateMember={handleUpdateMember}
              onLeaveSelf={handleLeaveSelf}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsSettlementTab
              trip={trip}
              members={members}
              stops={stops}
              expenses={expenses}
              settlements={settlements}
              isAdmin={isAdmin}
              onToggleTripStatus={handleToggleTripStatus}
              onMarkSettlement={handleMarkSettlement}
            />
          )}
        </Suspense>
      </main>

      {/* Expense Modal */}
      {showExpenseModal && (
        <Suspense fallback={null}>
          <ExpenseModal
            currency={trip.baseCurrency}
            tripStartDate={trip.startDate}
            members={members}
            isAdmin={isAdmin}
            initialExpense={editingExpense}
            onClose={() => {
              setShowExpenseModal(false);
              setEditingExpense(null);
            }}
            onSave={handleSaveExpense}
          />
        </Suspense>
      )}

      {/* Trip Settings Modal */}
      {showSettingsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-settings-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={settingsDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="trip-settings-title" className="text-lg font-bold text-white">Edit Trip Settings</h2>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label htmlFor="edit-trip-name" className="block text-xs font-semibold text-slate-300 mb-1">Trip Name</label>
                <input
                  id="edit-trip-name"
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-trip-origin" className="block text-xs font-semibold text-slate-300 mb-1">Origin</label>
                  <input
                    id="edit-trip-origin"
                    type="text"
                    required
                    value={editOrigin}
                    onChange={(e) => setEditOrigin(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-trip-destination" className="block text-xs font-semibold text-slate-300 mb-1">Destination</label>
                  <input
                    id="edit-trip-destination"
                    type="text"
                    required
                    value={editDest}
                    onChange={(e) => setEditDest(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-trip-start" className="block text-xs font-semibold text-slate-300 mb-1">Start Date</label>
                  <input
                    id="edit-trip-start"
                    type="date"
                    required
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label htmlFor="edit-trip-end" className="block text-xs font-semibold text-slate-300 mb-1">End Date</label>
                  <input
                    id="edit-trip-end"
                    type="date"
                    required
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="edit-trip-currency" className="block text-xs font-semibold text-slate-300 mb-1">Base Currency</label>
                <select
                  id="edit-trip-currency"
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c} className="bg-slate-900 text-white">
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold bg-orange-500 text-white rounded-lg hover:bg-orange-600 cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

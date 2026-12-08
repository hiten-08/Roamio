import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Compass,
  CopyPlus,
  KeyRound,
  LogOut,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatUserFacingError } from '../lib/firebase';
import {
  cloneRajasthanDemoToFirestore,
  createTripInFirestore,
  deleteUserTripRef,
  joinTripWithCode,
  lookupInvitationByCode,
  subscribeUserTrips,
} from '../services/firestoreTripService';
import {
  CurrencyCode,
  Invitation,
  SUPPORTED_CURRENCIES,
  TRAVEL_MODES,
  TravelMode,
  UserTripRef,
} from '../types/tripsplit';
import { TRAVEL_MODE_LABELS } from '../engine/route';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';

interface DashboardProps {
  onSelectTrip: (tripId: string) => void;
  onOpenDemo: () => void;
  onBackHome: () => void;
  initialJoinCode?: string | null;
  onConsumeJoinCode: () => void;
}

export function Dashboard({
  onSelectTrip,
  onOpenDemo,
  onBackHome,
  initialJoinCode,
  onConsumeJoinCode,
}: DashboardProps) {
  const { user, logout } = useAuth();
  const [trips, setTrips] = useState<UserTripRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [tripName, setTripName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('2026-12-10');
  const [endDate, setEndDate] = useState('2026-12-15');
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('INR');
  const [initialMode, setInitialMode] = useState<TravelMode>('train');
  const [creating, setCreating] = useState(false);

  // Join modal
  const [showJoin, setShowJoin] = useState(Boolean(initialJoinCode));
  const [joinCode, setJoinCode] = useState(initialJoinCode || '');
  const [joinDateTime, setJoinDateTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [invitePreview, setInvitePreview] = useState<Invitation | null>(null);
  const [lookingUpInvite, setLookingUpInvite] = useState(false);
  const [joining, setJoining] = useState(false);
  const [cloningDemo, setCloningDemo] = useState(false);

  // 2-step inline delete confirmation state
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const createDialogRef = useRef<HTMLDivElement>(null);
  const joinDialogRef = useRef<HTMLDivElement>(null);
  const closeCreateModal = useCallback(() => setShowCreate(false), []);
  const closeJoinModal = useCallback(() => setShowJoin(false), []);
  useAccessibleDialog(showCreate, closeCreateModal, createDialogRef);
  useAccessibleDialog(showJoin, closeJoinModal, joinDialogRef);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    const unsub = subscribeUserTrips(
      user.uid,
      (refs) => {
        setTrips(refs);
        setLoading(false);
      },
      (err) => {
        setError(formatUserFacingError(err, 'Unable to load trips.'));
        setLoading(false);
      }
    );
    return unsub;
  }, [user]);

  const handleLookupInvite = useCallback(async (codeToLookup: string) => {
    if (!codeToLookup.trim()) {
      setError('Enter an 8-character join code to verify.');
      return;
    }
    setLookingUpInvite(true);
    setError(null);
    setInvitePreview(null);
    try {
      const found = await lookupInvitationByCode(codeToLookup);
      if (!found) {
        setError('No active trip matches that join code.');
      } else {
        setInvitePreview(found);
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to verify join code.'));
    } finally {
      setLookingUpInvite(false);
    }
  }, []);

  useEffect(() => {
    if (initialJoinCode) {
      setShowJoin(true);
      setJoinCode(initialJoinCode.toUpperCase());
      void handleLookupInvite(initialJoinCode);
      onConsumeJoinCode();
    }
  }, [initialJoinCode, handleLookupInvite, onConsumeJoinCode]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!tripName.trim() || !origin.trim() || !destination.trim()) {
      setError('Trip name, origin, and destination are required.');
      return;
    }
    if (endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const id = await createTripInFirestore(user, {
        name: tripName,
        origin,
        destination,
        startDate,
        endDate,
        baseCurrency,
        initialTravelMode: initialMode,
      });
      setShowCreate(false);
      setTripName('');
      setOrigin('');
      setDestination('');
      onSelectTrip(id);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to create trip.'));
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setJoining(true);
    setError(null);
    try {
      const normalizedJoin = joinDateTime.length === 16 ? `${joinDateTime}:00` : joinDateTime;
      const tripId = await joinTripWithCode(user, joinCode, normalizedJoin);
      setShowJoin(false);
      setJoinCode('');
      setInvitePreview(null);
      onSelectTrip(tripId);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to join trip.'));
    } finally {
      setJoining(false);
    }
  };

  const handleCloneDemo = async () => {
    if (!user) return;
    setCloningDemo(true);
    setError(null);
    try {
      const tripId = await cloneRajasthanDemoToFirestore(user);
      onSelectTrip(tripId);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to clone Rajasthan demo.'));
    } finally {
      setCloningDemo(false);
    }
  };

  const handleConfirmRemove = async (tripId: string) => {
    if (!user) return;
    setRemovingId(tripId);
    setError(null);
    try {
      await deleteUserTripRef(user.uid, tripId);
      setConfirmRemoveId(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to remove trip from your list.'));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div data-bg-theme="planning" className="min-h-screen flex flex-col text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950/70 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={onBackHome}
            className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display cursor-pointer"
          >
            Roam<span className="text-orange-400">io</span>
          </button>

          <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <span className="text-white font-semibold whitespace-nowrap shrink-0">My Trips</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowJoin(true);
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join by Code
            </button>
            <button
              type="button"
              onClick={onOpenDemo}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rajasthan Demo
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Overview
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowCreate(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Trip
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/12 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="max-w-[1240px] mx-auto w-full px-4 sm:px-6 py-10 flex-1 focus:outline-none">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-orange-300 mb-1">
              Signed in as {user?.displayName || user?.email}
            </p>
            <h1 className="text-2xl lg:text-3xl font-bold text-white tracking-tight">
              Your Collaborative Trips
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowJoin(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white/8 border border-white/15 text-slate-100 text-sm font-medium rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-sky-300" />
              Join with Code
            </button>
            <button
              type="button"
              onClick={() => void handleCloneDemo()}
              disabled={cloningDemo}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900/90 border border-white/15 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <CopyPlus className="w-4 h-4 text-orange-400" />
              {cloningDemo ? 'Cloning Demo...' : 'Clone Rajasthan Demo'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 bg-rose-950/75 backdrop-blur border border-rose-400/30 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-semibold underline text-rose-200 hover:text-white cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-slate-900/60 backdrop-blur-xl border border-white/10 rounded-2xl p-6 animate-pulse"
              >
                <div className="h-4 w-24 bg-white/10 rounded mb-3" />
                <div className="h-6 w-48 bg-white/15 rounded mb-4" />
                <div className="h-4 w-36 bg-white/10 rounded" />
              </div>
            ))}
          </div>
        ) : trips.length === 0 ? (
          <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-10 text-center max-w-2xl mx-auto shadow-2xl">
            <Compass className="w-10 h-10 text-orange-400 mx-auto mb-3" />
            <h2 className="text-xl font-bold text-white mb-2">No persisted trips yet</h2>
            <p className="text-sm text-slate-300 mb-6">
              Create your first group trip, join an ongoing trip with an invite code, or clone the pre-filled Rajasthan Heritage Loop into your workspace.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create First Trip
              </button>
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-white/10 border border-white/15 text-white text-sm font-semibold rounded-lg hover:bg-white/15 cursor-pointer"
              >
                Open Demo Sandbox
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {trips.map((t) => {
              const isConfirming = confirmRemoveId === t.tripId;
              const isRemoving = removingId === t.tripId;
              return (
                <div
                  key={t.tripId}
                  className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-6 flex flex-col justify-between hover:border-orange-400/40 transition-all shadow-[0_18px_40px_rgba(2,6,23,0.4)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                      <span>
                        {t.role === 'admin' ? 'Trip Admin' : 'Member'} · {t.baseCurrency}
                      </span>
                      <span
                        className={
                          t.tripStatus === 'closed'
                            ? 'text-slate-300 font-medium'
                            : 'text-emerald-300 font-medium'
                        }
                      >
                        {t.tripStatus === 'closed' ? 'Closed' : 'Active'}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-white mb-2 line-clamp-1">
                      {t.tripName}
                    </h3>

                    <div className="space-y-1.5 text-sm text-slate-300">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-orange-400 shrink-0" />
                        <span className="truncate">
                          {t.origin} → {t.destination}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-xs text-slate-400 tabular-nums">
                        <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>
                          {t.startDate} to {t.endDate}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectTrip(t.tripId)}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-400 hover:text-orange-300 cursor-pointer"
                    >
                      Open Trip
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleConfirmRemove(t.tripId)}
                          className="px-2.5 py-1 text-xs font-semibold bg-rose-600 text-white rounded hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                        >
                          {isRemoving ? 'Removing...' : 'Remove'}
                        </button>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => setConfirmRemoveId(null)}
                          className="px-2 py-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(t.tripId)}
                        title="Remove from my list"
                        aria-label={`Remove ${t.tripName} from my list`}
                        className="p-1.5 text-slate-400 hover:text-rose-400 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create Trip Modal */}
      {showCreate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-trip-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={createDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between mb-5">
              <h2 id="create-trip-title" className="text-xl font-bold text-white">
                Create New Trip
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTrip} className="space-y-4">
              <div>
                <label htmlFor="create-trip-name" className="block text-xs font-semibold text-slate-300 mb-1">
                  Trip Name
                </label>
                <input
                  id="create-trip-name"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g., Himachal Backpacking Loop"
                  value={tripName}
                  onChange={(e) => setTripName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="create-trip-origin" className="block text-xs font-semibold text-slate-300 mb-1">
                    Origin City
                  </label>
                  <input
                    id="create-trip-origin"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="e.g., New Delhi"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label htmlFor="create-trip-destination" className="block text-xs font-semibold text-slate-300 mb-1">
                    Final Destination
                  </label>
                  <input
                    id="create-trip-destination"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="e.g., Manali"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="create-trip-start" className="block text-xs font-semibold text-slate-300 mb-1">
                    Start Date
                  </label>
                  <input
                    id="create-trip-start"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm font-mono [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label htmlFor="create-trip-end" className="block text-xs font-semibold text-slate-300 mb-1">
                    End Date
                  </label>
                  <input
                    id="create-trip-end"
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm font-mono [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="create-trip-currency" className="block text-xs font-semibold text-slate-300 mb-1">
                    Base Currency
                  </label>
                  <select
                    id="create-trip-currency"
                    value={baseCurrency}
                    onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c} className="bg-slate-900 text-white">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="create-trip-mode" className="block text-xs font-semibold text-slate-300 mb-1">
                    Initial Leg Mode
                  </label>
                  <select
                    id="create-trip-mode"
                    value={initialMode}
                    onChange={(e) => setInitialMode(e.target.value as TravelMode)}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    {TRAVEL_MODES.map((m) => (
                      <option key={m} value={m} className="bg-slate-900 text-white">
                        {TRAVEL_MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 text-sm font-semibold text-white bg-orange-500 rounded-lg hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Join Trip Modal */}
      {showJoin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-trip-title"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={joinDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-5">
              <h2 id="join-trip-title" className="text-xl font-bold text-white">
                Join Ongoing Trip
              </h2>
              <button
                type="button"
                onClick={() => setShowJoin(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleJoinSubmit} className="space-y-4">
              <div>
                <label htmlFor="join-trip-code" className="block text-xs font-semibold text-slate-300 mb-1">
                  Invitation Join Code
                </label>
                <div className="flex gap-2">
                  <input
                    id="join-trip-code"
                    type="text"
                    required
                    placeholder="e.g., RM7K9M2P"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    className="flex-1 px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <button
                    type="button"
                    disabled={lookingUpInvite}
                    onClick={() => void handleLookupInvite(joinCode)}
                    className="px-3.5 py-2 text-xs font-semibold bg-white/15 border border-white/15 text-white rounded-lg hover:bg-white/25 disabled:opacity-60 cursor-pointer"
                  >
                    {lookingUpInvite ? 'Checking...' : 'Verify'}
                  </button>
                </div>
              </div>

              {invitePreview && (
                <div className="bg-emerald-950/50 border border-emerald-400/30 rounded-lg p-3.5 text-sm">
                  <div className="font-semibold text-white">{invitePreview.tripName}</div>
                  <div className="text-xs text-emerald-200 mt-1">
                    {invitePreview.origin} → {invitePreview.destination} · {invitePreview.baseCurrency}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="join-trip-datetime" className="block text-xs font-semibold text-slate-300 mb-1">
                  Effective Join Date & Time
                </label>
                <input
                  id="join-trip-datetime"
                  type="datetime-local"
                  required
                  value={joinDateTime}
                  onChange={(e) => setJoinDateTime(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm font-mono [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                <p className="text-xs text-slate-400 mt-1">
                  Expenses dated before this timestamp will exclude you by default.
                </p>
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowJoin(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={joining || !joinCode.trim()}
                  className="px-5 py-2 text-sm font-semibold text-white bg-orange-500 rounded-lg hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
                >
                  {joining ? 'Joining...' : 'Join Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

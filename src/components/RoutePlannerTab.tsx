import React, { useCallback, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Bus,
  Car,
  Compass,
  Edit3,
  Footprints,
  MapPin,
  Plane,
  Plus,
  Sparkles,
  Train,
  Trash2,
  X,
} from 'lucide-react';
import {
  RouteLeg,
  SCHEMA_LIMITS,
  Stop,
  TRAVEL_MODES,
  TravelMode,
  Trip,
} from '../types/tripsplit';
import {
  TRAVEL_MODE_LABELS,
  insertStopAt,
  removeStopById,
  reorderStopsList,
} from '../engine/route';
import { generateSafeId } from '../services/firestoreTripService';
import { auth, formatUserFacingError } from '../lib/firebase';
import { useAccessibleDialog } from '../hooks/useAccessibleDialog';

interface StopGuide {
  stopName: string;
  placesToVisit: string[];
  localFood: string[];
  quickTip: string;
}

interface LegEstimate {
  from: string;
  to: string;
  travelMode: string;
  estimatedDuration: string;
  transitTip: string;
}

interface RoutePlannerTabProps {
  trip: Trip;
  stops: Stop[];
  routeLegs: RouteLeg[];
  canEdit: boolean;
  actorUid: string;
  onSaveRoute: (
    nextStops: Stop[],
    actionLabel: string,
    actionDetails: string,
    defaultMode?: TravelMode
  ) => Promise<void>;
  onUpdateLeg: (
    leg: RouteLeg,
    updates: Partial<Pick<RouteLeg, 'travelMode' | 'estimatedMinutes' | 'notes'>>,
    legLabel: string
  ) => Promise<void>;
}

function TravelModeIcon({ mode, className = 'w-4 h-4' }: { mode: TravelMode; className?: string }) {
  switch (mode) {
    case 'train':
      return <Train className={className} />;
    case 'bus':
      return <Bus className={className} />;
    case 'flight':
      return <Plane className={className} />;
    case 'bike':
      return <Bike className={className} />;
    case 'walking':
      return <Footprints className={className} />;
    case 'car':
    default:
      return <Car className={className} />;
  }
}

export function RoutePlannerTab({
  trip,
  stops,
  routeLegs,
  canEdit,
  actorUid,
  onSaveRoute,
  onUpdateLeg,
}: RoutePlannerTabProps) {
  const orderedStops = [...stops].sort((a, b) => a.order - b.order);
  const legByPair = new Map(routeLegs.map((l) => [`${l.fromStopId}__${l.toStopId}`, l]));

  // Stop editor modal state
  const [editingStop, setEditingStop] = useState<Stop | null>(null);
  const [insertAtIndex, setInsertAtIndex] = useState<number | null>(null);
  const [stopName, setStopName] = useState('');
  const [arrivalTime, setArrivalTime] = useState('');
  const [departureTime, setDepartureTime] = useState('');
  const [stayDurationMinutes, setStayDurationMinutes] = useState(120);
  const [stopNotes, setStopNotes] = useState('');
  const [newLegMode, setNewLegMode] = useState<TravelMode>('car');
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [confirmRemoveStopId, setConfirmRemoveStopId] = useState<string | null>(null);
  const [updatingLegId, setUpdatingLegId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Leg note editor
  const [editingLeg, setEditingLeg] = useState<{ leg: RouteLeg; label: string } | null>(null);
  const [legMinutes, setLegMinutes] = useState(120);
  const [legNotes, setLegNotes] = useState('');

  // Gemini AI Stop Concierge
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [stopGuides, setStopGuides] = useState<StopGuide[]>([]);
  const [legEstimates, setLegEstimates] = useState<LegEstimate[]>([]);

  const stopDialogRef = useRef<HTMLDivElement>(null);
  const legDialogRef = useRef<HTMLDivElement>(null);
  const isStopDialogOpen = editingStop !== null || insertAtIndex !== null;
  const closeStopDialog = useCallback(() => {
    setEditingStop(null);
    setInsertAtIndex(null);
  }, []);
  const closeLegDialog = useCallback(() => setEditingLeg(null), []);
  useAccessibleDialog(isStopDialogOpen, closeStopDialog, stopDialogRef);
  useAccessibleDialog(Boolean(editingLeg), closeLegDialog, legDialogRef);

  const openAddStopModal = (index: number) => {
    setEditingStop(null);
    setInsertAtIndex(index);
    setStopName('');
    setArrivalTime(`${trip.startDate}T10:00`);
    setDepartureTime(`${trip.startDate}T14:00`);
    setStayDurationMinutes(240);
    setStopNotes('');
    setNewLegMode('car');
    setError(null);
  };

  const openEditStopModal = (stop: Stop) => {
    setInsertAtIndex(null);
    setEditingStop(stop);
    setStopName(stop.name);
    setArrivalTime(stop.arrivalTime);
    setDepartureTime(stop.departureTime);
    setStayDurationMinutes(stop.stayDurationMinutes);
    setStopNotes(stop.notes);
    setError(null);
  };

  const handleStopFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stopName.trim()) {
      setError('Stop name is required.');
      return;
    }
    if (arrivalTime && departureTime && departureTime < arrivalTime) {
      setError('Departure time cannot be earlier than arrival time.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let computedDuration = Math.max(0, Number(stayDurationMinutes) || 0);
      if (arrivalTime && departureTime) {
        const diffMins = Math.round((Date.parse(departureTime) - Date.parse(arrivalTime)) / 60000);
        if (!Number.isNaN(diffMins) && diffMins >= 0) {
          computedDuration = diffMins;
        }
      }

      if (editingStop) {
        const updated = orderedStops.map((s) =>
          s.id === editingStop.id
            ? {
                ...s,
                name: stopName.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
                arrivalTime,
                departureTime,
                stayDurationMinutes: computedDuration,
                notes: stopNotes.slice(0, SCHEMA_LIMITS.STOP_NOTES_MAX),
              }
            : s
        );
        await onSaveRoute(updated, 'Stop Updated', `Updated stop "${stopName.trim()}".`);
        setEditingStop(null);
      } else if (insertAtIndex !== null) {
        const newStop: Stop = {
          id: generateSafeId('stop'),
          tripId: trip.id,
          name: stopName.trim().slice(0, SCHEMA_LIMITS.LOCATION_MAX),
          order: insertAtIndex,
          arrivalTime,
          departureTime,
          stayDurationMinutes: computedDuration,
          notes: stopNotes.slice(0, SCHEMA_LIMITS.STOP_NOTES_MAX),
          updatedBy: actorUid,
          version: 1,
        };
        const updated = insertStopAt(orderedStops, insertAtIndex, newStop);
        await onSaveRoute(
          updated,
          'Stop Inserted',
          `Added "${newStop.name}" at stop #${insertAtIndex + 1}.`,
          newLegMode
        );
        setInsertAtIndex(null);
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save stop.'));
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStop = async (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= orderedStops.length || reordering) return;
    setError(null);
    setReordering(true);
    try {
      const updated = reorderStopsList(orderedStops, fromIdx, toIdx);
      await onSaveRoute(
        updated,
        'Route Reordered',
        `Moved "${orderedStops[fromIdx].name}" to position #${toIdx + 1}.`
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to reorder stop.'));
    } finally {
      setReordering(false);
    }
  };

  const handleRemoveStop = async (stop: Stop) => {
    if (orderedStops.length <= 2) {
      setError('A trip route must maintain at least an origin and a destination.');
      setConfirmRemoveStopId(null);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const updated = removeStopById(orderedStops, stop.id);
      await onSaveRoute(updated, 'Stop Removed', `Removed "${stop.name}" from route.`);
      setConfirmRemoveStopId(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to remove stop.'));
    } finally {
      setSaving(false);
    }
  };

  const handleInlineLegModeChange = async (
    leg: RouteLeg,
    travelMode: TravelMode,
    legLabel: string
  ) => {
    setError(null);
    setUpdatingLegId(leg.id);
    try {
      await onUpdateLeg(leg, { travelMode }, legLabel);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update travel mode for this leg.'));
    } finally {
      setUpdatingLegId(null);
    }
  };

  const handleSaveLegDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLeg) return;
    setSaving(true);
    setError(null);
    try {
      await onUpdateLeg(
        editingLeg.leg,
        {
          estimatedMinutes: Math.max(0, Number(legMinutes) || 0),
          notes: legNotes.slice(0, SCHEMA_LIMITS.LEG_NOTES_MAX),
        },
        editingLeg.label
      );
      setEditingLeg(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update leg.'));
    } finally {
      setSaving(false);
    }
  };

  const fetchAiInsights = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setAiError('Please sign in with Google to use the AI Places & Food Guide.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const idToken = await currentUser.getIdToken();
      const legPayloads = [];
      for (let i = 0; i < orderedStops.length - 1; i++) {
        const from = orderedStops[i];
        const to = orderedStops[i + 1];
        const leg = legByPair.get(`${from.id}__${to.id}`);
        legPayloads.push({
          from: from.name,
          to: to.name,
          travelMode: leg?.travelMode || 'car',
        });
      }
      const res = await fetch('/api/gemini/stop-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tripName: trip.name,
          stops: orderedStops.map((s) => ({ name: s.name })),
          legs: legPayloads,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate stop insights.');
      }
      setStopGuides(Array.isArray(data.stopGuides) ? data.stopGuides : []);
      setLegEstimates(Array.isArray(data.legEstimates) ? data.legEstimates : []);
    } catch (err) {
      setAiError(formatUserFacingError(err, 'AI guide unavailable right now.'));
    } finally {
      setAiLoading(false);
    }
  };

  const formatDuration = (mins: number) => {
    if (!mins) return 'Transit';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h >= 24) {
      const d = Math.floor(h / 24);
      const remH = h % 24;
      return `${d}d ${remH}h`;
    }
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Multi-Stop Route Timeline</h2>
          <p className="text-sm text-slate-300 mt-0.5">
            Insert stops anywhere, reorder waypoints, and assign independent travel modes per leg.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void fetchAiInsights()}
            disabled={aiLoading || orderedStops.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 border border-white/15 text-white text-sm font-medium rounded-lg hover:bg-white/15 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-orange-400" />
            {aiLoading ? 'Generating Guide...' : 'AI Places & Food Guide'}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => openAddStopModal(orderedStops.length)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Append Stop
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-rose-950/75 border border-rose-400/30 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4"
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

      {/* Glowing Topological Route Schematic */}
      <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 overflow-x-auto shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <span className="text-xs font-semibold text-sky-300">
            Route Schematic ({orderedStops.length} stops · {Math.max(0, orderedStops.length - 1)} legs)
          </span>
          <span className="text-xs font-mono text-slate-300">
            {orderedStops.map((s) => s.name).join(' → ')}
          </span>
        </div>

        <div className="min-w-[640px] py-3">
          <div className="flex items-center justify-between relative">
            {orderedStops.map((stop, idx) => {
              const nextStop = orderedStops[idx + 1];
              const leg = nextStop ? legByPair.get(`${stop.id}__${nextStop.id}`) : undefined;
              const isEndpoint = idx === 0 || idx === orderedStops.length - 1;
              return (
                <React.Fragment key={stop.id}>
                  <div className="flex flex-col items-center text-center min-w-[96px] z-10">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-mono text-xs font-bold border-2 transition-shadow ${
                        isEndpoint
                          ? 'bg-orange-500 text-white border-orange-300 shadow-[0_0_20px_rgba(249,115,22,0.5)]'
                          : 'bg-sky-950/90 text-sky-200 border-sky-400/70 shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                      }`}
                    >
                      {idx + 1}
                    </div>
                    <div className="mt-2 text-xs font-bold text-white max-w-[110px] truncate">
                      {stop.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {formatDuration(stop.stayDurationMinutes)}
                    </div>
                  </div>

                  {nextStop && (
                    <div className="flex-1 flex flex-col items-center px-2 -mt-6">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200 bg-slate-950/75 border border-white/12 px-2.5 py-1 rounded-md mb-2 whitespace-nowrap">
                        <TravelModeIcon mode={leg?.travelMode || 'car'} className="w-3.5 h-3.5 text-orange-400" />
                        <span>{TRAVEL_MODE_LABELS[leg?.travelMode || 'car']}</span>
                      </div>
                      <div className="w-full h-0.5 bg-gradient-to-r from-orange-400/70 via-sky-400/80 to-emerald-400/70 relative">
                        <div className="absolute right-0 -top-1 w-2 h-2 border-t-2 border-r-2 border-sky-300 rotate-45" />
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {/* Vertical Multi-Stop Editor */}
      <div className="space-y-3">
        {orderedStops.map((stop, idx) => {
          const nextStop = orderedStops[idx + 1];
          const leg = nextStop ? legByPair.get(`${stop.id}__${nextStop.id}`) : undefined;
          const isConfirmingRemove = confirmRemoveStopId === stop.id;

          return (
            <React.Fragment key={stop.id}>
              {/* Stop Card */}
              <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 flex flex-col md:flex-row md:items-start justify-between gap-4 hover:border-sky-400/35 transition-colors">
                <div className="flex items-start gap-4">
                  <div className="w-9 h-9 rounded-lg bg-orange-500/20 border border-orange-400/40 text-orange-200 flex items-center justify-center font-mono text-sm font-bold shrink-0">
                    {idx + 1}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-bold text-white">{stop.name}</h3>
                      <span className="text-xs text-sky-300 font-medium">
                        {idx === 0
                          ? 'Origin'
                          : idx === orderedStops.length - 1
                            ? 'Final Destination'
                            : 'Intermediate Stop'}
                      </span>
                      <span className="text-xs font-mono text-slate-400 tabular-nums">
                        · Stay: {formatDuration(stop.stayDurationMinutes)}
                      </span>
                    </div>

                    {(stop.arrivalTime || stop.departureTime) && (
                      <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                        {stop.arrivalTime ? `Arr: ${stop.arrivalTime.replace('T', ' ')}` : ''}
                        {stop.arrivalTime && stop.departureTime ? '  |  ' : ''}
                        {stop.departureTime ? `Dep: ${stop.departureTime.replace('T', ' ')}` : ''}
                      </div>
                    )}

                    {stop.notes && (
                      <p className="mt-2 text-sm text-slate-300 leading-relaxed">{stop.notes}</p>
                    )}
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleMoveStop(idx, idx - 1)}
                      disabled={idx === 0 || reordering}
                      title="Move stop earlier"
                      aria-label={`Move ${stop.name} earlier`}
                      className="p-2 bg-white/5 border border-white/12 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMoveStop(idx, idx + 1)}
                      disabled={idx === orderedStops.length - 1 || reordering}
                      title="Move stop later"
                      aria-label={`Move ${stop.name} later`}
                      className="p-2 bg-white/5 border border-white/12 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditStopModal(stop)}
                      title="Edit stop"
                      aria-label={`Edit ${stop.name}`}
                      className="p-2 bg-white/5 border border-white/12 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {isConfirmingRemove ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleRemoveStop(stop)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setConfirmRemoveStopId(null)}
                          className="px-2 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveStopId(stop.id)}
                        disabled={orderedStops.length <= 2}
                        title="Remove stop"
                        aria-label={`Remove ${stop.name}`}
                        className="p-2 bg-white/5 border border-white/12 rounded-lg text-slate-300 hover:text-rose-400 hover:border-rose-400/30 disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Consecutive Leg Connector + Insert Between Control */}
              {nextStop && (
                <div className="ml-4 pl-6 border-l-2 border-dashed border-sky-400/40 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-medium text-slate-300">
                      {stop.name} → {nextStop.name}
                    </span>
                    {leg ? (
                      <>
                        <select
                          aria-label={`Travel mode from ${stop.name} to ${nextStop.name}`}
                          value={leg.travelMode}
                          disabled={!canEdit || updatingLegId === leg.id}
                          onChange={(e) =>
                            void handleInlineLegModeChange(
                              leg,
                              e.target.value as TravelMode,
                              `${stop.name} → ${nextStop.name}`
                            )
                          }
                          className="px-3 py-1.5 bg-slate-900/90 border border-white/15 rounded-lg text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-60"
                        >
                          {TRAVEL_MODES.map((m) => (
                            <option key={m} value={m} className="bg-slate-900 text-white">
                              {TRAVEL_MODE_LABELS[m]}
                            </option>
                          ))}
                        </select>
                        <span className="text-xs font-mono text-slate-400 tabular-nums">
                          {updatingLegId === leg.id ? 'Updating...' : formatDuration(leg.estimatedMinutes)}
                          {leg.notes ? ` · ${leg.notes}` : ''}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLeg({ leg, label: `${stop.name} → ${nextStop.name}` });
                              setLegMinutes(leg.estimatedMinutes);
                              setLegNotes(leg.notes);
                            }}
                            className="text-xs font-medium text-sky-300 hover:text-sky-200 underline cursor-pointer"
                          >
                            Edit leg notes
                          </button>
                        )}
                      </>
                    ) : null}
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openAddStopModal(idx + 1)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-200 bg-orange-500/15 border border-orange-400/30 rounded-lg hover:bg-orange-500/25 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Insert Stop Here
                    </button>
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* AI Concierge Suggestions Panel */}
      {aiError && (
        <div
          role="alert"
          className="bg-amber-950/75 border border-amber-400/30 text-amber-100 px-4 py-3 rounded-xl text-sm"
        >
          {aiError}
        </div>
      )}

      {(stopGuides.length > 0 || legEstimates.length > 0) && (
        <div className="bg-slate-900/70 backdrop-blur-xl border border-white/12 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-orange-400" />
              <h3 className="text-lg font-bold text-white">
                AI Route Concierge (Non-Financial Guide)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setStopGuides([]);
                setLegEstimates([]);
              }}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {stopGuides.map((guide, i) => (
              <div key={i} className="bg-slate-950/60 border border-white/10 rounded-xl p-4">
                <div className="flex items-center gap-1.5 font-bold text-white text-sm mb-2">
                  <MapPin className="w-4 h-4 text-orange-400" />
                  <span>{guide.stopName}</span>
                </div>
                <div className="text-xs text-slate-300 space-y-1.5">
                  <div>
                    <span className="font-semibold text-white">Places:</span>{' '}
                    {guide.placesToVisit?.join(', ')}
                  </div>
                  <div>
                    <span className="font-semibold text-white">Local Food:</span>{' '}
                    {guide.localFood?.join(', ')}
                  </div>
                  {guide.quickTip && (
                    <div className="text-slate-400 pt-1">{guide.quickTip}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {legEstimates.length > 0 && (
            <div className="border-t border-white/10 pt-4">
              <h4 className="text-xs font-semibold text-slate-400 mb-2">
                Suggested Transit Times
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {legEstimates.map((est, i) => (
                  <div key={i} className="text-xs bg-slate-950/60 border border-white/10 rounded-xl p-3">
                    <div className="font-semibold text-white">
                      {est.from} → {est.to} ({est.travelMode}) · {est.estimatedDuration}
                    </div>
                    <div className="text-slate-300 mt-1">{est.transitTip}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Stop Modal */}
      {(editingStop !== null || insertAtIndex !== null) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stop-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={stopDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="stop-modal-title" className="text-lg font-bold text-white">
                {editingStop ? `Edit Stop: ${editingStop.name}` : `Insert Stop #${(insertAtIndex ?? 0) + 1}`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingStop(null);
                  setInsertAtIndex(null);
                }}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStopFormSubmit} className="space-y-4">
              <div>
                <label htmlFor="stop-name-input" className="block text-xs font-semibold text-slate-300 mb-1">
                  Stop City / Waypoint Name
                </label>
                <input
                  id="stop-name-input"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.LOCATION_MAX}
                  placeholder="e.g., Ajmer"
                  value={stopName}
                  onChange={(e) => setStopName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="stop-arrival-input" className="block text-xs font-semibold text-slate-300 mb-1">
                    Planned Arrival
                  </label>
                  <input
                    id="stop-arrival-input"
                    type="datetime-local"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label htmlFor="stop-departure-input" className="block text-xs font-semibold text-slate-300 mb-1">
                    Planned Departure
                  </label>
                  <input
                    id="stop-departure-input"
                    type="datetime-local"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
                  />
                </div>
              </div>

              {insertAtIndex !== null && (
                <div>
                  <label htmlFor="stop-leg-mode-select" className="block text-xs font-semibold text-slate-300 mb-1">
                    Default Travel Mode for New Leg(s)
                  </label>
                  <select
                    id="stop-leg-mode-select"
                    value={newLegMode}
                    onChange={(e) => setNewLegMode(e.target.value as TravelMode)}
                    className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm"
                  >
                    {TRAVEL_MODES.map((m) => (
                      <option key={m} value={m} className="bg-slate-900 text-white">
                        {TRAVEL_MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="stop-duration-input" className="block text-xs font-semibold text-slate-300 mb-1">
                  Stay Duration (minutes, auto-calculated if dates set)
                </label>
                <input
                  id="stop-duration-input"
                  type="number"
                  min={0}
                  max={525600}
                  value={stayDurationMinutes}
                  onChange={(e) => setStayDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="stop-notes-input" className="block text-xs font-semibold text-slate-300 mb-1">
                  Stop Notes
                </label>
                <textarea
                  id="stop-notes-input"
                  rows={3}
                  maxLength={SCHEMA_LIMITS.STOP_NOTES_MAX}
                  placeholder="Check-in details, landmarks, meetup points..."
                  value={stopNotes}
                  onChange={(e) => setStopNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingStop(null);
                    setInsertAtIndex(null);
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Stop'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leg Notes Modal */}
      {editingLeg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leg-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={legDialogRef}
            className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="leg-modal-title" className="text-lg font-bold text-white">Leg Details: {editingLeg.label}</h2>
              <button
                type="button"
                onClick={() => setEditingLeg(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveLegDetails} className="space-y-4">
              <div>
                <label htmlFor="leg-minutes-input" className="block text-xs font-semibold text-slate-300 mb-1">
                  Estimated Transit Time (minutes)
                </label>
                <input
                  id="leg-minutes-input"
                  type="number"
                  min={0}
                  max={100000}
                  value={legMinutes}
                  onChange={(e) => setLegMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="leg-notes-input" className="block text-xs font-semibold text-slate-300 mb-1">
                  Transit Notes (Train #, Flight, Driver)
                </label>
                <textarea
                  id="leg-notes-input"
                  rows={2}
                  maxLength={SCHEMA_LIMITS.LEG_NOTES_MAX}
                  value={legNotes}
                  onChange={(e) => setLegNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingLeg(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold bg-orange-500 text-white rounded-lg hover:bg-orange-600 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Update Leg'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

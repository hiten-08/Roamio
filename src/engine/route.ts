import { RouteLeg, Stop, TravelMode } from '../types/tripsplit';

export interface ReconciledRoute {
  stops: Stop[];
  legsToKeep: RouteLeg[];
  legsToCreate: RouteLeg[];
  legIdsToDelete: string[];
  orderedLegs: RouteLeg[];
}

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  car: 'Car / Cab',
  bus: 'Bus',
  train: 'Train',
  flight: 'Flight',
  bike: 'Bike / Two-Wheeler',
  walking: 'Walking',
};

/**
 * Normalizes stop orders to 0..N-1.
 */
export function normalizeStopOrders(stops: Stop[]): Stop[] {
  return [...stops]
    .sort((a, b) => a.order - b.order)
    .map((stop, idx) => ({
      ...stop,
      order: idx,
    }));
}

/**
 * Inserts a new stop after `afterIndex` (-1 inserts at the beginning) and re-indexes orders.
 */
export function insertStopAt(stops: Stop[], index: number, newStop: Stop): Stop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  const clampedIndex = Math.max(0, Math.min(index, sorted.length));
  sorted.splice(clampedIndex, 0, newStop);
  return sorted.map((s, idx) => ({ ...s, order: idx }));
}

/**
 * Reorders a stop from `fromIndex` to `toIndex` and re-indexes orders.
 */
export function reorderStopsList(stops: Stop[], fromIndex: number, toIndex: number): Stop[] {
  const sorted = [...stops].sort((a, b) => a.order - b.order);
  if (
    fromIndex < 0 ||
    fromIndex >= sorted.length ||
    toIndex < 0 ||
    toIndex >= sorted.length ||
    fromIndex === toIndex
  ) {
    return sorted.map((s, idx) => ({ ...s, order: idx }));
  }
  const [moved] = sorted.splice(fromIndex, 1);
  sorted.splice(toIndex, 0, moved);
  return sorted.map((s, idx) => ({ ...s, order: idx }));
}

/**
 * Removes a stop by ID and re-indexes orders.
 */
export function removeStopById(stops: Stop[], stopId: string): Stop[] {
  return [...stops]
    .filter((s) => s.id !== stopId)
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => ({ ...s, order: idx }));
}

/**
 * Deterministic route leg reconciler (Section 4.3).
 * Preserves existing travel modes and notes whenever an exact consecutive (fromStopId, toStopId)
 * pair still exists after insertion, removal, or reordering. Never binds an old travel mode
 * to an unrelated stop pair.
 */
export function reconcileRouteLegs(
  tripId: string,
  orderedStops: Stop[],
  existingLegs: RouteLeg[],
  defaultMode: TravelMode = 'car',
  generateId: () => string = () =>
    `leg_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`
): ReconciledRoute {
  const stops = orderedStops.map((s, idx) => ({ ...s, order: idx }));
  const existingByPair = new Map<string, RouteLeg>();
  for (const leg of existingLegs) {
    existingByPair.set(`${leg.fromStopId}__${leg.toStopId}`, leg);
  }

  const legsToKeep: RouteLeg[] = [];
  const legsToCreate: RouteLeg[] = [];
  const orderedLegs: RouteLeg[] = [];
  const activeLegIds = new Set<string>();

  for (let i = 0; i < stops.length - 1; i++) {
    const fromStop = stops[i];
    const toStop = stops[i + 1];
    const pairKey = `${fromStop.id}__${toStop.id}`;
    const matched = existingByPair.get(pairKey);

    if (matched) {
      legsToKeep.push(matched);
      orderedLegs.push(matched);
      activeLegIds.add(matched.id);
    } else {
      const created: RouteLeg = {
        id: generateId(),
        tripId,
        fromStopId: fromStop.id,
        toStopId: toStop.id,
        travelMode: defaultMode,
        estimatedMinutes: 120,
        notes: '',
        version: 1,
      };
      legsToCreate.push(created);
      orderedLegs.push(created);
    }
  }

  const legIdsToDelete = existingLegs
    .filter((leg) => !activeLegIds.has(leg.id))
    .map((leg) => leg.id);

  return {
    stops,
    legsToKeep,
    legsToCreate,
    legIdsToDelete,
    orderedLegs,
  };
}

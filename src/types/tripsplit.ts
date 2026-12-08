export const SUPPORTED_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'SGD',
  'AED',
  'THB',
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export const EXPENSE_CATEGORIES = [
  'Stay',
  'Food',
  'Transport',
  'Activities',
  'Shopping',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const TRAVEL_MODES = [
  'car',
  'bus',
  'train',
  'flight',
  'bike',
  'walking',
] as const;

export type TravelMode = (typeof TRAVEL_MODES)[number];

export type TripStatus = 'active' | 'closed';
export type MemberRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'left';
export type SplitType = 'equal' | 'exact';
export type SettlementStatus = 'pending' | 'settled';

/**
 * Synchronized validation constants mirrored verbatim from firebase-blueprint.json
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  CODE_PATTERN: /^[A-Z0-9]+$/,
  TRIP_NAME_MAX: 120,
  LOCATION_MAX: 120,
  DISPLAY_NAME_MAX: 80,
  STOP_NOTES_MAX: 1000,
  LEG_NOTES_MAX: 500,
  EXPENSE_TITLE_MAX: 140,
  EXPENSE_NOTES_MAX: 500,
  MAX_AMOUNT_MINOR: 10_000_000_000,
  MAX_PARTICIPANTS: 50,
} as const;

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  status: TripStatus;
  joinCode: string;
  createdBy: string;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserTripRef {
  tripId: string;
  uid: string;
  role: MemberRole;
  membershipStatus: MemberStatus;
  tripName: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  tripStatus: TripStatus;
  joinedAt: string;
}

export interface Invitation {
  code: string;
  tripId: string;
  tripName: string;
  origin: string;
  destination: string;
  baseCurrency: CurrencyCode;
  createdBy: string;
  isActive: boolean;
  expiresAt: string;
  maxUses: number;
  useCount: number;
}

export interface TripMember {
  id: string;
  tripId: string;
  uid: string;
  displayName: string;
  avatarColor: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: string;
  leftAt: string;
  inviteCode: string;
}

export interface Stop {
  id: string;
  tripId: string;
  name: string;
  order: number;
  arrivalTime: string;
  departureTime: string;
  stayDurationMinutes: number;
  notes: string;
  updatedBy: string;
  version: number;
}

export interface RouteLeg {
  id: string;
  tripId: string;
  fromStopId: string;
  toStopId: string;
  travelMode: TravelMode;
  estimatedMinutes: number;
  notes: string;
  version: number;
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  currency: CurrencyCode;
  category: ExpenseCategory;
  expenseTimestamp: string;
  payerMemberId: string;
  splitType: SplitType;
  participantMemberIds: string[];
  sharesMinor: Record<string, number>;
  isFixedAdvance: boolean;
  overriddenMemberIds: string[];
  notes: string;
  createdBy: string;
  version: number;
}

export interface SettlementRecord {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: SettlementStatus;
  settledAt: string;
  markedBy: string;
}

export interface ActivityLog {
  id: string;
  tripId: string;
  actorUid: string;
  actorName: string;
  action: string;
  details: string;
  createdAt?: string | unknown;
}

export interface MemberBalance {
  memberId: string;
  displayName: string;
  avatarColor: string;
  role: MemberRole;
  status: MemberStatus;
  paidMinor: number;
  consumedMinor: number;
  netBalanceMinor: number;
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountMinor: number;
}

export interface SettlementPlan {
  transfers: SettlementTransfer[];
  algorithm: 'exact-backtracking' | 'greedy-large-group';
  isGuaranteedOptimal: boolean;
  rawTransactionCountBeforeSimplification: number;
}

export interface TripAnalytics {
  totalSpendMinor: number;
  averagePerActiveMemberMinor: number;
  expenseCount: number;
  categoryBreakdown: Array<{
    category: ExpenseCategory;
    amountMinor: number;
    percentage: number;
    count: number;
  }>;
  dayTrend: Array<{
    date: string;
    label: string;
    amountMinor: number;
    cumulativeMinor: number;
  }>;
  memberComparison: MemberBalance[];
  settlementPlan: SettlementPlan;
}

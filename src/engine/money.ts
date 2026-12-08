import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  Expense,
  ExpenseCategory,
  MemberBalance,
  SettlementPlan,
  SettlementTransfer,
  TripMember,
} from '../types/tripsplit';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; decimals: number; label: string }
> = {
  INR: { symbol: '₹', decimals: 2, label: 'Indian Rupee (INR)' },
  USD: { symbol: '$', decimals: 2, label: 'US Dollar (USD)' },
  EUR: { symbol: '€', decimals: 2, label: 'Euro (EUR)' },
  GBP: { symbol: '£', decimals: 2, label: 'British Pound (GBP)' },
  JPY: { symbol: '¥', decimals: 0, label: 'Japanese Yen (JPY)' },
  AUD: { symbol: 'A$', decimals: 2, label: 'Australian Dollar (AUD)' },
  CAD: { symbol: 'C$', decimals: 2, label: 'Canadian Dollar (CAD)' },
  SGD: { symbol: 'S$', decimals: 2, label: 'Singapore Dollar (SGD)' },
  AED: { symbol: 'AED ', decimals: 2, label: 'UAE Dirham (AED)' },
  THB: { symbol: '฿', decimals: 2, label: 'Thai Baht (THB)' },
};

/**
 * Converts a decimal currency amount (string or number) into exact integer minor units.
 * Avoids floating-point multiplication errors by parsing decimal digits explicitly.
 */
export function toMinorUnits(amount: string | number, currency: CurrencyCode): number {
  const decimals = CURRENCY_META[currency]?.decimals ?? 2;
  const raw =
    typeof amount === 'number'
      ? amount.toFixed(decimals)
      : amount.trim().replace(/,/g, '');
  if (!raw || !/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error('Invalid monetary amount format.');
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > decimals) {
    throw new Error(`Amount cannot have more than ${decimals} decimal places for ${currency}.`);
  }
  const paddedFrac = fracPart.padEnd(decimals, '0');
  const combined = BigInt(wholePart + paddedFrac);
  const value = Number(negative ? -combined : combined);
  if (!Number.isSafeInteger(value)) {
    throw new Error('Monetary amount exceeds safe integer precision.');
  }
  return value;
}

export function fromMinorUnitsToInput(amountMinor: number, currency: CurrencyCode): string {
  const decimals = CURRENCY_META[currency]?.decimals ?? 2;
  if (decimals === 0) return String(Math.round(amountMinor));
  const factor = Math.pow(10, decimals);
  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(decimals, '0');
  return `${amountMinor < 0 ? '-' : ''}${whole}.${frac}`;
}

export function formatMinorUnits(
  amountMinor: number,
  currency: CurrencyCode,
  options?: { showPlus?: boolean; compactDecimalsIfWhole?: boolean }
): string {
  const meta = CURRENCY_META[currency] ?? { symbol: `${currency} `, decimals: 2 };
  const factor = Math.pow(10, meta.decimals);
  const absMinor = Math.abs(Math.round(amountMinor));
  const whole = Math.floor(absMinor / factor);
  const frac = absMinor % factor;

  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const wholeStr = whole.toLocaleString(locale);
  const sign = amountMinor < 0 ? '-' : options?.showPlus && amountMinor > 0 ? '+' : '';

  if (meta.decimals === 0) {
    return `${sign}${meta.symbol}${wholeStr}`;
  }
  if (options?.compactDecimalsIfWhole && frac === 0) {
    return `${sign}${meta.symbol}${wholeStr}`;
  }
  const fracStr = String(frac).padStart(meta.decimals, '0');
  return `${sign}${meta.symbol}${wholeStr}.${fracStr}`;
}

/**
 * Participation eligibility rule (Section 5.1):
 * A member is eligible by default for an expense at `expenseTimestamp` when:
 *   joinedAt <= expenseTimestamp AND (leftAt is empty/null OR expenseTimestamp <= leftAt)
 * Timestamps are compared using epoch milliseconds (inclusive boundaries).
 */
export function isMemberEligibleForExpense(
  member: Pick<TripMember, 'joinedAt' | 'leftAt' | 'status'>,
  expenseTimestamp: string
): boolean {
  const expMs = Date.parse(expenseTimestamp);
  const joinMs = Date.parse(member.joinedAt);
  if (Number.isNaN(expMs) || Number.isNaN(joinMs)) {
    return false;
  }
  if (expMs < joinMs) {
    return false;
  }
  if (member.leftAt && member.leftAt.trim().length > 0) {
    const leftMs = Date.parse(member.leftAt);
    if (!Number.isNaN(leftMs) && expMs > leftMs) {
      return false;
    }
  }
  return true;
}

export function getEligibleMembers(
  members: TripMember[],
  expenseTimestamp: string
): TripMember[] {
  return members.filter((m) => isMemberEligibleForExpense(m, expenseTimestamp));
}

/**
 * Deterministic equal split using integer minor units (Section 5.2).
 * Remainder units (+1 minor unit) are assigned deterministically in sorted memberId order
 * so identical inputs always produce identical shares and the sum matches totalMinor exactly.
 */
export function calculateEqualSplitMinor(
  totalMinor: number,
  participantIds: string[]
): Record<string, number> {
  if (!Number.isInteger(totalMinor) || totalMinor <= 0) {
    throw new Error('Expense amount must be a positive integer in minor units.');
  }
  const uniqueIds = Array.from(new Set(participantIds)).filter(Boolean);
  if (uniqueIds.length === 0) {
    throw new Error('At least one participant is required to split an expense.');
  }
  const sortedIds = [...uniqueIds].sort((a, b) => a.localeCompare(b));
  const count = sortedIds.length;
  const baseShare = Math.floor(totalMinor / count);
  const remainder = totalMinor % count;

  const shares: Record<string, number> = {};
  for (let i = 0; i < count; i++) {
    shares[sortedIds[i]] = baseShare + (i < remainder ? 1 : 0);
  }
  return shares;
}

/**
 * Validates exact split shares (Section 5.2).
 * Every participant share must be a non-negative integer, and the sum must strictly equal totalMinor.
 */
export function validateExactSplitMinor(
  totalMinor: number,
  sharesMinor: Record<string, number>
): { valid: boolean; sumMinor: number; differenceMinor: number; error?: string } {
  if (!Number.isInteger(totalMinor) || totalMinor <= 0) {
    return {
      valid: false,
      sumMinor: 0,
      differenceMinor: totalMinor,
      error: 'Expense total must be greater than zero.',
    };
  }
  const entries = Object.entries(sharesMinor);
  if (entries.length === 0) {
    return {
      valid: false,
      sumMinor: 0,
      differenceMinor: totalMinor,
      error: 'At least one participant share is required.',
    };
  }

  let sumMinor = 0;
  for (const [, share] of entries) {
    if (!Number.isInteger(share) || share < 0) {
      return {
        valid: false,
        sumMinor: 0,
        differenceMinor: totalMinor,
        error: 'Each participant share must be a non-negative integer.',
      };
    }
    sumMinor += share;
  }

  const differenceMinor = totalMinor - sumMinor;
  if (differenceMinor !== 0) {
    return {
      valid: false,
      sumMinor,
      differenceMinor,
      error: 'Exact participant shares must add up to the exact expense total.',
    };
  }

  return { valid: true, sumMinor, differenceMinor: 0 };
}

/**
 * Computes each member's paid, consumed, and net balance (Section 5.3).
 * Net Balance = Paid - Consumed.
 * Positive => owed money (creditor). Negative => owes money (debtor).
 * Strictly enforces invariant: sum(netBalanceMinor) === 0 when all expenses are well-formed.
 */
export function computeMemberBalances(
  members: TripMember[],
  expenses: Expense[]
): MemberBalance[] {
  const paidMap = new Map<string, number>();
  const consumedMap = new Map<string, number>();

  for (const m of members) {
    paidMap.set(m.id, 0);
    consumedMap.set(m.id, 0);
  }

  for (const exp of expenses) {
    paidMap.set(exp.payerMemberId, (paidMap.get(exp.payerMemberId) ?? 0) + exp.amountMinor);

    for (const [memberId, shareMinor] of Object.entries(exp.sharesMinor)) {
      consumedMap.set(memberId, (consumedMap.get(memberId) ?? 0) + shareMinor);
    }
  }

  const balances: MemberBalance[] = members.map((m) => {
    const paidMinor = paidMap.get(m.id) ?? 0;
    const consumedMinor = consumedMap.get(m.id) ?? 0;
    return {
      memberId: m.id,
      displayName: m.displayName,
      avatarColor: m.avatarColor,
      role: m.role,
      status: m.status,
      paidMinor,
      consumedMinor,
      netBalanceMinor: paidMinor - consumedMinor,
    };
  });

  // Include any historical payer/participant not currently in members list (defensive)
  const knownIds = new Set(members.map((m) => m.id));
  for (const id of new Set([...paidMap.keys(), ...consumedMap.keys()])) {
    if (!knownIds.has(id)) {
      const paidMinor = paidMap.get(id) ?? 0;
      const consumedMinor = consumedMap.get(id) ?? 0;
      balances.push({
        memberId: id,
        displayName: 'Former Member',
        avatarColor: '#64748b',
        role: 'member',
        status: 'left',
        paidMinor,
        consumedMinor,
        netBalanceMinor: paidMinor - consumedMinor,
      });
    }
  }

  const totalNet = balances.reduce((acc, b) => acc + b.netBalanceMinor, 0);
  if (totalNet !== 0) {
    throw new Error(`Financial invariant violated: net balances sum to ${totalNet}, expected 0.`);
  }

  return balances;
}

/**
 * Deterministic minimum-transaction debt simplification (Section 5.4).
 * - Eliminates circular debts (A->B->C->A becomes 0 transactions).
 * - For groups with <= 12 non-zero balances, uses exact-pair pre-matching +
 *   optimal backtracking search to guarantee the minimum possible number of transactions.
 * - For larger groups (> 12 non-zero balances), uses an O(N log N) greedy fallback
 *   and sets `isGuaranteedOptimal: false` transparently.
 */
export function simplifyDebts(balances: MemberBalance[]): SettlementPlan {
  const nameMap = new Map(balances.map((b) => [b.memberId, b.displayName]));
  const nonZero = balances
    .filter((b) => b.netBalanceMinor !== 0)
    .map((b) => ({ memberId: b.memberId, net: b.netBalanceMinor }));

  const totalNet = nonZero.reduce((sum, x) => sum + x.net, 0);
  if (totalNet !== 0) {
    throw new Error(`Cannot settle unbalanced ledger: sum is ${totalNet}.`);
  }

  if (nonZero.length === 0) {
    return {
      transfers: [],
      algorithm: 'exact-backtracking',
      isGuaranteedOptimal: true,
      rawTransactionCountBeforeSimplification: 0,
    };
  }

  const rawTransactionCountBeforeSimplification = Math.max(0, nonZero.length - 1);
  const transfers: SettlementTransfer[] = [];

  // Fast-path: cancel exact opposite pairs (+X and -X), which is always provably optimal
  const remaining: Array<{ memberId: string; net: number }> = [];
  const usedIndices = new Set<number>();

  // Sort deterministically so results are reproducible across runs
  nonZero.sort((a, b) => b.net - a.net || a.memberId.localeCompare(b.memberId));

  for (let i = 0; i < nonZero.length; i++) {
    if (usedIndices.has(i)) continue;
    let matched = false;
    if (nonZero[i].net > 0) {
      for (let j = nonZero.length - 1; j > i; j--) {
        if (!usedIndices.has(j) && nonZero[i].net + nonZero[j].net === 0) {
          usedIndices.add(i);
          usedIndices.add(j);
          transfers.push({
            fromMemberId: nonZero[j].memberId,
            fromName: nameMap.get(nonZero[j].memberId) ?? nonZero[j].memberId,
            toMemberId: nonZero[i].memberId,
            toName: nameMap.get(nonZero[i].memberId) ?? nonZero[i].memberId,
            amountMinor: nonZero[i].net,
          });
          matched = true;
          break;
        }
      }
    }
    if (!matched) {
      remaining.push(nonZero[i]);
    }
  }

  if (remaining.length === 0) {
    return {
      transfers,
      algorithm: 'exact-backtracking',
      isGuaranteedOptimal: true,
      rawTransactionCountBeforeSimplification,
    };
  }

  // Exact backtracking solver for small groups (<= 12 remaining non-zero balances)
  if (remaining.length <= 12) {
    interface Edge {
      fromId: string;
      toId: string;
      amount: number;
    }

    const amounts = remaining.map((r) => r.net);
    const ids = remaining.map((r) => r.memberId);

    let bestEdges: Edge[] | null = null;

    function solve(startIdx: number, minPartnerIdx: number, currentEdges: Edge[]) {
      if (bestEdges !== null && currentEdges.length >= bestEdges.length) {
        return;
      }
      while (startIdx < amounts.length && amounts[startIdx] === 0) {
        startIdx++;
        minPartnerIdx = startIdx + 1;
      }
      if (startIdx === amounts.length) {
        bestEdges = [...currentEdges];
        return;
      }

      const curr = amounts[startIdx];
      const triedValues = new Set<number>();
      const searchStart = Math.max(startIdx + 1, minPartnerIdx);

      for (let i = searchStart; i < amounts.length; i++) {
        const target = amounts[i];
        if (target === 0) continue;
        if ((curr > 0 && target < 0) || (curr < 0 && target > 0)) {
          if (triedValues.has(target)) continue;
          triedValues.add(target);

          const transferAmt = Math.min(Math.abs(curr), Math.abs(target));
          if (curr > 0) {
            // startIdx is creditor, i is debtor
            amounts[startIdx] = curr - transferAmt;
            amounts[i] = target + transferAmt;
            currentEdges.push({ fromId: ids[i], toId: ids[startIdx], amount: transferAmt });
          } else {
            // startIdx is debtor, i is creditor
            amounts[startIdx] = curr + transferAmt;
            amounts[i] = target - transferAmt;
            currentEdges.push({ fromId: ids[startIdx], toId: ids[i], amount: transferAmt });
          }

          if (amounts[startIdx] === 0) {
            solve(startIdx + 1, startIdx + 2, currentEdges);
          } else {
            solve(startIdx, i + 1, currentEdges);
          }

          currentEdges.pop();
          amounts[startIdx] = curr;
          amounts[i] = target;

          // Pruning: exact cancellation is always optimal
          if (target + curr === 0) {
            break;
          }
        }
      }
    }

    solve(0, 1, []);

    if (bestEdges) {
      for (const e of bestEdges as Edge[]) {
        transfers.push({
          fromMemberId: e.fromId,
          fromName: nameMap.get(e.fromId) ?? e.fromId,
          toMemberId: e.toId,
          toName: nameMap.get(e.toId) ?? e.toId,
          amountMinor: e.amount,
        });
      }
    }

    transfers.sort(
      (a, b) =>
        b.amountMinor - a.amountMinor ||
        a.fromName.localeCompare(b.fromName) ||
        a.toName.localeCompare(b.toName)
    );

    return {
      transfers,
      algorithm: 'exact-backtracking',
      isGuaranteedOptimal: true,
      rawTransactionCountBeforeSimplification,
    };
  }

  // Greedy fallback for large groups (> 12 remaining non-zero balances)
  const debtors = remaining
    .filter((r) => r.net < 0)
    .map((r) => ({ memberId: r.memberId, amount: -r.net }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
  const creditors = remaining
    .filter((r) => r.net > 0)
    .map((r) => ({ memberId: r.memberId, amount: r.net }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  let dIdx = 0;
  let cIdx = 0;
  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];
    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (settleAmount > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        fromName: nameMap.get(debtor.memberId) ?? debtor.memberId,
        toMemberId: creditor.memberId,
        toName: nameMap.get(creditor.memberId) ?? creditor.memberId,
        amountMinor: settleAmount,
      });
    }

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;
    if (debtor.amount === 0) dIdx++;
    if (creditor.amount === 0) cIdx++;
  }

  return {
    transfers,
    algorithm: 'greedy-large-group',
    isGuaranteedOptimal: false,
    rawTransactionCountBeforeSimplification,
  };
}

/**
 * Computes complete trip analytics (Section 4.5 & Section 7) purely from persisted data.
 */
export function computeTripAnalytics(members: TripMember[], expenses: Expense[]) {
  const totalSpendMinor = expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const memberComparison = computeMemberBalances(members, expenses);
  const activeCount = Math.max(1, members.filter((m) => m.status === 'active').length || members.length);
  const averagePerActiveMemberMinor = Math.round(totalSpendMinor / activeCount);

  // Category-wise breakdown across all 6 required categories
  const categoryTotals = new Map<ExpenseCategory, { amountMinor: number; count: number }>();
  for (const cat of EXPENSE_CATEGORIES) {
    categoryTotals.set(cat, { amountMinor: 0, count: 0 });
  }
  for (const exp of expenses) {
    const cur = categoryTotals.get(exp.category) ?? { amountMinor: 0, count: 0 };
    categoryTotals.set(exp.category, {
      amountMinor: cur.amountMinor + exp.amountMinor,
      count: cur.count + 1,
    });
  }
  const categoryBreakdown = EXPENSE_CATEGORIES.map((category) => {
    const entry = categoryTotals.get(category)!;
    return {
      category,
      amountMinor: entry.amountMinor,
      percentage: totalSpendMinor > 0 ? Math.round((entry.amountMinor / totalSpendMinor) * 1000) / 10 : 0,
      count: entry.count,
    };
  });

  // Day-wise spending trend sorted chronologically
  const dayMap = new Map<string, number>();
  for (const exp of expenses) {
    const dateKey = exp.expenseTimestamp.slice(0, 10);
    dayMap.set(dateKey, (dayMap.get(dateKey) ?? 0) + exp.amountMinor);
  }
  const sortedDates = Array.from(dayMap.keys()).sort();
  let cumulativeMinor = 0;
  const dayTrend = sortedDates.map((date) => {
    const amountMinor = dayMap.get(date) ?? 0;
    cumulativeMinor += amountMinor;
    return {
      date,
      label: date,
      amountMinor,
      cumulativeMinor,
    };
  });

  const settlementPlan = simplifyDebts(memberComparison);

  return {
    totalSpendMinor,
    averagePerActiveMemberMinor,
    expenseCount: expenses.length,
    categoryBreakdown,
    dayTrend,
    memberComparison,
    settlementPlan,
  };
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  ShieldAlert,
  ShoppingBag,
  Tag,
  Ticket,
  Train,
  Utensils,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  EXPENSE_CATEGORIES,
  Expense,
  ExpenseCategory,
  SCHEMA_LIMITS,
  SplitType,
  TripMember,
} from '../types/tripsplit';
import {
  CURRENCY_META,
  calculateEqualSplitMinor,
  formatMinorUnits,
  fromMinorUnitsToInput,
  isMemberEligibleForExpense,
  toMinorUnits,
  validateExactSplitMinor,
} from '../engine/money';
import { formatUserFacingError } from '../lib/firebase';

interface ExpenseModalProps {
  currency: CurrencyCode;
  tripStartDate: string;
  members: TripMember[];
  isAdmin: boolean;
  initialExpense?: Expense | null;
  onClose: () => void;
  onSave: (
    payload: Omit<Expense, 'id' | 'tripId' | 'createdBy' | 'version'> & {
      id?: string;
      version?: number;
    }
  ) => Promise<void>;
}

function CategoryIcon({ category, className = 'w-3.5 h-3.5' }: { category: ExpenseCategory; className?: string }) {
  switch (category) {
    case 'Stay':
      return <BedDouble className={className} />;
    case 'Food':
      return <Utensils className={className} />;
    case 'Transport':
      return <Train className={className} />;
    case 'Activities':
      return <Ticket className={className} />;
    case 'Shopping':
      return <ShoppingBag className={className} />;
    case 'Other':
    default:
      return <Tag className={className} />;
  }
}

export function ExpenseModal({
  currency,
  tripStartDate,
  members,
  isAdmin,
  initialExpense,
  onClose,
  onSave,
}: ExpenseModalProps) {
  const [title, setTitle] = useState(initialExpense?.title || '');
  const [amountInput, setAmountInput] = useState(
    initialExpense ? fromMinorUnitsToInput(initialExpense.amountMinor, currency) : ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(initialExpense?.category || 'Food');
  const [expenseTimestamp, setExpenseTimestamp] = useState(
    initialExpense
      ? initialExpense.expenseTimestamp.slice(0, 16)
      : `${tripStartDate}T12:00`
  );
  const [payerMemberId, setPayerMemberId] = useState(
    initialExpense?.payerMemberId || members[0]?.id || ''
  );
  const [splitType, setSplitType] = useState<SplitType>(initialExpense?.splitType || 'equal');
  const [isFixedAdvance, setIsFixedAdvance] = useState(
    initialExpense?.isFixedAdvance ?? false
  );
  const [notes, setNotes] = useState(initialExpense?.notes || '');

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialExpense) return initialExpense.participantMemberIds;
    const initTs = `${tripStartDate}T12:00:00`;
    return members.filter((m) => isMemberEligibleForExpense(m, initTs)).map((m) => m.id);
  });

  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initialExpense) {
      for (const [id, minor] of Object.entries(initialExpense.sharesMinor)) {
        map[id] = fromMinorUnitsToInput(minor, currency);
      }
    }
    return map;
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const normalizedTs =
    expenseTimestamp.length === 16 ? `${expenseTimestamp}:00` : expenseTimestamp;

  const eligibilityMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const m of members) {
      map[m.id] = isMemberEligibleForExpense(m, normalizedTs);
    }
    return map;
  }, [members, normalizedTs]);

  useEffect(() => {
    if (initialExpense) return;
    const defaults = members
      .filter((m) => isMemberEligibleForExpense(m, normalizedTs))
      .map((m) => m.id);
    setSelectedIds(defaults);
  }, [normalizedTs, initialExpense, members]);

  const parsedTotalMinor = useMemo(() => {
    try {
      if (!amountInput.trim()) return 0;
      return toMinorUnits(amountInput, currency);
    } catch {
      return -1;
    }
  }, [amountInput, currency]);

  const equalPreviewShares = useMemo(() => {
    if (parsedTotalMinor <= 0 || selectedIds.length === 0) {
      return {};
    }
    try {
      return calculateEqualSplitMinor(parsedTotalMinor, selectedIds);
    } catch {
      return {};
    }
  }, [parsedTotalMinor, selectedIds]);

  const switchToExactSplit = () => {
    setSplitType('exact');
    if (parsedTotalMinor > 0 && selectedIds.length > 0) {
      setExactInputs((prev) => {
        const next = { ...prev };
        let hasAny = false;
        for (const id of selectedIds) {
          if (next[id] && next[id].trim() !== '') {
            hasAny = true;
            break;
          }
        }
        if (!hasAny) {
          for (const id of selectedIds) {
            const shareMinor = equalPreviewShares[id];
            if (shareMinor !== undefined) {
              next[id] = fromMinorUnitsToInput(shareMinor, currency);
            }
          }
        }
        return next;
      });
    }
  };

  const exactValidation = useMemo(() => {
    if (splitType !== 'exact' || parsedTotalMinor <= 0) {
      return { valid: false, sumMinor: 0, differenceMinor: parsedTotalMinor, error: '' };
    }
    const sharesMinor: Record<string, number> = {};
    for (const id of selectedIds) {
      try {
        const val = exactInputs[id]?.trim() || '0';
        sharesMinor[id] = toMinorUnits(val, currency);
      } catch {
        return {
          valid: false,
          sumMinor: 0,
          differenceMinor: parsedTotalMinor,
          error: 'Invalid decimal value in exact shares.',
        };
      }
    }
    return validateExactSplitMinor(parsedTotalMinor, sharesMinor);
  }, [splitType, parsedTotalMinor, selectedIds, exactInputs, currency]);

  const toggleParticipant = (member: TripMember) => {
    const eligible = eligibilityMap[member.id];
    if (!eligible && !isAdmin && !selectedIds.includes(member.id)) {
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(member.id) ? prev.filter((id) => id !== member.id) : [...prev, member.id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Expense title is required.');
      return;
    }
    if (parsedTotalMinor <= 0 || parsedTotalMinor > SCHEMA_LIMITS.MAX_AMOUNT_MINOR) {
      setError('Please enter a valid positive monetary amount.');
      return;
    }
    if (!payerMemberId) {
      setError('Please select who paid for this expense.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one participant for the split.');
      return;
    }

    const overriddenMemberIds = selectedIds.filter((id) => !eligibilityMap[id]);
    if (overriddenMemberIds.length > 0 && !isAdmin) {
      setError('Only a Trip Admin can override eligibility to include out-of-window members.');
      return;
    }

    let sharesMinor: Record<string, number> = {};
    if (splitType === 'equal') {
      sharesMinor = calculateEqualSplitMinor(parsedTotalMinor, selectedIds);
    } else {
      for (const id of selectedIds) {
        try {
          sharesMinor[id] = toMinorUnits(exactInputs[id]?.trim() || '0', currency);
        } catch {
          setError('Please enter valid decimal amounts for all selected members.');
          return;
        }
      }
      const check = validateExactSplitMinor(parsedTotalMinor, sharesMinor);
      if (!check.valid) {
        setError(check.error || 'Exact amounts must add up to the expense total.');
        return;
      }
    }

    setSaving(true);
    try {
      await onSave({
        ...(initialExpense ? { id: initialExpense.id, version: initialExpense.version } : {}),
        title: title.trim().slice(0, SCHEMA_LIMITS.EXPENSE_TITLE_MAX),
        amountMinor: parsedTotalMinor,
        currency,
        category,
        expenseTimestamp: normalizedTs,
        payerMemberId,
        splitType,
        participantMemberIds: selectedIds,
        sharesMinor,
        isFixedAdvance,
        overriddenMemberIds,
        notes: notes.slice(0, SCHEMA_LIMITS.EXPENSE_NOTES_MAX),
      });
      onClose();
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save expense.'));
    } finally {
      setSaving(false);
    }
  };

  const symbol = CURRENCY_META[currency]?.symbol ?? currency;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-slate-900/95 backdrop-blur-2xl border border-white/15 rounded-2xl max-w-xl w-full p-6 max-h-[92vh] overflow-y-auto shadow-2xl text-slate-100">
        <div className="flex items-center justify-between mb-5">
          <h2 id="expense-modal-title" className="text-xl font-bold text-white">
            {initialExpense ? 'Edit Expense' : 'Quick Expense Entry'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 bg-rose-950/70 border border-rose-400/30 text-rose-100 px-3.5 py-2.5 rounded-lg text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="expense-title-input" className="block text-xs font-semibold text-slate-300 mb-1">
                Expense Title
              </label>
              <input
                id="expense-title-input"
                type="text"
                required
                maxLength={SCHEMA_LIMITS.EXPENSE_TITLE_MAX}
                placeholder="e.g., Jaipur Hotel Booking"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label htmlFor="expense-amount-input" className="block text-xs font-semibold text-slate-300 mb-1">
                Amount ({symbol})
              </label>
              <input
                id="expense-amount-input"
                type="text"
                inputMode="decimal"
                required
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div>
            <span id="expense-category-label" className="block text-xs font-semibold text-slate-300 mb-1.5">
              Category
            </span>
            <div role="group" aria-labelledby="expense-category-label" className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {EXPENSE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    category === cat
                      ? 'bg-orange-500 text-white border-orange-400 shadow-md shadow-orange-500/20'
                      : 'bg-slate-950/60 text-slate-300 border-white/12 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <CategoryIcon category={cat} className="w-3.5 h-3.5 shrink-0" />
                  <span>{cat}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="expense-timestamp-input" className="block text-xs font-semibold text-slate-300 mb-1">
                Date & Time
              </label>
              <input
                id="expense-timestamp-input"
                type="datetime-local"
                required
                value={expenseTimestamp}
                onChange={(e) => setExpenseTimestamp(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white rounded-lg text-xs font-mono [color-scheme:dark]"
              />
            </div>
            <div>
              <label htmlFor="expense-payer-select" className="block text-xs font-semibold text-slate-300 mb-1">
                Paid By (One Payer)
              </label>
              <select
                id="expense-payer-select"
                value={payerMemberId}
                onChange={(e) => setPayerMemberId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950/80 border border-white/15 text-white rounded-lg text-sm"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id} className="bg-slate-900 text-white">
                    {m.displayName} {m.status === 'left' ? '(Left)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isFixedAdvance}
              onChange={(e) => setIsFixedAdvance(e.target.checked)}
              className="w-4 h-4 accent-orange-500 rounded"
            />
            <span>Fixed / advance booking cost (locked to explicitly selected members)</span>
          </label>

          {/* Split Type Toggle */}
          <div className="border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-300">
                Split Among Participants ({selectedIds.length} selected)
              </span>
              <div role="group" aria-label="Split calculation method" className="flex items-center gap-1 p-1 bg-slate-950/70 border border-white/10 rounded-lg">
                <button
                  type="button"
                  aria-pressed={splitType === 'equal'}
                  onClick={() => setSplitType('equal')}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    splitType === 'equal'
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Equal Split
                </button>
                <button
                  type="button"
                  aria-pressed={splitType === 'exact'}
                  onClick={switchToExactSplit}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    splitType === 'exact'
                      ? 'bg-orange-500 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Exact Amounts
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {members.map((m) => {
                const eligible = eligibilityMap[m.id];
                const checked = selectedIds.includes(m.id);
                const disabled = !eligible && !isAdmin && !checked;

                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-colors ${
                      checked
                        ? 'border-white/20 bg-white/8'
                        : 'border-white/8 bg-slate-950/40 opacity-70'
                    }`}
                  >
                    <label
                      className={`flex items-center gap-2.5 text-sm flex-1 min-w-0 ${
                        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleParticipant(m)}
                        className="w-4 h-4 accent-orange-500 rounded shrink-0"
                      />
                      <span
                        className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: m.avatarColor }}
                      >
                        {m.displayName.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <span className="font-medium text-white">{m.displayName}</span>
                        {m.id === payerMemberId && (
                          <span className="ml-2 text-xs text-sky-300">· Payer</span>
                        )}
                        {!eligible && (
                          <span className="ml-2 inline-flex items-center gap-1 text-xs text-amber-300">
                            <ShieldAlert className="w-3 h-3 shrink-0" />
                            {Date.parse(normalizedTs) < Date.parse(m.joinedAt)
                              ? `Joined ${m.joinedAt.slice(0, 10)}`
                              : `Left ${m.leftAt.slice(0, 10)}`}
                            {isAdmin ? ' (Admin override allowed)' : ' (Excluded)'}
                          </span>
                        )}
                      </div>
                    </label>

                    {checked && splitType === 'equal' && equalPreviewShares[m.id] !== undefined && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-emerald-300 shrink-0">
                        {formatMinorUnits(equalPreviewShares[m.id], currency)}
                      </span>
                    )}

                    {checked && splitType === 'exact' && (
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Exact amount for ${m.displayName}`}
                        placeholder="0.00"
                        value={exactInputs[m.id] ?? ''}
                        onChange={(e) =>
                          setExactInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        className="w-28 px-2.5 py-1 bg-slate-950/80 border border-white/15 text-white rounded text-xs font-mono tabular-nums text-right"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {parsedTotalMinor > 0 && (
              <div
                aria-live="polite"
                className="mt-3 px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums"
              >
                <span className="text-slate-300">
                  Total: <strong className="text-white">{formatMinorUnits(parsedTotalMinor, currency)}</strong>
                </span>
                {splitType === 'exact' ? (
                  <span className={exactValidation.valid ? 'text-emerald-300' : 'text-rose-300'}>
                    {exactValidation.valid
                      ? `Allocated: ${formatMinorUnits(exactValidation.sumMinor, currency)} (Exact match)`
                      : `Remaining: ${formatMinorUnits(exactValidation.differenceMinor, currency)}`}
                  </span>
                ) : (
                  <span className="text-emerald-300">
                    Exact minor-unit split across {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="expense-notes-input" className="block text-xs font-semibold text-slate-300 mb-1">
              Notes (Optional)
            </label>
            <input
              id="expense-notes-input"
              type="text"
              maxLength={SCHEMA_LIMITS.EXPENSE_NOTES_MAX}
              placeholder="Receipt note, vendor, or context..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950/70 border border-white/15 text-white placeholder:text-slate-500 rounded-lg text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold bg-orange-500 text-white rounded-lg hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : initialExpense ? 'Update Expense' : 'Add Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

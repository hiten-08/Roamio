import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  Edit3,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Tag,
  Ticket,
  Train,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  Expense,
  ExpenseCategory,
  Trip,
  TripMember,
} from '../types/tripsplit';
import { formatMinorUnits } from '../engine/money';
import { formatUserFacingError } from '../lib/firebase';

interface ExpensesTabProps {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  canEdit: boolean;
  isAdmin: boolean;
  actorUid: string;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expense: Expense) => Promise<void>;
}

function CategoryBadgeIcon({ category }: { category: ExpenseCategory }) {
  const cls = 'w-4 h-4 text-emerald-300';
  switch (category) {
    case 'Stay':
      return <BedDouble className={cls} />;
    case 'Food':
      return <Utensils className={cls} />;
    case 'Transport':
      return <Train className={cls} />;
    case 'Activities':
      return <Ticket className={cls} />;
    case 'Shopping':
      return <ShoppingBag className={cls} />;
    case 'Other':
    default:
      return <Tag className={cls} />;
  }
}

export function ExpensesTab({
  trip,
  members,
  expenses,
  canEdit,
  isAdmin,
  actorUid,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: ExpensesTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'All'>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.displayName])),
    [members]
  );

  const filtered = useMemo(() => {
    return expenses
      .filter((e) => {
        if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
        if (
          searchQuery.trim() &&
          !e.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
          !e.notes.toLowerCase().includes(searchQuery.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseTimestamp.localeCompare(a.expenseTimestamp));
  }, [expenses, categoryFilter, searchQuery]);

  const handleDelete = async (exp: Expense) => {
    setDeletingId(exp.id);
    setError(null);
    try {
      await onDeleteExpense(exp);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to delete expense.'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Shared Expense Ledger</h2>
          <p className="text-sm text-slate-300 mt-0.5">
            Every entry validates exact minor-unit totals and respects member join/leave windows.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={onAddExpense}
            className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        )}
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

      {/* Search & Category Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search expenses"
            placeholder="Search expenses..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-900/70 backdrop-blur border border-white/15 text-white placeholder:text-slate-400 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <div
          role="group"
          aria-label="Filter expenses by category"
          className="flex items-center gap-1 p-1 bg-slate-900/70 backdrop-blur border border-white/12 rounded-lg overflow-x-auto"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === 'All'}
            onClick={() => setCategoryFilter('All')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              categoryFilter === 'All'
                ? 'bg-orange-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            All ({expenses.length})
          </button>
          {EXPENSE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                categoryFilter === cat
                  ? 'bg-orange-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-10 text-center">
          <Receipt className="w-9 h-9 text-emerald-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">
            {expenses.length === 0 ? 'No expenses recorded yet' : 'No matching expenses'}
          </h3>
          <p className="text-sm text-slate-300 mb-5">
            {expenses.length === 0
              ? 'Log your first shared hotel, meal, or transit ticket to start live balance tracking.'
              : 'Try clearing the search query or switching category filters.'}
          </p>
          {canEdit && expenses.length === 0 && (
            <button
              type="button"
              onClick={onAddExpense}
              className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Log First Expense
            </button>
          )}
        </div>
      ) : (
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl overflow-hidden shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
          <div className="divide-y divide-white/10">
            {filtered.map((exp) => {
              const payerName = memberMap.get(exp.payerMemberId) || 'Member';
              const canModify =
                canEdit && (isAdmin || exp.createdBy === actorUid);
              const isConfirming = confirmDeleteId === exp.id;

              return (
                <div
                  key={exp.id}
                  className="p-5 hover:bg-white/[0.04] transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center shrink-0 mt-0.5">
                      <CategoryBadgeIcon category={exp.category} />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-semibold text-emerald-300">{exp.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {exp.expenseTimestamp.slice(0, 16).replace('T', ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {exp.splitType === 'equal' ? 'Equal split' : 'Exact split'}
                        </span>
                        {exp.isFixedAdvance && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-medium">Fixed / Advance</span>
                          </>
                        )}
                        {exp.overriddenMemberIds.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-orange-300 font-medium">
                              Admin override ({exp.overriddenMemberIds.length})
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-white">{exp.title}</h3>

                      <div className="text-xs text-slate-300">
                        Paid by <strong className="text-white">{payerName}</strong> · Split among{' '}
                        {exp.participantMemberIds
                          .map((id) => {
                            const name = memberMap.get(id) || id;
                            const share = exp.sharesMinor[id] ?? 0;
                            return `${name} (${formatMinorUnits(share, trip.baseCurrency, {
                              compactDecimalsIfWhole: true,
                            })})`;
                          })
                          .join(', ')}
                      </div>

                      {exp.notes && (
                        <p className="text-xs text-slate-400 pt-0.5">{exp.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-lg font-bold font-mono tabular-nums text-white">
                        {formatMinorUnits(exp.amountMinor, trip.baseCurrency)}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {exp.participantMemberIds.length} participant
                        {exp.participantMemberIds.length === 1 ? '' : 's'}
                      </div>
                    </div>

                    {canModify && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditExpense(exp)}
                          title="Edit expense"
                          aria-label={`Edit ${exp.title}`}
                          className="p-2 bg-white/5 border border-white/12 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {isConfirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDelete(exp)}
                              disabled={deletingId === exp.id}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === exp.id ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={deletingId === exp.id}
                              className="px-2 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(exp.id)}
                            title="Delete expense"
                            aria-label={`Delete ${exp.title}`}
                            className="p-2 bg-white/5 border border-white/12 rounded-lg text-slate-300 hover:text-rose-400 hover:border-rose-400/30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

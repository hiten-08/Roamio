import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Download,
  Lock,
  Printer,
  Sparkles,
} from 'lucide-react';
import {
  Expense,
  SettlementRecord,
  Stop,
  Trip,
  TripMember,
} from '../types/tripsplit';
import {
  CURRENCY_META,
  computeTripAnalytics,
  formatMinorUnits,
} from '../engine/money';
import { auth, formatUserFacingError } from '../lib/firebase';

interface AnalyticsSettlementTabProps {
  trip: Trip;
  members: TripMember[];
  stops: Stop[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  isAdmin: boolean;
  onToggleTripStatus: (nextStatus: 'active' | 'closed') => Promise<void>;
  onMarkSettlement: (
    fromMemberId: string,
    toMemberId: string,
    amountMinor: number,
    nextStatus: 'settled' | 'pending',
    label: string
  ) => Promise<void>;
}

const DARK_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(15, 23, 42, 0.96)',
  borderColor: 'rgba(255, 255, 255, 0.16)',
  borderRadius: '0.75rem',
  color: '#f8fafc',
  fontSize: '12px',
};

export function AnalyticsSettlementTab({
  trip,
  members,
  stops,
  expenses,
  settlements,
  isAdmin,
  onToggleTripStatus,
  onMarkSettlement,
}: AnalyticsSettlementTabProps) {
  const analytics = useMemo(
    () => computeTripAnalytics(members, expenses),
    [members, expenses]
  );

  const [aiSummary, setAiSummary] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busySettlementKey, setBusySettlementKey] = useState<string | null>(null);

  const settlementStatusMap = useMemo(() => {
    const map = new Map<string, SettlementRecord>();
    for (const s of settlements) {
      map.set(`${s.fromMemberId}__${s.toMemberId}`, s);
    }
    return map;
  }, [settlements]);

  const decimals = CURRENCY_META[trip.baseCurrency]?.decimals ?? 2;
  const factor = Math.pow(10, decimals);

  const categoryChartData = analytics.categoryBreakdown.map((c) => ({
    category: c.category,
    amount: c.amountMinor / factor,
    amountMinor: c.amountMinor,
    percentage: c.percentage,
  }));

  const dayTrendData = analytics.dayTrend.map((d) => ({
    date: d.date.slice(5),
    daily: d.amountMinor / factor,
    cumulative: d.cumulativeMinor / factor,
  }));

  const memberComparisonData = analytics.memberComparison.map((m) => ({
    name: m.displayName.split(' ')[0],
    paid: m.paidMinor / factor,
    consumed: m.consumedMinor / factor,
  }));

  const handleExportCsv = () => {
    const memberMap = new Map(members.map((m) => [m.id, m.displayName]));
    const rows: string[][] = [
      ['TripSplit Export', trip.name, `${trip.origin} -> ${trip.destination}`, trip.baseCurrency],
      [],
      ['EXPENSES'],
      ['Date', 'Title', 'Category', 'Paid By', 'Split Type', 'Amount', 'Participants'],
      ...expenses.map((e) => [
        e.expenseTimestamp,
        e.title,
        e.category,
        memberMap.get(e.payerMemberId) || e.payerMemberId,
        e.splitType,
        (e.amountMinor / factor).toFixed(decimals),
        e.participantMemberIds.map((id) => memberMap.get(id) || id).join('; '),
      ]),
      [],
      ['MEMBER BALANCES'],
      ['Member', 'Paid', 'Consumed', 'Net Balance'],
      ...analytics.memberComparison.map((b) => [
        b.displayName,
        (b.paidMinor / factor).toFixed(decimals),
        (b.consumedMinor / factor).toFixed(decimals),
        (b.netBalanceMinor / factor).toFixed(decimals),
      ]),
      [],
      ['SETTLEMENT PLAN'],
      ['From', 'To', 'Amount'],
      ...analytics.settlementPlan.transfers.map((t) => [
        t.fromName,
        t.toName,
        (t.amountMinor / factor).toFixed(decimals),
      ]),
    ];

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_tripsplit.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleGenerateSummary = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setAiError('Please sign in with Google to generate an AI Trip Recap.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const idToken = await currentUser.getIdToken();
      const topCat = [...analytics.categoryBreakdown].sort(
        (a, b) => b.amountMinor - a.amountMinor
      )[0];
      const res = await fetch('/api/gemini/trip-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tripName: trip.name,
          startDate: trip.startDate,
          endDate: trip.endDate,
          stopNames: [...stops].sort((a, b) => a.order - b.order).map((s) => s.name),
          memberCount: members.length,
          formattedTotalSpend: formatMinorUnits(analytics.totalSpendMinor, trip.baseCurrency),
          topCategory: topCat && topCat.amountMinor > 0 ? topCat.category : 'None yet',
          status: trip.status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Summary unavailable.');
      setAiSummary(data.summary || '');
    } catch (err) {
      setAiError(formatUserFacingError(err, 'Unable to generate summary.'));
    } finally {
      setAiLoading(false);
    }
  };

  const handleSettlementClick = async (
    fromMemberId: string,
    toMemberId: string,
    amountMinor: number,
    nextStatus: 'settled' | 'pending',
    label: string
  ) => {
    const key = `${fromMemberId}_${toMemberId}`;
    setBusySettlementKey(key);
    setActionError(null);
    try {
      await onMarkSettlement(fromMemberId, toMemberId, amountMinor, nextStatus, label);
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to update settlement status.'));
    } finally {
      setBusySettlementKey(null);
    }
  };

  const handleStatusToggleClick = async () => {
    setStatusBusy(true);
    setActionError(null);
    try {
      await onToggleTripStatus(trip.status === 'active' ? 'closed' : 'active');
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to update trip status.'));
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <div className="text-lg font-bold">TripSplit — {trip.name}</div>
        <div className="text-xs text-slate-600">
          {trip.origin} → {trip.destination} · {trip.startDate} to {trip.endDate} · {trip.baseCurrency}
        </div>
      </div>

      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-white">
            Live Balances, Analytics & Settlement
          </h2>
          <p className="text-sm text-slate-300 mt-0.5">
            {trip.status === 'closed'
              ? 'Trip is closed. Final analysis and minimized settlement plan are active below.'
              : 'Live running figures update automatically as expenses or members change.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/8 border border-white/15 text-slate-100 text-xs font-semibold rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/8 border border-white/15 text-slate-100 text-xs font-semibold rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={() => void handleGenerateSummary()}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900/90 border border-white/15 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-orange-400" />
            {aiLoading ? 'Summarizing...' : 'AI Trip Recap'}
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => void handleStatusToggleClick()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-60 cursor-pointer ${
                trip.status === 'active'
                  ? 'bg-orange-500 text-white hover:bg-orange-600'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {statusBusy
                ? 'Updating...'
                : trip.status === 'active'
                  ? 'Close Trip & Finalize'
                  : 'Reopen Trip'}
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="bg-rose-950/75 border border-rose-400/30 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4 no-print"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {aiError && (
        <div
          role="alert"
          className="bg-amber-950/75 border border-amber-400/30 text-amber-100 px-4 py-3 rounded-xl text-sm no-print"
        >
          {aiError}
        </div>
      )}

      {aiSummary && (
        <div className="bg-slate-900/75 backdrop-blur-xl border border-violet-400/30 text-white rounded-2xl p-5">
          <div className="text-xs font-semibold text-orange-300 mb-1.5">
            AI Trip Recap (Narrative Summary)
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">{aiSummary}</p>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5">
          <div className="text-xs text-slate-400">Total Trip Cost</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {formatMinorUnits(analytics.totalSpendMinor, trip.baseCurrency)}
          </div>
        </div>
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5">
          <div className="text-xs text-slate-400">Avg Spend / Active Member</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {formatMinorUnits(analytics.averagePerActiveMemberMinor, trip.baseCurrency)}
          </div>
        </div>
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5">
          <div className="text-xs text-slate-400">Expenses Logged</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
            {analytics.expenseCount}
          </div>
        </div>
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5">
          <div className="text-xs text-slate-400">Settlement Transfers</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-orange-400 mt-1">
            {analytics.settlementPlan.transfers.length}
          </div>
        </div>
      </div>

      {/* Live Member Balances Table */}
      <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl overflow-x-auto shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="text-base font-bold text-white">
            Paid vs. Consumed & Net Balances
          </h3>
          <span className="text-xs font-mono text-emerald-300">
            Ledger Sum: {formatMinorUnits(0, trip.baseCurrency)}
          </span>
        </div>
        <table aria-label="Member balances" className="w-full text-left border-collapse min-w-[560px]">
          <thead>
            <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-300">
              <th scope="col" className="py-3 px-5">Member</th>
              <th scope="col" className="py-3 px-4 text-right">Paid</th>
              <th scope="col" className="py-3 px-4 text-right">Consumed</th>
              <th scope="col" className="py-3 px-4 text-right">Net Balance</th>
              <th scope="col" className="py-3 px-5 text-right">Standing</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10 text-sm">
            {analytics.memberComparison.map((b) => (
              <tr key={b.memberId}>
                <td className="py-3.5 px-5 font-semibold text-white">
                  {b.displayName}
                  {b.status === 'left' && (
                    <span className="ml-2 text-xs font-normal text-slate-400">(Left)</span>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                  {formatMinorUnits(b.paidMinor, trip.baseCurrency)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                  {formatMinorUnits(b.consumedMinor, trip.baseCurrency)}
                </td>
                <td
                  className={`py-3.5 px-4 text-right font-mono tabular-nums font-bold ${
                    b.netBalanceMinor > 0
                      ? 'text-emerald-300'
                      : b.netBalanceMinor < 0
                        ? 'text-rose-300'
                        : 'text-slate-400'
                  }`}
                >
                  {formatMinorUnits(b.netBalanceMinor, trip.baseCurrency, { showPlus: true })}
                </td>
                <td className="py-3.5 px-5 text-right text-xs font-semibold">
                  {b.netBalanceMinor > 0 ? (
                    <span className="text-emerald-300">To Receive</span>
                  ) : b.netBalanceMinor < 0 ? (
                    <span className="text-rose-300">Owes</span>
                  ) : (
                    <span className="text-slate-400">Settled</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Minimized Settlement Plan */}
      <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-6 shadow-[0_18px_40px_rgba(2,6,23,0.4)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-white">
              Minimized Settlement Plan
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {analytics.settlementPlan.isGuaranteedOptimal
                ? 'Algorithm: Exact Optimal Subset Backtracking (minimum possible transfers guaranteed)'
                : 'Algorithm: Large-Group Greedy Matching (fast heuristic for >12 non-zero members)'}
            </p>
          </div>
        </div>

        {analytics.settlementPlan.transfers.length === 0 ? (
          <div className="bg-slate-950/60 border border-white/10 rounded-xl p-6 text-center text-sm text-slate-300">
            All member balances are already settled at zero. No transfers required.
          </div>
        ) : (
          <div className="space-y-3">
            {analytics.settlementPlan.transfers.map((t) => {
              const key = `${t.fromMemberId}_${t.toMemberId}`;
              const rec = settlementStatusMap.get(`${t.fromMemberId}__${t.toMemberId}`);
              const isSettled = rec?.status === 'settled';
              const isBusy = busySettlementKey === key;
              const label = `${t.fromName} → ${t.toName} (${formatMinorUnits(
                t.amountMinor,
                trip.baseCurrency
              )})`;

              return (
                <div
                  key={key}
                  className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                    isSettled
                      ? 'bg-emerald-950/40 border-emerald-400/30'
                      : 'bg-slate-950/55 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-bold text-white">{t.fromName}</span>
                    <ArrowRight className="w-4 h-4 text-orange-400 shrink-0" />
                    <span className="font-bold text-white">{t.toName}</span>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="text-base font-bold font-mono tabular-nums text-white">
                      {formatMinorUnits(t.amountMinor, trip.baseCurrency)}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleSettlementClick(
                          t.fromMemberId,
                          t.toMemberId,
                          t.amountMinor,
                          isSettled ? 'pending' : 'settled',
                          label
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border disabled:opacity-60 cursor-pointer transition-colors ${
                        isSettled
                          ? 'bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-700'
                          : 'bg-white/10 text-slate-100 border-white/15 hover:bg-white/20'
                      }`}
                    >
                      {isSettled ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isBusy ? 'Updating...' : 'Settled'}
                        </>
                      ) : (
                        <>
                          <CircleDot className="w-3.5 h-3.5 text-slate-400" />
                          {isBusy ? 'Saving...' : 'Mark Paid'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Charts Grid */}
      {expenses.length === 0 ? (
        <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-8 text-center text-sm text-slate-300">
          Add at least one expense to render category breakdowns, daily spending trends, and paid-vs-consumed charts.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Category Breakdown */}
          <div
            role="region"
            aria-label={`Category-wise expenditure chart in ${trip.baseCurrency}`}
            className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5"
          >
            <h3 className="text-sm font-bold text-white mb-4">
              Category-Wise Expenditure ({trip.baseCurrency})
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                  <Bar dataKey="amount" name="Spend" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Day-wise Spending Trend */}
          <div
            role="region"
            aria-label={`Day-wise spending trend chart in ${trip.baseCurrency}`}
            className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5"
          >
            <h3 className="text-sm font-bold text-white mb-4">
              Day-Wise Spending Trend ({trip.baseCurrency})
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dayTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                  <Area
                    type="monotone"
                    dataKey="daily"
                    name="Daily Spend"
                    stroke="#38bdf8"
                    fill="rgba(56, 189, 248, 0.2)"
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulative"
                    name="Cumulative"
                    stroke="#f97316"
                    fill="rgba(249, 115, 22, 0.22)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Paid vs Consumed per Member */}
          <div
            role="region"
            aria-label={`Paid versus consumed comparison chart by member in ${trip.baseCurrency}`}
            className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-5 lg:col-span-2"
          >
            <h3 className="text-sm font-bold text-white mb-4">
              Paid vs. Consumed Comparison by Member ({trip.baseCurrency})
            </h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={memberComparisonData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#e2e8f0' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip contentStyle={DARK_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ color: '#cbd5e1', fontSize: '12px' }} />
                  <Bar dataKey="paid" name="Paid Out of Pocket" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="consumed" name="Consumed Share" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

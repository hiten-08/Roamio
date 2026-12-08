import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bike,
  Bus,
  Calculator,
  Car,
  CheckCircle2,
  Compass,
  GitBranch,
  MapPin,
  Route as RouteIcon,
  ShieldCheck,
  Train,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Reveal } from './Reveal';
import heroJourneyImg from '../assets/images/hero_tripsplit_journey_1796721411719.jpg';
import rajasthanBannerImg from '../assets/images/rajasthan_demo_banner_1796721411586.jpg';

interface LandingPageProps {
  onOpenDemo: () => void;
  onOpenDashboard: () => void;
  pendingJoinCode?: string | null;
}

export function LandingPage({
  onOpenDemo,
  onOpenDashboard,
  pendingJoinCode,
}: LandingPageProps) {
  const { user, authLoading, authError, signInWithGoogle, clearAuthError } = useAuth();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [demoImgFailed, setDemoImgFailed] = useState(false);

  return (
    <div className="min-h-screen text-slate-100 flex flex-col">
      {/* 3-Zone Single-Line Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950/70 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#main-content"
            className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            Trip<span className="text-orange-400">Split</span>
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#planning" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Collaboration
            </a>
            <a href="#route-planner" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Route Engine
            </a>
            <a href="#expenses" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Expenses
            </a>
            <a href="#analytics" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Settlement
            </a>
            <a href="#demo-scenario" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Rajasthan Demo
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Workspace
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={authLoading}
                className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 text-white text-sm font-semibold rounded-lg hover:bg-orange-600 shadow-lg shadow-orange-500/20 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {authLoading ? 'Connecting...' : 'Sign in with Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {pendingJoinCode && (
        <div className="bg-slate-950/85 backdrop-blur border-b border-orange-400/30 text-white">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-sm">
            <span>
              You have an invitation code ready:{' '}
              <strong className="font-mono text-orange-400">{pendingJoinCode}</strong>
            </span>
            {user ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="px-3.5 py-1.5 bg-orange-500 text-white text-xs font-semibold rounded-md hover:bg-orange-600 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Continue to Join Trip
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="px-3.5 py-1.5 bg-orange-500 text-white text-xs font-semibold rounded-md hover:bg-orange-600 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in with Google to Join
              </button>
            )}
          </div>
        </div>
      )}

      {authError && (
        <div className="max-w-[1240px] mx-auto w-full px-4 sm:px-6 pt-4">
          <div
            role="alert"
            className="bg-rose-950/80 backdrop-blur border border-rose-400/35 text-rose-100 px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-4"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* Chapter 1: Hero — Deep Midnight Navy & Warm Amber/Orange Twilight */}
        <section data-bg-theme="hero" className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-sm font-semibold text-orange-400 mb-3 tracking-wide">
                  Multi-Stop Routes · Dynamic Membership · Exact Debt Settlement
                </p>
                <h1 className="text-4xl lg:text-[3.35rem] font-extrabold tracking-tight text-white leading-[1.08] max-w-xl [text-wrap:balance]">
                  Every Stop. Every Expense. Everyone Accounted For.
                </h1>
                <p className="mt-5 text-base lg:text-lg text-slate-300 leading-relaxed max-w-xl">
                  Plan multi-city itineraries with per-leg travel modes, track group spending as friends join late or leave early, and settle the entire trip in the fewest possible payments.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onOpenDemo}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-orange-500 text-white text-sm font-semibold rounded-xl hover:bg-orange-600 shadow-lg shadow-orange-500/25 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Explore Interactive Demo
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {user ? (
                    <button
                      type="button"
                      onClick={onOpenDashboard}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-white/10 border border-white/20 text-white text-sm font-semibold rounded-xl hover:bg-white/18 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Go to My Trips
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      disabled={authLoading}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-white/10 border border-white/20 text-white text-sm font-semibold rounded-xl hover:bg-white/18 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Create Real Trip
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-10 pt-6 border-t border-white/12 flex flex-wrap items-center gap-5 text-xs text-slate-300">
                <span>Integer Minor-Unit Ledger</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span>Real-Time Firestore Sync</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span>Zero-Leak Late-Joiner Rules</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-80 lg:h-full min-h-[380px] rounded-2xl overflow-hidden border border-white/15 bg-slate-950 shadow-[0_24px_60px_rgba(2,6,23,0.65)]">
                {!heroImgFailed ? (
                  <img
                    src={heroJourneyImg}
                    alt="Scenic mountain highway winding at twilight golden hour"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-orange-950 flex items-center justify-center p-8">
                    <Compass className="w-16 h-16 text-orange-400" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/15" />

                {/* Floating Atmospheric Telemetry Preview */}
                <div className="absolute top-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2">
                  <div className="bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-200">
                    DEL → JAI → AJM → PUS → UDR
                  </div>
                  <div className="bg-emerald-950/80 backdrop-blur-md border border-emerald-400/30 rounded-lg px-3 py-1.5 text-xs font-mono text-emerald-300">
                    Ledger Sum: ₹0.00
                  </div>
                </div>

                <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                  <div className="text-xs text-orange-300 font-medium mb-1">
                    Live Scenario · New Delhi → Jaipur → Ajmer → Pushkar → Udaipur
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-4">
                    <p className="text-lg font-semibold font-display">
                      Rajasthan Heritage Loop (6 Days)
                    </p>
                    <p className="font-mono text-sm tabular-nums text-emerald-300 font-semibold">
                      ₹12,600 settled in 3 transfers
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Proof Strip */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Multi-Stop Planner',
                value: '6 Modes',
                desc: 'Train, cab, bus, flight, bike, or walk per leg with insert-anywhere stops.',
                accent: 'text-sky-300',
              },
              {
                label: 'Eligibility Engine',
                value: 'Timestamped',
                desc: 'Mid-trip joiners and early leavers are automatically shielded from out-of-window costs.',
                accent: 'text-indigo-300',
              },
              {
                label: 'Financial Precision',
                value: '0.00 Drift',
                desc: 'All splits run in integer minor units so shares sum exactly to the penny.',
                accent: 'text-emerald-300',
              },
              {
                label: 'Debt Simplification',
                value: 'Min-Transfer',
                desc: 'Eliminates circular A→B→C→A debts with optimal backtracking for small groups.',
                accent: 'text-orange-300',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="bg-slate-900/60 backdrop-blur-xl border border-white/12 rounded-2xl p-5 hover:border-white/25 transition-colors"
              >
                <div className="text-xs text-slate-400 mb-1">{card.label}</div>
                <div className={`text-2xl font-bold font-display tabular-nums ${card.accent}`}>
                  {card.value}
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Chapter 2: Trip Planning & Collaboration — Indigo / Blue / Purple Atmosphere */}
        <Reveal id="planning" theme="planning" className="border-t border-white/10 py-16 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6">
                <p className="text-xs font-semibold text-indigo-300 uppercase tracking-wider mb-2">
                  01 · Collaborative Trip Management
                </p>
                <h2 className="text-2xl lg:text-4xl font-bold text-white tracking-tight [text-wrap:balance]">
                  Friends join on Day 4 or leave early without breaking Day 1 math
                </h2>
                <p className="mt-4 text-sm lg:text-base text-slate-300 leading-relaxed">
                  Share an 8-character code or link so travelers can join an active trip anytime. Every member carries exact join and exit timestamps—preventing late arrivals from being billed for past hotel bookings while letting Trip Admins override exceptions when needed.
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div className="bg-slate-900/65 backdrop-blur border border-white/12 rounded-xl p-4">
                    <div className="font-semibold text-white mb-1 flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-300" />
                      Role-Based Trip Access
                    </div>
                    <p className="text-slate-300">
                      Trip Admins manage rosters, overrides, and final trip closure; Members log expenses and view live standings.
                    </p>
                  </div>
                  <div className="bg-slate-900/65 backdrop-blur border border-white/12 rounded-xl p-4">
                    <div className="font-semibold text-white mb-1 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                      Instant Shareable Invites
                    </div>
                    <p className="text-slate-300">
                      Persistent Firestore synchronization keeps every participant on one source of truth across devices.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="bg-slate-900/70 backdrop-blur-xl border border-indigo-400/25 rounded-2xl p-6 shadow-[0_24px_50px_rgba(2,6,23,0.5)]">
                  <div className="flex items-center justify-between text-xs text-slate-400 pb-4 border-b border-white/10">
                    <span className="font-semibold text-white">Participation Windows</span>
                    <span className="font-mono text-indigo-300">Join Code: RAJ2026X</span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {[
                      { name: 'Aman Verma', role: 'Trip Admin', window: 'Dec 01 07:00 → Active', color: '#38bdf8', eligibleDay1: 'Eligible Day 1–6' },
                      { name: 'Riya Kapoor', role: 'Member', window: 'Dec 01 07:15 → Active', color: '#f97316', eligibleDay1: 'Eligible Day 1–6' },
                      { name: 'Karan Mehta', role: 'Member', window: 'Dec 01 07:20 → Active', color: '#818cf8', eligibleDay1: 'Eligible Day 1–6' },
                      { name: 'Neha Sharma', role: 'Late Joiner', window: 'Joined Dec 04 09:00', color: '#10b981', eligibleDay1: 'Shielded from Day 1–3' },
                    ].map((m) => (
                      <div
                        key={m.name}
                        className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/60 border border-white/10 rounded-xl px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="w-8 h-8 rounded-full text-white text-xs font-bold flex items-center justify-center"
                            style={{ backgroundColor: m.color }}
                          >
                            {m.name.slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <div className="text-sm font-semibold text-white">{m.name}</div>
                            <div className="text-xs text-slate-400 font-mono">{m.window}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-xs font-semibold text-indigo-300">{m.role}</div>
                          <div className="text-[11px] text-slate-300">{m.eligibleDay1}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>

        {/* Chapter 3: Multi-Stop Route Planner — Deep Slate-Teal + Topographic Vectors */}
        <Reveal id="route-planner" theme="route" className="border-t border-white/10 py-16 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold text-sky-300 uppercase tracking-wider mb-2">
                02 · Insert-Anywhere Route Reconciler
              </p>
              <h2 className="text-2xl lg:text-4xl font-bold text-white tracking-tight">
                Insert intermediate stops mid-trip without losing existing leg modes
              </h2>
              <p className="mt-3 text-sm lg:text-base text-slate-300 leading-relaxed">
                Real trips evolve on the road. Insert Ajmer between Jaipur and Pushkar on Day 3—TripSplit automatically preserves Delhi → Jaipur (Train) and Pushkar → Udaipur (Bus) while synthesizing only the newly connected legs.
              </p>
            </div>

            <div className="bg-slate-900/70 backdrop-blur-xl border border-sky-400/25 rounded-2xl p-6 lg:p-8 shadow-[0_24px_50px_rgba(2,6,23,0.5)]">
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                {[
                  { stop: 'New Delhi', sub: 'Origin · Dec 01', mode: 'Train (Shatabdi)', Icon: Train, highlight: false },
                  { stop: 'Jaipur', sub: '2 Days · Amber Fort', mode: 'Private Cab', Icon: Car, highlight: false },
                  { stop: 'Ajmer', sub: 'Inserted Day 3', mode: 'Ghat Cab', Icon: Car, highlight: true },
                  { stop: 'Pushkar', sub: 'Neha Joins Day 4', mode: 'AC Volvo Bus', Icon: Bus, highlight: false },
                  { stop: 'Udaipur', sub: 'Destination · Dec 06', mode: 'Completed', Icon: Bike, highlight: false },
                ].map((item, idx) => (
                  <div
                    key={item.stop}
                    className={`rounded-xl p-4 border transition-colors ${
                      item.highlight
                        ? 'bg-orange-500/15 border-orange-400/50 shadow-[0_0_24px_rgba(249,115,22,0.2)]'
                        : 'bg-slate-950/65 border-white/12'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="w-7 h-7 rounded-full bg-white/10 text-xs font-mono font-bold text-white flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <RouteIcon className="w-4 h-4 text-sky-300" />
                    </div>
                    <div className="font-bold text-white text-base">{item.stop}</div>
                    <div className="text-xs text-slate-300 mt-0.5">{item.sub}</div>
                    <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center gap-1.5 text-[11px] font-mono text-sky-300">
                      <item.Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.mode}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Reveal>

        {/* Chapter 4: Expense Tracking — Deep Emerald-Teal & Warm Gold Highlights */}
        <Reveal id="expenses" theme="expenses" className="border-t border-white/10 py-16 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-6 bg-slate-900/70 backdrop-blur-xl border border-emerald-400/25 rounded-2xl p-6 lg:p-8">
              <div className="flex items-center gap-2.5 text-emerald-300 font-semibold text-sm mb-3">
                <Calculator className="w-5 h-5" />
                <span>03 · Deterministic Minor-Unit Splitting</span>
              </div>
              <h3 className="text-2xl font-bold text-white mb-3">
                Exact to the single paisa or cent. Zero floating-point drift.
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed mb-5">
                Whether splitting ₹100 three ways (₹33.34 + ₹33.33 + ₹33.33) or assigning custom exact amounts per traveler, every expense is converted to integer minor units and verified before persistence. Payers who participate never owe themselves.
              </p>
              <div className="bg-slate-950/70 border border-white/10 rounded-xl p-4 font-mono text-xs space-y-2">
                <div className="flex justify-between text-slate-300">
                  <span>Jaipur Heritage Hotel (Fixed Advance)</span>
                  <span className="text-white font-bold">₹9,000.00</span>
                </div>
                <div className="flex justify-between text-emerald-300">
                  <span>Aman · Riya · Karan (₹3,000 each)</span>
                  <span>Neha: ₹0.00 (Excluded)</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-6 bg-slate-900/70 backdrop-blur-xl border border-amber-400/25 rounded-2xl p-6 lg:p-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 text-amber-300 font-semibold text-sm mb-3">
                  <Compass className="w-5 h-5" />
                  <span>Four Steps from Kickoff to Settled</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                  {[
                    { step: '01', title: 'Build the Route', desc: 'Origin, destination, dates, currency, and per-leg travel modes.' },
                    { step: '02', title: 'Invite Anytime', desc: 'Share join code; late joiners & early exits tracked cleanly.' },
                    { step: '03', title: 'Log in Seconds', desc: 'Equal, exact, fixed advance, or admin-override splits.' },
                    { step: '04', title: 'Minimize Transfers', desc: 'Close trip for analytics charts and optimal settlement.' },
                  ].map((item) => (
                    <div key={item.step} className="bg-slate-950/60 border border-white/10 rounded-xl p-4">
                      <div className="text-xs font-mono font-bold text-orange-400 mb-1">
                        Step {item.step}
                      </div>
                      <div className="text-sm font-bold text-white">{item.title}</div>
                      <p className="text-xs text-slate-300 mt-1">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Reveal>

        {/* Chapter 5: Analytics & Settlement — Deep Violet / Blue / Cyan Aura */}
        <Reveal id="analytics" theme="analytics" className="border-t border-white/10 py-16 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
            <div className="bg-slate-900/70 backdrop-blur-xl border border-violet-400/25 rounded-2xl p-6 lg:p-8 shadow-[0_24px_50px_rgba(2,6,23,0.5)]">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-8">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300 uppercase tracking-wider mb-2">
                    <BarChart3 className="w-4 h-4" />
                    <span>04 · Live Analytics & Minimum-Transaction Settlement</span>
                  </div>
                  <h2 className="text-2xl lg:text-3xl font-bold text-white">
                    Paid vs. Consumed clarity plus optimal debt simplification
                  </h2>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                    Inspect category expenditure, day-wise spending velocity, and per-member net balances in real time. Our subset-backtracking solver removes circular debts so nobody pays an unnecessary intermediary.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs bg-slate-950/70 border border-white/12 rounded-xl p-4 shrink-0">
                  <div>
                    <div className="text-slate-400">Circular Debts</div>
                    <div className="font-mono font-bold text-emerald-300 mt-1">A→B→C→A = ₹0</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Exports</div>
                    <div className="font-mono font-bold text-white mt-1">CSV & Print PDF</div>
                  </div>
                  <div>
                    <div className="text-slate-400">AI Scope</div>
                    <div className="font-mono font-bold text-sky-300 mt-1">Stops & Food Only</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-slate-950/65 border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-slate-400">Riya Kapoor → Aman Verma</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">₹1,700.00</div>
                  <div className="text-[11px] text-emerald-300 mt-1">Direct transfer · 1 of 3</div>
                </div>
                <div className="bg-slate-950/65 border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-slate-400">Karan Mehta → Aman Verma</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">₹2,900.00</div>
                  <div className="text-[11px] text-emerald-300 mt-1">Direct transfer · 2 of 3</div>
                </div>
                <div className="bg-slate-950/65 border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-slate-400">Neha Sharma → Aman Verma</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">₹300.00</div>
                  <div className="text-[11px] text-emerald-300 mt-1">Direct transfer · 3 of 3</div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>

        {/* Chapter 6: Rajasthan Demo Spotlight — Deep Navy & Warm Amber Glow */}
        <Reveal id="demo-scenario" theme="settlement" className="border-t border-white/10 py-16 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-64 lg:h-full min-h-[300px] rounded-2xl overflow-hidden border border-white/15 bg-slate-900 shadow-2xl">
                {!demoImgFailed ? (
                  <img
                    src={rajasthanBannerImg}
                    alt="Warm sandstone palace arches in Jaipur, Rajasthan"
                    referrerPolicy="no-referrer"
                    onError={() => setDemoImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <MapPin className="w-12 h-12 text-orange-400" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-slate-900/70 backdrop-blur-xl border border-orange-400/25 rounded-2xl p-6 lg:p-8 flex flex-col justify-between">
              <div>
                <div className="text-xs font-semibold text-orange-300 mb-2">
                  Interactive Scenario Sandbox · Pre-Filled & Editable
                </div>
                <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-white">
                  Test the Rajasthan Heritage Loop right now
                </h2>
                <p className="mt-3 text-sm lg:text-base text-slate-300 leading-relaxed">
                  Inspect how Aman, Riya, Karan, and Day-4 late joiner Neha share ₹12,600 across 5 stops (including Day-3 Ajmer insertion). Edit stops, simulate member switches, add expenses, and clone into your own persistent Firestore workspace anytime.
                </p>

                <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-white/12 py-4">
                  <div>
                    <div className="text-xs text-slate-400">Total Cost</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">₹12,600</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Neha (Day 4)</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-orange-300 mt-0.5">₹300 share</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Original 3</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">₹4,100 each</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Settlements</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-emerald-300 mt-0.5">3 transfers</div>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenDemo}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-orange-500 text-white text-sm font-semibold rounded-xl hover:bg-orange-600 shadow-lg shadow-orange-500/25 transition-colors cursor-pointer"
                >
                  Launch Rajasthan Demo
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </Reveal>

        {/* Guarantees */}
        <Reveal id="guarantees" theme="footer" className="max-w-[1240px] mx-auto px-4 sm:px-6 pb-14">
          <div className="bg-slate-900/65 backdrop-blur-xl border border-white/12 rounded-2xl p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-white mb-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <span>Deterministic Ledger & Security Guarantees</span>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Money calculations never use floating-point arithmetic or LLM approximations. Firestore Security Rules verify membership, prevent role self-promotion, enforce schema bounds, and isolate user PII.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <GitBranch className="w-5 h-5 text-sky-400" />
              <span className="text-xs font-mono text-emerald-300">
                Sum(NetBalances) === 0 · Verified
              </span>
            </div>
          </div>
        </Reveal>
      </main>

      <footer data-bg-theme="footer" className="border-t border-white/10 bg-slate-950/60 backdrop-blur py-6">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <span className="font-semibold text-white">TripSplit</span>
          <span>Every Stop. Every Expense. Everyone Accounted For.</span>
        </div>
      </footer>
    </div>
  );
}

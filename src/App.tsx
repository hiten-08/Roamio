import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DynamicBackdrop } from './components/DynamicBackdrop';
import { LandingPage } from './components/LandingPage';

const Dashboard = lazy(() =>
  import('./components/Dashboard').then((mod) => ({ default: mod.Dashboard }))
);
const TripWorkspace = lazy(() =>
  import('./components/TripWorkspace').then((mod) => ({ default: mod.TripWorkspace }))
);

type AppView =
  | { kind: 'landing' }
  | { kind: 'dashboard' }
  | { kind: 'demo' }
  | { kind: 'trip'; tripId: string };

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6" role="status" aria-live="polite">
      <div className="bg-slate-900/75 backdrop-blur-xl border border-white/15 rounded-2xl px-8 py-7 text-center shadow-2xl">
        <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-200">{label}</p>
      </div>
    </div>
  );
}

function RoamioApp() {
  const { user, authReady } = useAuth();
  const [view, setView] = useState<AppView>({ kind: 'landing' });
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('join') || params.get('code');
    return code ? code.trim().toUpperCase() : null;
  });

  // Automatically route signed-in users with a pending ?join=CODE link into Dashboard Join flow
  useEffect(() => {
    if (authReady && user && pendingJoinCode && view.kind === 'landing') {
      setView({ kind: 'dashboard' });
    }
  }, [authReady, user, pendingJoinCode, view.kind]);

  // If user signs out while on a private trip or dashboard, return cleanly to landing
  useEffect(() => {
    if (authReady && !user && (view.kind === 'dashboard' || view.kind === 'trip')) {
      setView({ kind: 'landing' });
    }
  }, [authReady, user, view.kind]);

  // Scroll to top when switching primary views so scroll-responsive backdrop resets smoothly
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [view.kind, view.kind === 'trip' ? view.tripId : '']);

  const handleOpenDemo = useCallback(() => setView({ kind: 'demo' }), []);
  const handleOpenDashboard = useCallback(() => setView({ kind: 'dashboard' }), []);
  const handleBackHome = useCallback(() => setView({ kind: 'landing' }), []);
  const handleSelectTrip = useCallback((tripId: string) => setView({ kind: 'trip', tripId }), []);
  const handleBackFromDemo = useCallback(
    () => setView(user ? { kind: 'dashboard' } : { kind: 'landing' }),
    [user]
  );
  const handleConsumeJoinCode = useCallback(() => {
    setPendingJoinCode(null);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  return (
    <div className="relative min-h-screen text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-orange-500 focus:text-white focus:rounded-lg focus:text-sm focus:font-semibold focus:shadow-xl"
      >
        Skip to main content
      </a>

      <DynamicBackdrop
        activeTheme={
          view.kind === 'dashboard'
            ? 'planning'
            : view.kind === 'demo' || view.kind === 'trip'
              ? 'route'
              : 'hero'
        }
      />

      <div className="relative z-10 min-h-screen flex flex-col">
        {!authReady ? (
          <ViewFallback label="Initializing Roamio..." />
        ) : view.kind === 'demo' ? (
          <Suspense fallback={<ViewFallback label="Loading Demo Sandbox..." />}>
            <TripWorkspace
              mode="demo"
              onBack={handleBackFromDemo}
              onSwitchToTrip={handleSelectTrip}
            />
          </Suspense>
        ) : view.kind === 'trip' && user ? (
          <Suspense fallback={<ViewFallback label="Loading Trip Workspace..." />}>
            <TripWorkspace
              mode="firestore"
              tripId={view.tripId}
              onBack={handleOpenDashboard}
              onSwitchToTrip={handleSelectTrip}
            />
          </Suspense>
        ) : view.kind === 'dashboard' && user ? (
          <Suspense fallback={<ViewFallback label="Loading Dashboard..." />}>
            <Dashboard
              onSelectTrip={handleSelectTrip}
              onOpenDemo={handleOpenDemo}
              onBackHome={handleBackHome}
              initialJoinCode={pendingJoinCode}
              onConsumeJoinCode={handleConsumeJoinCode}
            />
          </Suspense>
        ) : (
          <LandingPage
            onOpenDemo={handleOpenDemo}
            onOpenDashboard={handleOpenDashboard}
            pendingJoinCode={pendingJoinCode}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RoamioApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}

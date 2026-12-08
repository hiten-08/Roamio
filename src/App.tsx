import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DynamicBackdrop } from './components/DynamicBackdrop';
import { LandingPage } from './components/LandingPage';
import { Dashboard } from './components/Dashboard';
import { TripWorkspace } from './components/TripWorkspace';

type AppView =
  | { kind: 'landing' }
  | { kind: 'dashboard' }
  | { kind: 'demo' }
  | { kind: 'trip'; tripId: string };

function TripSplitApp() {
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

  return (
    <div className="relative min-h-screen text-slate-100">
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
          <div className="min-h-screen flex items-center justify-center p-6">
            <div className="bg-slate-900/75 backdrop-blur-xl border border-white/15 rounded-2xl px-8 py-7 text-center shadow-2xl">
              <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-200">Initializing TripSplit...</p>
            </div>
          </div>
        ) : view.kind === 'demo' ? (
          <TripWorkspace
            mode="demo"
            onBack={() => setView(user ? { kind: 'dashboard' } : { kind: 'landing' })}
            onSwitchToTrip={(tripId) => setView({ kind: 'trip', tripId })}
          />
        ) : view.kind === 'trip' && user ? (
          <TripWorkspace
            mode="firestore"
            tripId={view.tripId}
            onBack={() => setView({ kind: 'dashboard' })}
            onSwitchToTrip={(tripId) => setView({ kind: 'trip', tripId })}
          />
        ) : view.kind === 'dashboard' && user ? (
          <Dashboard
            onSelectTrip={(tripId) => setView({ kind: 'trip', tripId })}
            onOpenDemo={() => setView({ kind: 'demo' })}
            onBackHome={() => setView({ kind: 'landing' })}
            initialJoinCode={pendingJoinCode}
            onConsumeJoinCode={() => {
              setPendingJoinCode(null);
              if (typeof window !== 'undefined' && window.location.search) {
                window.history.replaceState({}, '', window.location.pathname);
              }
            }}
          />
        ) : (
          <LandingPage
            onOpenDemo={() => setView({ kind: 'demo' })}
            onOpenDashboard={() => setView({ kind: 'dashboard' })}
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
        <TripSplitApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}

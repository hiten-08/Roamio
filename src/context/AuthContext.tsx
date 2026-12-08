import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../lib/firebase';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Deduplicate concurrent profile sync calls (e.g., onAuthStateChanged + signInWithPopup)
const inFlightProfileSyncs = new Map<string, Promise<void>>();

function formatAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('popup-closed-by-user')) {
    return 'Sign-in window was closed before completing.';
  }
  if (raw.includes('popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (raw.includes('cancelled-popup-request')) {
    return 'Sign-in request was superseded. Please try again.';
  }
  if (raw.includes('unauthorized-domain')) {
    return 'This domain is not yet authorized in Firebase Authentication.';
  }
  if (raw.includes('network-request-failed')) {
    return 'Network error during sign-in. Check your internet connection and retry.';
  }
  // Never dump raw FirestoreErrorInfo JSON into the login banner
  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      return parsed.error || 'Unable to sync your profile with Firestore.';
    } catch {
      return 'Unable to complete sign-in.';
    }
  }
  return raw || 'Unable to complete Google sign-in.';
}

async function syncUserProfile(firebaseUser: User): Promise<void> {
  const existingPromise = inFlightProfileSyncs.get(firebaseUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(userRef);
      const fallbackName = firebaseUser.email?.split('@')[0] || 'Traveler';
      const displayName = (firebaseUser.displayName || fallbackName)
        .trim()
        .slice(0, 80) || 'Traveler';
      const rawEmail = (firebaseUser.email || '').trim();
      const email = (rawEmail.length >= 3 ? rawEmail : `${firebaseUser.uid}@users.tripsplit`).slice(0, 160);
      const photoURL = (firebaseUser.photoURL || '').slice(0, 500);

      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          displayName,
          email,
          photoURL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existingData = snap.data();
        if (
          existingData.displayName !== displayName ||
          existingData.email !== email ||
          existingData.photoURL !== photoURL
        ) {
          await updateDoc(userRef, {
            displayName,
            email,
            photoURL,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    } finally {
      inFlightProfileSyncs.delete(firebaseUser.uid);
    }
  })();

  inFlightProfileSyncs.set(firebaseUser.uid, run);
  return run;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        try {
          await syncUserProfile(nextUser);
        } catch (err) {
          console.error('Background profile sync warning:', err);
        }
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        if (!result.user.emailVerified) {
          await signOut(auth);
          setAuthError('Your Google account email is not verified. Please use a verified account.');
          return;
        }
        await syncUserProfile(result.user);
      }
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        authLoading,
        authError,
        signInWithGoogle,
        logout,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

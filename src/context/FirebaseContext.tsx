import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { upsertUserProfile } from '../lib/firestoreSync';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  syncProfileRole: (role: 'paramedic' | 'er') => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        void upsertUserProfile(nextUser, 'paramedic').catch(() => {
          // Profile sync failure is logged inside handleFirestoreError
        });
      }
    });
    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Browser ne Google Sign-In popup block kar diya. Popup allow karein.');
      } else {
        setAuthError('Google Sign-In fail hua. Dobara try karein.');
      }
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch {
      setAuthError('Sign out fail hua. Dobara try karein.');
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const syncProfileRole = useCallback(
    (role: 'paramedic' | 'er') => {
      if (user && user.emailVerified) {
        void upsertUserProfile(user, role).catch(() => {
          // logged via handleFirestoreError
        });
      }
    },
    [user]
  );

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      isSigningIn,
      authError,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
      syncProfileRole,
    }),
    [
      user,
      authReady,
      isSigningIn,
      authError,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
      syncProfileRole,
    ]
  );

  return (
    <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}

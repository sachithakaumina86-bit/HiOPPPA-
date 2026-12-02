'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { OWNER_BOOTSTRAP_EMAIL } from './cms-defaults';
import { auth, db, googleProvider } from './firebase';
import { AdminUser } from './types';

interface AdminAuthContextValue {
  user: User | null;
  authReady: boolean;
  isAuthorizedOwner: boolean;
  adminProfile: AdminUser | null;
  authError: string | null;
  clearAuthError: () => void;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signInWithGoogle: () => Promise<boolean>;
  sendResetEmail: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';

  if (code.includes('auth/invalid-credential') || code.includes('auth/wrong-password')) {
    return 'Invalid Owner email or password. Please verify your credentials and try again.';
  }
  if (code.includes('auth/user-not-found')) {
    return 'No Firebase Auth account exists for this email. Sign in with your authorized Google account or create the Owner user in Firebase Authentication.';
  }
  if (code.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console -> Authentication -> Sign-in method. You can sign in immediately using "Continue with Google".';
  }
  if (code.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a few minutes or reset your password.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

async function resolveOwnerAuthorization(firebaseUser: User): Promise<{
  authorized: boolean;
  profile: AdminUser | null;
}> {
  const email = (firebaseUser.email || '').toLowerCase();
  const isVerified = firebaseUser.emailVerified;

  // Bootstrapped primary Owner email check
  if (isVerified && email === OWNER_BOOTSTRAP_EMAIL) {
    try {
      const refDoc = doc(db, 'adminUsers', firebaseUser.uid);
      const snap = await getDoc(refDoc);
      const nowIso = new Date().toISOString();
      if (snap.exists()) {
        const data = snap.data() as AdminUser;
        await setDoc(
          refDoc,
          {
            uid: firebaseUser.uid,
            email: firebaseUser.email || OWNER_BOOTSTRAP_EMAIL,
            displayName: firebaseUser.displayName || data.displayName || 'HI OPPA Owner',
            role: 'owner',
            active: true,
            lastLoginAt: nowIso,
            createdAt: snap.data().createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
        return {
          authorized: true,
          profile: {
            uid: firebaseUser.uid,
            email: firebaseUser.email || OWNER_BOOTSTRAP_EMAIL,
            displayName: firebaseUser.displayName || data.displayName || 'HI OPPA Owner',
            role: 'owner',
            active: true,
            lastLoginAt: nowIso,
          },
        };
      }

      await setDoc(refDoc, {
        uid: firebaseUser.uid,
        email: firebaseUser.email || OWNER_BOOTSTRAP_EMAIL,
        displayName: firebaseUser.displayName || 'HI OPPA Owner',
        role: 'owner',
        active: true,
        lastLoginAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        authorized: true,
        profile: {
          uid: firebaseUser.uid,
          email: firebaseUser.email || OWNER_BOOTSTRAP_EMAIL,
          displayName: firebaseUser.displayName || 'HI OPPA Owner',
          role: 'owner',
          active: true,
          lastLoginAt: nowIso,
        },
      };
    } catch {
      return {
        authorized: true,
        profile: {
          uid: firebaseUser.uid,
          email: firebaseUser.email || OWNER_BOOTSTRAP_EMAIL,
          displayName: firebaseUser.displayName || 'HI OPPA Owner',
          role: 'owner',
          active: true,
        },
      };
    }
  }

  // Secondary check against Firestore adminUsers collection
  if (isVerified) {
    try {
      const snap = await getDoc(doc(db, 'adminUsers', firebaseUser.uid));
      if (snap.exists()) {
        const data = snap.data() as AdminUser;
        if (data.role === 'owner' && data.active === true) {
          return { authorized: true, profile: data };
        }
      }
    } catch {
      // Fall through to unauthorized
    }
  }

  return { authorized: false, profile: null };
}

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthorizedOwner, setIsAuthorizedOwner] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsAuthorizedOwner(false);
        setAdminProfile(null);
        setAuthReady(true);
        return;
      }

      const { authorized, profile } = await resolveOwnerAuthorization(nextUser);
      setIsAuthorizedOwner(authorized);
      setAdminProfile(profile);
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const { authorized, profile } = await resolveOwnerAuthorization(cred.user);
      if (!authorized) {
        await signOut(auth);
        setAuthError('Access denied: this account does not have authorized HI OPPA Owner permissions.');
        return false;
      }
      setIsAuthorizedOwner(true);
      setAdminProfile(profile);
      return true;
    } catch (err) {
      setAuthError(mapAuthError(err));
      return false;
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const { authorized, profile } = await resolveOwnerAuthorization(cred.user);
      if (!authorized) {
        await signOut(auth);
        setAuthError(
          `Access denied for ${cred.user.email || 'this account'}. Only the authorized HI OPPA Owner account can access Website Management.`
        );
        return false;
      }
      setIsAuthorizedOwner(true);
      setAdminProfile(profile);
      return true;
    } catch (err) {
      setAuthError(mapAuthError(err));
      return false;
    }
  }, []);

  const sendResetEmail = useCallback(async (email: string): Promise<boolean> => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (err) {
      setAuthError(mapAuthError(err));
      return false;
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setIsAuthorizedOwner(false);
    setAdminProfile(null);
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        authReady,
        isAuthorizedOwner,
        adminProfile,
        authError,
        clearAuthError,
        signInWithEmail,
        signInWithGoogle,
        sendResetEmail,
        logout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}

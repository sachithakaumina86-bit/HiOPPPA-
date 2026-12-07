'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { OWNER_EMAIL, OWNER_FIREBASE_UID } from './cms-defaults';
import { auth, db, ensureAuthPersistence } from './firebase';
import {
  createDefaultDirectorPermissions,
  createFullOwnerPermissions,
  hasModulePermission,
  sanitizeDirectorPermissions,
} from './rbac';
import {
  AdminUser,
  DirectorModuleKey,
  DirectorPermissions,
  DirectorProfile,
  PermissionAction,
  WorkspaceRole,
} from './types';

interface AdminAuthContextValue {
  user: User | null;
  authReady: boolean;
  role: WorkspaceRole | null;
  isAuthorizedOwner: boolean;
  isAuthorizedDirector: boolean;
  adminProfile: AdminUser | null;
  directorProfile: DirectorProfile | null;
  permissions: DirectorPermissions;
  hasPermission: (moduleKey: DirectorModuleKey, action?: PermissionAction) => boolean;
  authError: string | null;
  authNotice: string | null;
  clearAuthError: () => void;
  clearAuthNotice: () => void;
  signInWithEmail: (
    email: string,
    password: string,
    expectedRole?: WorkspaceRole
  ) => Promise<boolean>;
  refreshOwnerClaims: () => Promise<boolean>;
  sendResetEmail: (email: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

const EMPTY_PERMS = sanitizeDirectorPermissions({
  dashboard: { view: false, create: false, edit: false, delete: false },
  orders: { view: false, create: false, edit: false, delete: false, approve: false, export: false },
  inventory: { view: false, create: false, edit: false, delete: false, export: false },
  suppliers: { view: false, create: false, edit: false, delete: false },
  purchaseOrders: { view: false, create: false, edit: false, delete: false, approve: false },
  customers: { view: false, create: false, edit: false, delete: false, export: false },
  products: { view: false, create: false, edit: false, delete: false, export: false },
  categories: { view: false, create: false, edit: false, delete: false },
  brands: { view: false, create: false, edit: false, delete: false },
  collections: { view: false, create: false, edit: false, delete: false },
  offers: { view: false, create: false, edit: false, delete: false },
  returns: { view: false, create: false, edit: false, delete: false, approve: false },
  coupons: { view: false, create: false, edit: false, delete: false },
  reports: { view: false, create: false, edit: false, delete: false, export: false },
  notifications: { view: false, create: false, edit: false, delete: false },
});

function extractFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: string }).code || '');
  }
  return '';
}

function mapAuthError(err: unknown): string {
  const code = extractFirebaseErrorCode(err);
  const rawMessage =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: string }).message || '')
      : '';

  if (code.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (code.includes('auth/missing-password')) {
    return 'Please enter your password.';
  }
  if (code.includes('auth/wrong-password')) {
    return 'Incorrect password. Please check your password or use Forgot Password.';
  }
  if (code.includes('auth/invalid-credential')) {
    return 'Invalid email address or password. Please verify your credentials and try again.';
  }
  if (code.includes('auth/user-not-found')) {
    return 'No Firebase Authentication account exists for that email address.';
  }
  if (code.includes('auth/user-disabled')) {
    return 'This account has been disabled in Firebase Authentication.';
  }
  if (code.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is currently disabled in Firebase Console. Enable it under Firebase Console → Authentication → Sign-in method → Email/Password → Enable → Save.';
  }
  if (code.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (
    code.includes('requests-from-referer') ||
    rawMessage.toLowerCase().includes('requests-from-referer') ||
    rawMessage.toLowerCase().includes('referer')
  ) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Firebase API requests from "${host}" are blocked by Google Cloud API key HTTP referrer restrictions.`;
  }
  if (code.includes('auth/app-not-authorized') || code.includes('auth/invalid-api-key')) {
    return 'Firebase authentication configuration could not be verified.';
  }
  if (code.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a few minutes before trying again or reset your password.';
  }
  if (code.includes('auth/network-request-failed')) {
    return 'Network error while connecting to Firebase Authentication. Check your internet connection and try again.';
  }
  return 'Authentication could not be completed. Please try again.';
}

async function syncOwnerFirestoreRecord(firebaseUser: User, fallbackName?: string): Promise<AdminUser> {
  const nowIso = new Date().toISOString();
  const baseProfile: AdminUser = {
    uid: firebaseUser.uid,
    email: firebaseUser.email || OWNER_EMAIL,
    displayName: firebaseUser.displayName || fallbackName || 'HI OPPA Owner',
    role: 'owner',
    active: true,
    lastLoginAt: nowIso,
  };

  if (firebaseUser.uid !== OWNER_FIREBASE_UID) {
    return baseProfile;
  }

  try {
    const refDoc = doc(db, 'adminUsers', firebaseUser.uid);
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      const data = snap.data() as AdminUser;
      const resolvedName = firebaseUser.displayName || data.displayName || 'HI OPPA Owner';
      await setDoc(
        refDoc,
        {
          uid: firebaseUser.uid,
          email: baseProfile.email,
          displayName: resolvedName,
          role: 'owner',
          active: true,
          lastLoginAt: nowIso,
          createdAt: snap.data().createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
      return { ...baseProfile, displayName: resolvedName };
    }

    await setDoc(refDoc, {
      uid: firebaseUser.uid,
      email: baseProfile.email,
      displayName: baseProfile.displayName,
      role: 'owner',
      active: true,
      lastLoginAt: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }

  return baseProfile;
}

async function verifyWorkspaceSession(
  firebaseUser: User,
  forceRefreshToken = false
): Promise<{
  authorized: boolean;
  role: WorkspaceRole | null;
  reason?: string;
  message?: string;
  profile: AdminUser | null;
  directorProfile: DirectorProfile | null;
  permissions: DirectorPermissions;
}> {
  try {
    let currentToken = await firebaseUser.getIdToken(forceRefreshToken);

    let res: Response | null = null;
    let rawText = '';

    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch('/api/admin/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken: currentToken }),
        cache: 'no-store',
      });
      rawText = await res.text();

      const looksLikeJson = rawText.trim().startsWith('{');
      if (res.status >= 500 && !looksLikeJson && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      if (res.status === 401 && !forceRefreshToken && attempt === 0) {
        currentToken = await firebaseUser.getIdToken(true);
        continue;
      }
      break;
    }

    if (!res) {
      return {
        authorized: false,
        role: null,
        reason: 'verification_error',
        message: 'Unable to reach verification endpoint. Please try again.',
        profile: null,
        directorProfile: null,
        permissions: EMPTY_PERMS,
      };
    }

    let data: {
      authorized?: boolean;
      role?: WorkspaceRole;
      reason?: string;
      message?: string;
      owner?: {
        uid: string;
        email: string;
        displayName?: string;
        role?: WorkspaceRole;
      };
      directorProfile?: DirectorProfile;
      permissions?: DirectorPermissions;
    } = {};

    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        return {
          authorized: false,
          role: null,
          reason: 'invalid_server_response',
          message: `Verification endpoint returned an unexpected response (HTTP ${res.status}). Please refresh the page and try again.`,
          profile: null,
          directorProfile: null,
          permissions: EMPTY_PERMS,
        };
      }
    }

    if (res.ok && data.authorized && (data.role === 'owner' || data.role === 'director')) {
      if (data.role === 'owner') {
        const profile = await syncOwnerFirestoreRecord(firebaseUser, data.owner?.displayName);
        return {
          authorized: true,
          role: 'owner',
          profile,
          directorProfile: null,
          permissions: createFullOwnerPermissions(),
        };
      }

      const sanitizedPerms = sanitizeDirectorPermissions(
        data.permissions || data.directorProfile?.permissions || createDefaultDirectorPermissions()
      );
      const directorProfile: DirectorProfile = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || data.directorProfile?.email || data.owner?.email || '',
        displayName:
          data.directorProfile?.displayName || data.owner?.displayName || 'HI OPPA Director',
        role: 'director',
        active: data.directorProfile?.active !== false,
        phone: data.directorProfile?.phone,
        department: data.directorProfile?.department || 'Operations',
        permissions: sanitizedPerms,
        createdByUid: data.directorProfile?.createdByUid || OWNER_FIREBASE_UID,
        createdByEmail: data.directorProfile?.createdByEmail || OWNER_EMAIL,
        lastLoginAt: new Date().toISOString(),
      };

      const adminSummary: AdminUser = {
        uid: directorProfile.uid,
        email: directorProfile.email,
        displayName: directorProfile.displayName,
        role: 'director',
        active: directorProfile.active,
        lastLoginAt: directorProfile.lastLoginAt,
      };

      return {
        authorized: true,
        role: 'director',
        profile: adminSummary,
        directorProfile,
        permissions: sanitizedPerms,
      };
    }

    return {
      authorized: false,
      role: null,
      reason: data.reason || 'unauthorized_account',
      message:
        data.message ||
        'Access denied: only an active authorized HI OPPA Owner or Director account may sign in.',
      profile: null,
      directorProfile: null,
      permissions: EMPTY_PERMS,
    };
  } catch (err) {
    console.error('Workspace verification failed:', err instanceof Error ? err.message : 'error');
    return {
      authorized: false,
      role: null,
      reason: 'verification_error',
      message: 'Unable to verify authorization right now. Please try again.',
      profile: null,
      directorProfile: null,
      permissions: EMPTY_PERMS,
    };
  }
}

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<WorkspaceRole | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminUser | null>(null);
  const [directorProfile, setDirectorProfile] = useState<DirectorProfile | null>(null);
  const [permissions, setPermissions] = useState<DirectorPermissions>(EMPTY_PERMS);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const manualSignInRef = useRef(false);

  useEffect(() => {
    void ensureAuthPersistence();

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (manualSignInRef.current) {
        return;
      }

      if (!nextUser) {
        setUser(null);
        setRole(null);
        setAdminProfile(null);
        setDirectorProfile(null);
        setPermissions(EMPTY_PERMS);
        setAuthReady(true);
        return;
      }

      const result = await verifyWorkspaceSession(nextUser, false);
      if (!result.authorized || !result.role) {
        setUser(nextUser);
        setRole(null);
        setAdminProfile(null);
        setDirectorProfile(null);
        setPermissions(EMPTY_PERMS);
        setAuthError(result.message || null);
        setAuthReady(true);
        return;
      }

      setUser(nextUser);
      setRole(result.role);
      setAdminProfile(result.profile);
      setDirectorProfile(result.directorProfile);
      setPermissions(result.permissions);
      setAuthError(null);
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);
  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  const refreshOwnerClaims = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) {
      setRole(null);
      setAdminProfile(null);
      setDirectorProfile(null);
      setPermissions(EMPTY_PERMS);
      return false;
    }

    const result = await verifyWorkspaceSession(current, true);
    if (!result.authorized || !result.role) {
      setRole(null);
      setAdminProfile(null);
      setDirectorProfile(null);
      setPermissions(EMPTY_PERMS);
      setAuthError(result.message || null);
      return false;
    }

    setUser(current);
    setRole(result.role);
    setAdminProfile(result.profile);
    setDirectorProfile(result.directorProfile);
    setPermissions(result.permissions);
    setAuthError(null);
    return true;
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string, expectedRole?: WorkspaceRole): Promise<boolean> => {
      setAuthError(null);
      setAuthNotice(null);
      manualSignInRef.current = true;
      try {
        await ensureAuthPersistence();
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const result = await verifyWorkspaceSession(cred.user, true);

        if (!result.authorized || !result.role) {
          await signOut(auth).catch(() => {});
          setUser(null);
          setRole(null);
          setAdminProfile(null);
          setDirectorProfile(null);
          setPermissions(EMPTY_PERMS);
          setAuthError(
            result.message ||
              'Access denied: only an active authorized HI OPPA Owner or Director account may sign in.'
          );
          setAuthReady(true);
          return false;
        }

        if (expectedRole && result.role !== expectedRole) {
          await signOut(auth).catch(() => {});
          setUser(null);
          setRole(null);
          setAdminProfile(null);
          setDirectorProfile(null);
          setPermissions(EMPTY_PERMS);
          setAuthError(
            expectedRole === 'owner'
              ? 'This account belongs to the Director Workspace. Please sign in through the Director Workspace login page.'
              : 'This account belongs to the Owner / Website Workspace. Please sign in through the Owner login page.'
          );
          setAuthReady(true);
          return false;
        }

        setUser(cred.user);
        setRole(result.role);
        setAdminProfile(result.profile);
        setDirectorProfile(result.directorProfile);
        setPermissions(result.permissions);
        setAuthReady(true);
        return true;
      } catch (err) {
        setAuthError(mapAuthError(err));
        return false;
      } finally {
        manualSignInRef.current = false;
      }
    },
    []
  );

  const sendResetEmail = useCallback(async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setAuthNotice(
        `If an account exists for ${email.trim()}, a Firebase password reset link has been sent to your inbox.`
      );
      return true;
    } catch (err) {
      setAuthError(mapAuthError(err));
      return false;
    }
  }, []);

  const logout = useCallback(async () => {
    manualSignInRef.current = true;
    try {
      await signOut(auth);
      setUser(null);
      setRole(null);
      setAdminProfile(null);
      setDirectorProfile(null);
      setPermissions(EMPTY_PERMS);
      setAuthError(null);
      setAuthNotice(null);
    } finally {
      manualSignInRef.current = false;
    }
  }, []);

  const hasPermission = useCallback(
    (moduleKey: DirectorModuleKey, action: PermissionAction = 'view') =>
      hasModulePermission(role, directorProfile, moduleKey, action),
    [directorProfile, role]
  );

  return (
    <AdminAuthContext.Provider
      value={{
        user,
        authReady,
        role,
        isAuthorizedOwner: role === 'owner',
        isAuthorizedDirector: role === 'director' && Boolean(directorProfile?.active),
        adminProfile,
        directorProfile,
        permissions,
        hasPermission,
        authError,
        authNotice,
        clearAuthError,
        clearAuthNotice,
        signInWithEmail,
        refreshOwnerClaims,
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

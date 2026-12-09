'use client';

import { deleteApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  initializeAuth,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { OWNER_EMAIL } from './cms-defaults';
import { logAdminActivity, normalizeDoc, stripUndefined } from './cms-service';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeDirectorPermissions } from './rbac';
import { isValidEmail, sanitizePhone, sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import { DirectorPermissions, DirectorProfile } from './types';

const PROVISIONER_APP_NAME = 'hioppa-director-provisioner';

export type DirectorProvisionErrorCode =
  | 'VALIDATION_ERROR'
  | 'OWNER_EMAIL_CONFLICT'
  | 'PROFILE_ALREADY_EXISTS'
  | 'AUTH_EMAIL_ALREADY_EXISTS'
  | 'AUTH_FAILED'
  | 'PROFILE_WRITE_FAILED';

export class DirectorProvisioningError extends Error {
  code: DirectorProvisionErrorCode;
  email?: string;
  createdUid?: string;
  existingProfile?: DirectorProfile;

  constructor(
    code: DirectorProvisionErrorCode,
    message: string,
    opts?: { email?: string; createdUid?: string; existingProfile?: DirectorProfile }
  ) {
    super(message);
    this.name = 'DirectorProvisioningError';
    this.code = code;
    this.email = opts?.email;
    this.createdUid = opts?.createdUid;
    this.existingProfile = opts?.existingProfile;
  }
}

export function validateDirectorPasswordStrength(
  password: string,
  confirmPassword?: string
): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must not exceed 128 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return 'Password and Confirm Password do not match.';
  }
  return null;
}

async function ensureActiveOwnerSession(expectedOwnerEmail?: string): Promise<void> {
  const current = auth.currentUser;
  if (!current) {
    throw new DirectorProvisioningError(
      'AUTH_FAILED',
      'No active primary Owner Firebase session was found. Please sign out and sign back in as Owner before managing Director accounts.'
    );
  }
  const activeEmail = (current.email || '').trim().toLowerCase();
  if (activeEmail !== OWNER_EMAIL.toLowerCase()) {
    throw new DirectorProvisioningError(
      'AUTH_FAILED',
      `Primary Firebase session is signed in as ${activeEmail || 'an unauthorized user'} instead of ${OWNER_EMAIL}. Please sign in as Owner.`
    );
  }
  if (expectedOwnerEmail && expectedOwnerEmail.trim().toLowerCase() !== activeEmail) {
    throw new DirectorProvisioningError(
      'AUTH_FAILED',
      'Active Firebase Owner session does not match the current workspace actor. Please refresh and sign in again.'
    );
  }
  await current.getIdToken();
}

async function withIsolatedSecondaryAuth<T>(
  runner: (secondaryAuth: ReturnType<typeof initializeAuth>) => Promise<T>
): Promise<T> {
  const uniqueName = `${PROVISIONER_APP_NAME}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const existingDefault = getApps().find((a) => a.name === PROVISIONER_APP_NAME);
  if (existingDefault) {
    await deleteApp(existingDefault).catch(() => {});
  }
  const secondaryApp = initializeApp(firebaseConfig, uniqueName);
  const secondaryAuth = initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });
  try {
    return await runner(secondaryAuth);
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

async function findDirectorProfileByEmail(email: string): Promise<DirectorProfile | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const q = query(
    collection(db, 'directorProfiles'),
    where('email', '==', normalized),
    limit(1)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const first = snap.docs[0];
  const item = normalizeDoc<DirectorProfile>(first.data(), first.id);
  return {
    ...item,
    uid: item.uid || first.id,
    permissions: sanitizeDirectorPermissions(item.permissions),
  };
}

export function subscribeDirectorProfiles(
  callback: (profiles: DirectorProfile[]) => void,
  onError?: (msg: string) => void
): () => void {
  const q = query(collection(db, 'directorProfiles'), orderBy('updatedAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const item = normalizeDoc<DirectorProfile>(d.data(), d.id);
          return {
            ...item,
            uid: item.uid || d.id,
            permissions: sanitizeDirectorPermissions(item.permissions),
          };
        })
      );
    },
    (err) => {
      onError?.(toSafeUserMessage(err, 'Unable to load Director accounts.'));
    }
  );
}

async function writeManagementAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}) {
  const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      actorRole: 'owner',
      module: 'users',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal audit helper
  }
  await logAdminActivity(params);
}

export interface ProvisionDirectorInput {
  email: string;
  password: string;
  confirmPassword?: string;
  displayName: string;
  phone?: string;
  department?: string;
  notes?: string;
  active?: boolean;
  permissions?: DirectorPermissions;
  sendWelcomeResetEmail?: boolean;
  actor: { uid: string; email: string };
}

export async function provisionDirectorAccount(
  input: ProvisionDirectorInput
): Promise<DirectorProfile> {
  const cleanEmail = sanitizeSingleLine(input.email, 160).toLowerCase();
  const cleanName = sanitizeSingleLine(input.displayName, 120);
  const cleanPhone = sanitizePhone(input.phone || '');
  const cleanDept = sanitizeSingleLine(input.department || 'Operations', 80) || 'Operations';
  const cleanNotes = sanitizePlainText(input.notes || '', 400);

  if (!cleanName || cleanName.length < 2) {
    throw new DirectorProvisioningError(
      'VALIDATION_ERROR',
      'Please enter the Director full name (at least 2 characters).'
    );
  }
  if (!isValidEmail(cleanEmail)) {
    throw new DirectorProvisioningError(
      'VALIDATION_ERROR',
      'Please enter a valid Director email address.'
    );
  }
  if (cleanEmail === OWNER_EMAIL.toLowerCase() || cleanEmail === input.actor.email.toLowerCase()) {
    throw new DirectorProvisioningError(
      'OWNER_EMAIL_CONFLICT',
      'The primary Owner email cannot be provisioned as a Director account.',
      { email: cleanEmail }
    );
  }

  const passwordIssue = validateDirectorPasswordStrength(input.password, input.confirmPassword);
  if (passwordIssue) {
    throw new DirectorProvisioningError('VALIDATION_ERROR', passwordIssue);
  }

  await ensureActiveOwnerSession(input.actor.email);

  // Prevent duplicate Director profile creation before calling Auth
  const existingProfile = await findDirectorProfileByEmail(cleanEmail).catch(() => null);
  if (existingProfile) {
    throw new DirectorProvisioningError(
      'PROFILE_ALREADY_EXISTS',
      `A Director account profile already exists for ${cleanEmail}. No duplicate profile was created and existing credentials were not altered.`,
      { email: cleanEmail, existingProfile }
    );
  }

  // Secondary isolated Auth instance with strict in-memory persistence preserves the primary Owner session
  let createdUid = '';
  try {
    await withIsolatedSecondaryAuth(async (secondaryAuth) => {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
      createdUid = cred.user.uid;
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    });
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code.includes('auth/email-already-in-use')) {
      throw new DirectorProvisioningError(
        'AUTH_EMAIL_ALREADY_EXISTS',
        `A Firebase Authentication account already exists for ${cleanEmail}. No duplicate account was created and the existing password was not overwritten. Send a password reset email or link the verified existing UID instead.`,
        { email: cleanEmail }
      );
    }
    throw new DirectorProvisioningError(
      'AUTH_FAILED',
      toSafeUserMessage(err, 'Could not create Director credentials in Firebase Authentication.')
    );
  }

  // Re-verify primary Owner session before performing Owner-only Firestore writes
  await ensureActiveOwnerSession(input.actor.email);

  const sanitizedPerms = sanitizeDirectorPermissions(input.permissions);
  const active = input.active !== false;

  try {
    const cleanedFields = stripUndefined({
      uid: createdUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'director' as const,
      active,
      phone: cleanPhone,
      department: cleanDept,
      notes: cleanNotes,
      permissions: sanitizedPerms,
      createdByUid: auth.currentUser?.uid || input.actor.uid,
      createdByEmail: auth.currentUser?.email || input.actor.email,
    });

    await setDoc(
      doc(db, 'directorProfiles', createdUid),
      {
        ...cleanedFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );

    // Keep legacy workspaceAccess/director synchronized only when active
    if (active) {
      await setDoc(
        doc(db, 'workspaceAccess', 'director'),
        {
          id: 'director',
          role: 'director',
          email: cleanEmail,
          displayName: cleanName,
          active: true,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      ).catch(() => {});
    }

    if (input.sendWelcomeResetEmail) {
      await sendPasswordResetEmail(auth, cleanEmail).catch(() => {});
    }

    await writeManagementAuditLog({
      actorUid: auth.currentUser?.uid || input.actor.uid,
      actorEmail: auth.currentUser?.email || input.actor.email,
      action: 'create',
      entityType: 'directorProfiles',
      entityId: createdUid,
      summary: `Created Director account for ${cleanEmail} (${cleanName}, status: ${active ? 'active' : 'inactive'}).`,
    });

    return {
      uid: createdUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'director',
      active,
      phone: cleanPhone,
      department: cleanDept,
      notes: cleanNotes,
      permissions: sanitizedPerms,
      createdByUid: auth.currentUser?.uid || input.actor.uid,
      createdByEmail: auth.currentUser?.email || input.actor.email,
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, `directorProfiles/${createdUid}`);
    } catch (safeErr) {
      throw new DirectorProvisioningError(
        'PROFILE_WRITE_FAILED',
        `${safeErr instanceof Error ? safeErr.message : 'Unable to save Director profile.'} Firebase credentials were initialized for ${cleanEmail} (UID: ${createdUid}); verify permissions or link the UID in User Management.`,
        { email: cleanEmail, createdUid }
      );
    }
  }
}

export async function linkExistingDirectorProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  department?: string;
  notes?: string;
  active?: boolean;
  permissions?: DirectorPermissions;
  actor: { uid: string; email: string };
}): Promise<void> {
  const cleanUid = params.uid.trim();
  const cleanEmail = sanitizeSingleLine(params.email, 160).toLowerCase();
  const cleanName = sanitizeSingleLine(params.displayName, 120) || 'HI OPPA Director';
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(cleanUid)) {
    throw new Error('Please enter a valid Firebase Authentication UID.');
  }
  if (cleanUid === params.actor.uid) {
    throw new Error('The primary Owner UID cannot be assigned as a Director.');
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanEmail === OWNER_EMAIL.toLowerCase() || cleanEmail === params.actor.email.toLowerCase()) {
    throw new Error('The primary Owner email cannot be linked as a Director.');
  }

  const [existingByUid, existingByEmail] = await Promise.all([
    getDoc(doc(db, 'directorProfiles', cleanUid)).catch(() => null),
    findDirectorProfileByEmail(cleanEmail).catch(() => null),
  ]);
  if (existingByUid?.exists()) {
    throw new Error('A Director profile already exists for that Firebase User UID.');
  }
  if (existingByEmail) {
    throw new Error(`A Director profile already exists for ${cleanEmail}.`);
  }

  await ensureActiveOwnerSession(params.actor.email);

  const sanitizedPerms = sanitizeDirectorPermissions(params.permissions);
  const active = params.active !== false;
  const path = `directorProfiles/${cleanUid}`;
  try {
    const cleanedFields = stripUndefined({
      uid: cleanUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'director' as const,
      active,
      phone: sanitizePhone(params.phone || ''),
      department: sanitizeSingleLine(params.department || 'Operations', 80),
      notes: sanitizePlainText(params.notes || '', 400),
      permissions: sanitizedPerms,
      createdByUid: auth.currentUser?.uid || params.actor.uid,
      createdByEmail: auth.currentUser?.email || params.actor.email,
    });
    await setDoc(
      doc(db, 'directorProfiles', cleanUid),
      {
        ...cleanedFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );

    if (active) {
      await setDoc(
        doc(db, 'workspaceAccess', 'director'),
        {
          id: 'director',
          role: 'director',
          email: cleanEmail,
          displayName: cleanName,
          active: true,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      ).catch(() => {});
    }

    await writeManagementAuditLog({
      actorUid: auth.currentUser?.uid || params.actor.uid,
      actorEmail: auth.currentUser?.email || params.actor.email,
      action: 'create',
      entityType: 'directorProfiles',
      entityId: cleanUid,
      summary: `Linked existing Firebase user ${cleanEmail} as Director (status: ${active ? 'active' : 'inactive'}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateDirectorProfile(params: {
  existing: DirectorProfile;
  displayName?: string;
  phone?: string;
  department?: string;
  notes?: string;
  active?: boolean;
  permissions?: DirectorPermissions;
  actor: { uid: string; email: string };
}): Promise<void> {
  await ensureActiveOwnerSession(params.actor.email);
  const { existing, actor } = params;
  const sanitizedPerms = sanitizeDirectorPermissions(
    params.permissions ?? existing.permissions
  );
  const nextActive = typeof params.active === 'boolean' ? params.active : existing.active;
  const nextName =
    params.displayName !== undefined
      ? sanitizeSingleLine(params.displayName, 120) || existing.displayName
      : existing.displayName;

  const path = `directorProfiles/${existing.uid}`;
  try {
    await updateDoc(doc(db, 'directorProfiles', existing.uid), {
      displayName: nextName,
      phone:
        params.phone !== undefined
          ? sanitizePhone(params.phone)
          : existing.phone || '',
      department:
        params.department !== undefined
          ? sanitizeSingleLine(params.department, 80)
          : existing.department || 'Operations',
      notes:
        params.notes !== undefined
          ? sanitizePlainText(params.notes, 400)
          : existing.notes || '',
      active: nextActive,
      permissions: sanitizedPerms,
      updatedAt: serverTimestamp(),
    });

    // Keep legacy workspaceAccess/director active status synchronized if email matches
    try {
      const legacySnap = await getDoc(doc(db, 'workspaceAccess', 'director'));
      if (legacySnap.exists()) {
        const legacyEmail = String(legacySnap.data()?.email || '').trim().toLowerCase();
        if (legacyEmail === existing.email.trim().toLowerCase()) {
          await setDoc(
            doc(db, 'workspaceAccess', 'director'),
            {
              id: 'director',
              role: 'director',
              email: existing.email.trim().toLowerCase(),
              displayName: nextName,
              active: nextActive,
              updatedAt: serverTimestamp(),
            },
            { merge: false }
          ).catch(() => {});
        }
      }
    } catch {
      // non-fatal legacy sync
    }

    await writeManagementAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'update',
      entityType: 'directorProfiles',
      entityId: existing.uid,
      summary: `Updated Director ${existing.email} (status: ${nextActive ? 'active' : 'deactivated'}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function triggerDirectorPasswordReset(
  email: string,
  actor: { uid: string; email: string }
): Promise<void> {
  await ensureActiveOwnerSession(actor.email);
  const cleanEmail = sanitizeSingleLine(email, 160).toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Valid email address required.');
  }
  await sendPasswordResetEmail(auth, cleanEmail);
  await writeManagementAuditLog({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'security',
    entityType: 'directorProfiles',
    entityId: cleanEmail,
    summary: `Triggered Firebase password reset email for Director ${cleanEmail}.`,
  });
}

export function getPrimaryAppInstance() {
  return getApp();
}

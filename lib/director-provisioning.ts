'use client';

import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  sendPasswordResetEmail,
  setPersistence,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { logAdminActivity, normalizeDoc, stripUndefined } from './cms-service';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeDirectorPermissions } from './rbac';
import { isValidEmail, sanitizePhone, sanitizePlainText, sanitizeSingleLine, toSafeUserMessage } from './security';
import { DirectorPermissions, DirectorProfile } from './types';

const PROVISIONER_APP_NAME = 'hioppa-director-provisioner';

function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === PROVISIONER_APP_NAME);
  const secondaryApp = existing || initializeApp(firebaseConfig, PROVISIONER_APP_NAME);
  return getAuth(secondaryApp);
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
  const cleanName = sanitizeSingleLine(input.displayName, 120) || 'HI OPPA Director';
  const cleanPhone = sanitizePhone(input.phone || '');
  const cleanDept = sanitizeSingleLine(input.department || 'Operations', 80) || 'Operations';
  const cleanNotes = sanitizePlainText(input.notes || '', 400);

  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid Director email address.');
  }
  if (!input.password || input.password.length < 8) {
    throw new Error('Director password must be at least 8 characters long.');
  }
  if (!/[A-Za-z]/.test(input.password) || !/\d/.test(input.password)) {
    throw new Error('Director password must include both letters and numbers.');
  }

  const secondaryAuth = getSecondaryAuth();
  await setPersistence(secondaryAuth, inMemoryPersistence);

  let createdUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
    createdUid = cred.user.uid;
    await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  } catch (err) {
    throw new Error(
      toSafeUserMessage(err, 'Could not create Director credentials in Firebase Authentication.')
    );
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }

  const sanitizedPerms = sanitizeDirectorPermissions(input.permissions);
  const active = input.active !== false;

  try {
    const payload = stripUndefined({
      uid: createdUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'director' as const,
      active,
      phone: cleanPhone,
      department: cleanDept,
      notes: cleanNotes,
      permissions: sanitizedPerms,
      createdByUid: input.actor.uid,
      createdByEmail: input.actor.email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'directorProfiles', createdUid), payload, { merge: false });

    // Keep legacy workspaceAccess/director synchronized if active so existing references remain valid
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
      actorUid: input.actor.uid,
      actorEmail: input.actor.email,
      action: 'create',
      entityType: 'directorProfiles',
      entityId: createdUid,
      summary: `Created Director account for ${cleanEmail} (${cleanName}).`,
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
      createdByUid: input.actor.uid,
      createdByEmail: input.actor.email,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `directorProfiles/${createdUid}`);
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
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const sanitizedPerms = sanitizeDirectorPermissions(params.permissions);
  const path = `directorProfiles/${cleanUid}`;
  try {
    await setDoc(
      doc(db, 'directorProfiles', cleanUid),
      stripUndefined({
        uid: cleanUid,
        email: cleanEmail,
        displayName: cleanName,
        role: 'director',
        active: params.active !== false,
        phone: sanitizePhone(params.phone || ''),
        department: sanitizeSingleLine(params.department || 'Operations', 80),
        notes: sanitizePlainText(params.notes || '', 400),
        permissions: sanitizedPerms,
        createdByUid: params.actor.uid,
        createdByEmail: params.actor.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      { merge: false }
    );

    await writeManagementAuditLog({
      actorUid: params.actor.uid,
      actorEmail: params.actor.email,
      action: 'create',
      entityType: 'directorProfiles',
      entityId: cleanUid,
      summary: `Linked existing Firebase user ${cleanEmail} as Director.`,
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

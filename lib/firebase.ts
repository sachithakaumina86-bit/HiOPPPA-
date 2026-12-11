import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let persistencePromise: Promise<void> | null = null;

export function ensureAuthPersistence(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch((err) => {
      console.warn('Unable to configure Firebase Auth local persistence:', err);
    });
  }
  return persistencePromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export type FirestoreFailureCategory =
  | 'authentication'
  | 'permissions'
  | 'validation'
  | 'precondition'
  | 'not-found'
  | 'conflict'
  | 'quota'
  | 'unavailable'
  | 'timeout'
  | 'storage'
  | 'configuration'
  | 'unknown';

export interface FirestoreErrorInfo {
  error: string;
  code: string;
  category: FirestoreFailureCategory;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    isSignedIn: boolean;
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
    }[];
  };
}

export class FirestoreOperationError extends Error {
  code: string;
  originalMessage: string;
  category: FirestoreFailureCategory;
  operationType: OperationType;
  path: string | null;
  isFirebaseError = true;

  constructor(params: {
    userMessage: string;
    code: string;
    originalMessage: string;
    category: FirestoreFailureCategory;
    operationType: OperationType;
    path: string | null;
  }) {
    super(params.userMessage);
    this.name = 'FirestoreOperationError';
    this.code = params.code;
    this.originalMessage = params.originalMessage;
    this.category = params.category;
    this.operationType = params.operationType;
    this.path = params.path;
  }
}

const KNOWN_FIREBASE_CODE_PREFIXES = ['firestore/', 'auth/', 'storage/', 'app/', 'functions/'];
const KNOWN_FIRESTORE_STATUS_CODES = new Set([
  'permission-denied',
  'unauthenticated',
  'invalid-argument',
  'failed-precondition',
  'not-found',
  'already-exists',
  'aborted',
  'resource-exhausted',
  'unavailable',
  'deadline-exceeded',
  'cancelled',
  'internal',
  'data-loss',
  'out-of-range',
  'unimplemented',
  'unknown',
]);

function maskEmailForLog(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  return `${local.slice(0, 2)}***${domain}`;
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/(bearer\s+)[a-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/((?:id_?token|access_?token|refresh_?token|api_?key|secret|password|private_?key)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]');
}

function extractErrorCodeAndMessage(error: unknown): {
  code: string;
  message: string;
  name: string;
  isFirebaseError: boolean;
} {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : '';
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').trim()
      : '';
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : '';

  const normalizedCode = rawCode.toLowerCase();
  const shortCode = normalizedCode.includes('/')
    ? normalizedCode.split('/').slice(1).join('/')
    : normalizedCode;

  const isFirebaseError =
    name === 'FirebaseError' ||
    KNOWN_FIREBASE_CODE_PREFIXES.some((prefix) => normalizedCode.startsWith(prefix)) ||
    KNOWN_FIRESTORE_STATUS_CODES.has(shortCode) ||
    rawMessage.toLowerCase().includes('missing or insufficient permissions') ||
    rawMessage.toLowerCase().includes('client is offline');

  return {
    code: rawCode || (isFirebaseError ? 'unknown' : ''),
    message: redactSensitiveText(rawMessage || 'Unknown database error'),
    name,
    isFirebaseError,
  };
}

function categorizeFirebaseFailure(code: string, message: string): FirestoreFailureCategory {
  const lower = `${code} ${message}`.toLowerCase();
  if (lower.includes('unauthenticated') || lower.includes('auth/') || lower.includes('requires-recent-login')) {
    return 'authentication';
  }
  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('storage/unauthorized')
  ) {
    return 'permissions';
  }
  if (lower.includes('invalid-argument') || lower.includes('out-of-range')) {
    return 'validation';
  }
  if (lower.includes('failed-precondition')) {
    return 'precondition';
  }
  if (lower.includes('not-found') || lower.includes('storage/object-not-found')) {
    return 'not-found';
  }
  if (lower.includes('already-exists') || lower.includes('aborted')) {
    return 'conflict';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'quota';
  }
  if (lower.includes('deadline-exceeded')) {
    return 'timeout';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline') || lower.includes('network')) {
    return 'unavailable';
  }
  if (lower.includes('storage/')) {
    return 'storage';
  }
  if (lower.includes('app/') || lower.includes('configuration') || lower.includes('api-key')) {
    return 'configuration';
  }
  return 'unknown';
}

function toSafeFirestoreUserMessage(
  category: FirestoreFailureCategory,
  code: string
): string {
  const lowerCode = code.toLowerCase();
  if (category === 'permissions') {
    return 'You do not have permission to perform this database operation.';
  }
  if (category === 'authentication') {
    return 'Your session has expired or is unauthenticated. Please sign in again.';
  }
  if (category === 'validation') {
    return 'Some submitted values could not be accepted by the database. Please review your input and try again.';
  }
  if (category === 'precondition') {
    return 'This operation could not be completed because a required database state or index is missing.';
  }
  if (category === 'not-found') {
    return 'The target database record could not be found.';
  }
  if (category === 'conflict') {
    return lowerCode.includes('already-exists')
      ? 'A record with this identifier already exists.'
      : 'A concurrent update conflicted with this save. Please refresh and try again.';
  }
  if (category === 'quota') {
    return 'Database usage limit reached temporarily. Please try again later or contact support.';
  }
  if (category === 'timeout') {
    return 'The database request timed out. Please check your connection and try again.';
  }
  if (category === 'unavailable') {
    return 'Database service is temporarily unreachable. Please check your connection and try again.';
  }
  if (category === 'configuration') {
    return 'Database configuration is incomplete or unavailable.';
  }
  return 'Unable to save changes to the database right now. Please try again.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (error instanceof FirestoreOperationError) {
    throw error;
  }

  const { code, message, isFirebaseError } = extractErrorCodeAndMessage(error);
  const isDev = process.env.NODE_ENV !== 'production';

  // Preserve domain & business validation errors thrown before/inside transactions
  if (!isFirebaseError && error instanceof Error) {
    if (isDev) {
      console.warn(`[Validation Error] ${operationType} ${path || 'unknown-path'}:`, message);
    }
    throw error;
  }

  const category = categorizeFirebaseFailure(code, message);
  const currentUser = auth.currentUser;
  const diagnostic: FirestoreErrorInfo = {
    error: isDev ? message : `Firestore ${category} failure`,
    code: code || 'unknown',
    category,
    operationType,
    path,
    authInfo: {
      isSignedIn: Boolean(currentUser),
      userId: currentUser?.uid || null,
      email: isDev ? maskEmailForLog(currentUser?.email) : null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId || null,
      providerInfo:
        currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
        })) || [],
    },
  };

  if (isDev) {
    console.error('[Firestore Error]', JSON.stringify(diagnostic, null, 2));
  } else {
    console.error('[Firestore Error]', {
      operationType: diagnostic.operationType,
      path: diagnostic.path,
      code: diagnostic.code,
      category: diagnostic.category,
    });
  }

  throw new FirestoreOperationError({
    userMessage: toSafeFirestoreUserMessage(category, code),
    code: diagnostic.code,
    originalMessage: message,
    category,
    operationType,
    path,
  });
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested || typeof window === 'undefined') {
    return;
  }
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'websiteSettings', 'main'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
    }
  }
}

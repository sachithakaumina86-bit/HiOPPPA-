import crypto from 'node:crypto';
import { OWNER_EMAIL, OWNER_FIREBASE_UID } from '@/lib/cms-defaults';
import {
  createDefaultDirectorPermissions,
  sanitizeDirectorPermissions,
} from '@/lib/rbac';
import {
  DirectorModuleKey,
  DirectorPermissions,
  DirectorProfile,
  ModulePermissionSet,
} from '@/lib/types';
import firebaseConfig from '../firebase-applet-config.json';

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirestoreRestValue {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

export interface VerifiedTokenClaims {
  uid: string;
  email: string;
  name?: string;
}

export type TokenVerificationResult =
  | { status: 'ok'; user: VerifiedTokenClaims }
  | { status: 'invalid' }
  | { status: 'error' };

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let cachedCerts: CertCache | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 60 ? parsed : 3600;
}

async function getFirebasePublicCerts(
  forceRefresh = false
): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }

  try {
    const res = await fetch(GOOGLE_CERTS_URL, { cache: 'no-store' });
    if (!res.ok) {
      return cachedCerts?.certs || null;
    }
    const json = (await res.json()) as Record<string, string>;
    if (!json || typeof json !== 'object') {
      return cachedCerts?.certs || null;
    }
    const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
    cachedCerts = {
      certs: json,
      expiresAtMs: now + maxAgeSec * 1000,
    };
    return json;
  } catch {
    return cachedCerts?.certs || null;
  }
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function verifyFirebaseJwtCryptographic(
  idToken: string
): Promise<TokenVerificationResult> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return { status: 'invalid' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (!header || !payload) {
    return { status: 'invalid' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { status: 'invalid' };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;

  if (
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSeconds ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSeconds + 300 ||
    (typeof payload.auth_time === 'number' && payload.auth_time > nowSeconds + 300) ||
    payload.aud !== firebaseConfig.projectId ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128
  ) {
    return { status: 'invalid' };
  }

  let certs = await getFirebasePublicCerts(false);
  let certPem = certs?.[header.kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs?.[header.kid];
  }

  if (!certs) {
    return { status: 'error' };
  }

  if (!certPem) {
    return { status: 'invalid' };
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(signatureB64, 'base64url');
    const isValidSignature = verifier.verify(certPem, signature);
    if (!isValidSignature) {
      return { status: 'invalid' };
    }
  } catch {
    return { status: 'invalid' };
  }

  return {
    status: 'ok',
    user: {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : undefined,
    },
  };
}

export async function verifyWithIdentityToolkit(
  idToken: string
): Promise<TokenVerificationResult> {
  try {
    const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    });

    if (res.status === 400 || res.status === 401) {
      return { status: 'invalid' };
    }
    if (!res.ok) {
      return { status: 'error' };
    }

    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        disabled?: boolean;
      }>;
    };

    const user = data.users?.[0];
    if (!user?.localId || user.disabled) {
      return { status: 'invalid' };
    }

    return {
      status: 'ok',
      user: {
        uid: user.localId,
        email: user.email || '',
        name: user.displayName,
      },
    };
  } catch {
    return { status: 'error' };
  }
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<TokenVerificationResult> {
  if (!idToken || idToken.length > 8192 || !JWT_PATTERN.test(idToken)) {
    return { status: 'invalid' };
  }

  const cryptoResult = await verifyFirebaseJwtCryptographic(idToken);
  if (cryptoResult.status === 'invalid') {
    return { status: 'invalid' };
  }

  const restResult = await verifyWithIdentityToolkit(idToken);
  if (restResult.status === 'invalid') {
    return { status: 'invalid' };
  }

  if (restResult.status === 'ok') {
    return { status: 'ok', user: restResult.user };
  }
  if (cryptoResult.status === 'ok') {
    return { status: 'ok', user: cryptoResult.user };
  }

  return { status: 'error' };
}

export function isVerifiedOwner(claims: VerifiedTokenClaims): boolean {
  const normalizedEmail = claims.email.trim().toLowerCase();
  return (
    claims.uid === OWNER_FIREBASE_UID &&
    normalizedEmail === OWNER_EMAIL.toLowerCase()
  );
}

/**
 * Legacy single-director fallback lookup — strictly FAILS CLOSED on missing docs,
 * 403 errors, or network outages.
 */
export async function resolveDirectorAccessConfig(idToken: string): Promise<{
  found: boolean;
  email: string;
  displayName: string;
  active: boolean;
}> {
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/workspaceAccess/director`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        found: false,
        email: '',
        displayName: '',
        active: false,
      };
    }

    const docData = (await res.json()) as {
      fields?: Record<string, FirestoreRestValue>;
    };
    const configuredEmail = docData.fields?.email?.stringValue?.trim().toLowerCase() || '';
    const displayName = docData.fields?.displayName?.stringValue?.trim() || 'HI OPPA Director';
    const active = docData.fields?.active?.booleanValue === true;

    return {
      found: Boolean(configuredEmail),
      email: configuredEmail,
      displayName,
      active,
    };
  } catch {
    return {
      found: false,
      email: '',
      displayName: '',
      active: false,
    };
  }
}

function decodeRestPermissions(
  permMap?: FirestoreRestValue
): Partial<Record<DirectorModuleKey, Partial<ModulePermissionSet>>> | null {
  const fields = permMap?.mapValue?.fields;
  if (!fields) return null;
  const out: Partial<Record<DirectorModuleKey, Partial<ModulePermissionSet>>> = {};
  for (const [modKey, modVal] of Object.entries(fields)) {
    const modFields = modVal.mapValue?.fields;
    if (!modFields) continue;
    out[modKey as DirectorModuleKey] = {
      view: modFields.view?.booleanValue === true,
      create: modFields.create?.booleanValue === true,
      edit: modFields.edit?.booleanValue === true,
      delete: modFields.delete?.booleanValue === true,
      approve: modFields.approve?.booleanValue === true,
      export: modFields.export?.booleanValue === true,
    };
  }
  return out;
}

export async function resolveDirectorProfile(
  idToken: string,
  uid: string,
  email: string
): Promise<{
  authorized: boolean;
  profile: DirectorProfile | null;
  permissions: DirectorPermissions | null;
}> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!uid || !normalizedEmail) {
    return { authorized: false, profile: null, permissions: null };
  }

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/directorProfiles/${encodeURIComponent(uid)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });

    if (res.ok) {
      const docData = (await res.json()) as {
        fields?: Record<string, FirestoreRestValue>;
      };
      const fields = docData.fields || {};
      const docUid = fields.uid?.stringValue?.trim() || uid;
      const docEmail = fields.email?.stringValue?.trim().toLowerCase() || '';
      const docRole = fields.role?.stringValue?.trim() || '';
      const active = fields.active?.booleanValue === true;

      if (docUid !== uid || docEmail !== normalizedEmail || docRole !== 'director' || !active) {
        return { authorized: false, profile: null, permissions: null };
      }

      const permissions = sanitizeDirectorPermissions(decodeRestPermissions(fields.permissions));
      const profile: DirectorProfile = {
        uid,
        email: normalizedEmail,
        displayName: fields.displayName?.stringValue?.trim() || 'HI OPPA Director',
        role: 'director',
        active: true,
        phone: fields.phone?.stringValue?.trim() || '',
        department: fields.department?.stringValue?.trim() || 'Operations',
        permissions,
        createdByUid: fields.createdByUid?.stringValue?.trim() || OWNER_FIREBASE_UID,
        createdByEmail: fields.createdByEmail?.stringValue?.trim() || OWNER_EMAIL,
        lastLoginAt: fields.lastLoginAt?.stringValue || fields.lastLoginAt?.timestampValue,
        createdAt: fields.createdAt?.timestampValue,
        updatedAt: fields.updatedAt?.timestampValue,
      };
      return { authorized: true, profile, permissions };
    }

    // Legacy single-director fallback ONLY if document is explicitly 404 (not created in Phase 2 yet)
    if (res.status === 404) {
      const legacy = await resolveDirectorAccessConfig(idToken);
      if (legacy.found && legacy.active && legacy.email === normalizedEmail) {
        const permissions = createDefaultDirectorPermissions();
        const profile: DirectorProfile = {
          uid,
          email: normalizedEmail,
          displayName: legacy.displayName || 'HI OPPA Director',
          role: 'director',
          active: true,
          department: 'Operations',
          permissions,
          createdByUid: OWNER_FIREBASE_UID,
          createdByEmail: OWNER_EMAIL,
        };
        return { authorized: true, profile, permissions };
      }
    }

    return { authorized: false, profile: null, permissions: null };
  } catch {
    return { authorized: false, profile: null, permissions: null };
  }
}

export function extractBearerToken(headerValue: string | null): string {
  if (!headerValue) return '';
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || '';
}

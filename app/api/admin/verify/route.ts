import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_DIRECTOR_EMAIL,
  OWNER_EMAIL,
  OWNER_FIREBASE_UID,
} from '@/lib/cms-defaults';
import firebaseConfig from '../../../../firebase-applet-config.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirestoreFieldValue {
  stringValue?: string;
  booleanValue?: boolean;
}

interface VerifiedTokenClaims {
  uid: string;
  email: string;
  name?: string;
}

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

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string> | null> {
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

async function verifyFirebaseJwtCryptographic(
  idToken: string
): Promise<{ status: 'ok'; user: VerifiedTokenClaims } | { status: 'invalid' } | { status: 'error' }> {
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

async function verifyWithIdentityToolkit(
  idToken: string
): Promise<{ status: 'ok'; user: VerifiedTokenClaims } | { status: 'invalid' } | { status: 'error' }> {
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

async function resolveDirectorAccessConfig(idToken: string): Promise<{
  email: string;
  displayName: string;
  active: boolean;
}> {
  const envEmail = (process.env.DIRECTOR_ALLOWED_EMAIL || '').trim().toLowerCase();
  const fallbackEmail = envEmail || DEFAULT_DIRECTOR_EMAIL.toLowerCase();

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
        email: fallbackEmail,
        displayName: 'HI OPPA Director',
        active: true,
      };
    }

    const docData = (await res.json()) as {
      fields?: Record<string, FirestoreFieldValue>;
    };
    const configuredEmail = docData.fields?.email?.stringValue?.trim().toLowerCase();
    const displayName = docData.fields?.displayName?.stringValue?.trim() || 'HI OPPA Director';
    const active = docData.fields?.active?.booleanValue;

    return {
      email: configuredEmail || fallbackEmail,
      displayName,
      active: active !== false,
    };
  } catch {
    return {
      email: fallbackEmail,
      displayName: 'HI OPPA Director',
      active: true,
    };
  }
}

export async function POST(req: NextRequest) {
  try {
    let idToken = '';

    try {
      const contentType = req.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const body = (await req.json()) as { idToken?: unknown };
        if (typeof body?.idToken === 'string') {
          idToken = body.idToken.trim();
        }
      }
    } catch {
      // Ignore malformed JSON body and fall back to Authorization header if provided
    }

    if (!idToken) {
      const authHeader = req.headers.get('authorization') || '';
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      idToken = match?.[1]?.trim() || '';
    }

    if (!idToken || idToken.length > 8192 || !JWT_PATTERN.test(idToken)) {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'missing_or_invalid_token',
          message: 'Authentication required. Please sign in to continue.',
        },
        { status: 401 }
      );
    }

    // 1. Cryptographically verify the Firebase ID token using Google's official X.509 certificates
    const cryptoResult = await verifyFirebaseJwtCryptographic(idToken);
    if (cryptoResult.status === 'invalid') {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'invalid_session',
          message: 'Your Firebase session is invalid or expired. Please sign in again.',
        },
        { status: 401 }
      );
    }

    // 2. Verify live account status (not disabled/deleted) via Firebase Auth REST API
    const restResult = await verifyWithIdentityToolkit(idToken);
    if (restResult.status === 'invalid') {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'invalid_session',
          message: 'Your Firebase session is invalid or expired. Please sign in again.',
        },
        { status: 401 }
      );
    }

    let verified: VerifiedTokenClaims | null = null;
    if (restResult.status === 'ok') {
      verified = restResult.user;
    } else if (cryptoResult.status === 'ok') {
      verified = cryptoResult.user;
    }

    if (!verified) {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'verification_unavailable',
          message: 'Unable to verify Firebase session right now. Please try again in a moment.',
        },
        { status: 503 }
      );
    }

    const normalizedEmail = verified.email.trim().toLowerCase();

    if (verified.uid === OWNER_FIREBASE_UID && normalizedEmail === OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json({
        authorized: true,
        role: 'owner',
        owner: {
          uid: verified.uid,
          email: verified.email || OWNER_EMAIL,
          displayName: verified.name || 'HI OPPA Owner',
          role: 'owner',
        },
      });
    }

    const directorConfig = await resolveDirectorAccessConfig(idToken);
    if (
      directorConfig.active &&
      normalizedEmail &&
      normalizedEmail === directorConfig.email &&
      verified.uid !== OWNER_FIREBASE_UID
    ) {
      return NextResponse.json({
        authorized: true,
        role: 'director',
        owner: {
          uid: verified.uid,
          email: verified.email || directorConfig.email,
          displayName: verified.name || directorConfig.displayName,
          role: 'director',
        },
      });
    }

    return NextResponse.json(
      {
        authorized: false,
        reason: 'unauthorized_account',
        message:
          'Access denied: only the authorized HI OPPA Owner or Director account may access internal workspaces.',
      },
      { status: 403 }
    );
  } catch (err) {
    console.error('Unexpected /api/admin/verify error:', err);
    return NextResponse.json(
      {
        authorized: false,
        reason: 'verification_error',
        message: 'Unable to complete server-side verification. Please try again.',
      },
      { status: 500 }
    );
  }
}

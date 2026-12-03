import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_DIRECTOR_EMAIL,
  OWNER_EMAIL,
  OWNER_FIREBASE_UID,
} from '@/lib/cms-defaults';
import { getFirebaseAdminAuth } from '@/lib/firebase-admin';
import firebaseConfig from '../../../../firebase-applet-config.json';

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

interface FirestoreFieldValue {
  stringValue?: string;
  booleanValue?: boolean;
}

interface VerifiedTokenClaims {
  uid: string;
  email: string;
  name?: string;
}

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: string }).code || '');
  }
  return '';
}

function isTokenRejectionCode(code: string): boolean {
  return (
    code.includes('id-token-expired') ||
    code.includes('id-token-revoked') ||
    code.includes('argument-error') ||
    code.includes('invalid-id-token') ||
    code.includes('user-disabled')
  );
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function verifyWithIdentityToolkit(
  idToken: string
): Promise<{ status: 'ok'; user: VerifiedTokenClaims } | { status: 'invalid' } | { status: 'error' }> {
  const payload = decodeJwtPayload(idToken);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (
    !payload ||
    payload.aud !== firebaseConfig.projectId ||
    payload.iss !== expectedIssuer
  ) {
    return { status: 'invalid' };
  }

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

    let verified: VerifiedTokenClaims | null = null;

    try {
      const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
      verified = {
        uid: decoded.uid,
        email: decoded.email || '',
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
      };
    } catch (adminErr) {
      const code = getFirebaseErrorCode(adminErr);
      if (isTokenRejectionCode(code)) {
        return NextResponse.json(
          {
            authorized: false,
            reason: 'invalid_session',
            message: 'Your Firebase session is invalid or expired. Please sign in again.',
          },
          { status: 401 }
        );
      }

      const fallback = await verifyWithIdentityToolkit(idToken);
      if (fallback.status === 'invalid') {
        return NextResponse.json(
          {
            authorized: false,
            reason: 'invalid_session',
            message: 'Your Firebase session is invalid or expired. Please sign in again.',
          },
          { status: 401 }
        );
      }
      if (fallback.status === 'ok') {
        verified = fallback.user;
      } else {
        console.error('Firebase verification unavailable:', adminErr);
        return NextResponse.json(
          {
            authorized: false,
            reason: 'verification_unavailable',
            message: 'Unable to verify Firebase session right now. Please try again in a moment.',
          },
          { status: 503 }
        );
      }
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

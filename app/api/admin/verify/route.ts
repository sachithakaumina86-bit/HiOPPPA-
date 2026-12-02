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

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: string }).code || '');
  }
  return '';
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

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
    const normalizedEmail = (decoded.email || '').trim().toLowerCase();

    if (decoded.uid === OWNER_FIREBASE_UID && normalizedEmail === OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json({
        authorized: true,
        role: 'owner',
        owner: {
          uid: decoded.uid,
          email: decoded.email || OWNER_EMAIL,
          displayName: typeof decoded.name === 'string' ? decoded.name : 'HI OPPA Owner',
          role: 'owner',
        },
      });
    }

    const directorConfig = await resolveDirectorAccessConfig(idToken);
    if (
      directorConfig.active &&
      normalizedEmail &&
      normalizedEmail === directorConfig.email &&
      decoded.uid !== OWNER_FIREBASE_UID
    ) {
      return NextResponse.json({
        authorized: true,
        role: 'director',
        owner: {
          uid: decoded.uid,
          email: decoded.email || directorConfig.email,
          displayName:
            typeof decoded.name === 'string' && decoded.name
              ? decoded.name
              : directorConfig.displayName,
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
    const code = getFirebaseErrorCode(err);
    if (
      code.includes('id-token-expired') ||
      code.includes('id-token-revoked') ||
      code.includes('argument-error') ||
      code.includes('invalid-id-token')
    ) {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'invalid_session',
          message: 'Your Firebase session is invalid or expired. Please sign in again.',
        },
        { status: 401 }
      );
    }

    console.error('Firebase Admin verifyIdToken error:', err);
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

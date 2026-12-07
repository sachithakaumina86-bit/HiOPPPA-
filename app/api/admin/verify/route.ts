import { NextRequest, NextResponse } from 'next/server';
import { OWNER_EMAIL } from '@/lib/cms-defaults';
import { createFullOwnerPermissions } from '@/lib/rbac';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from '@/lib/verify-owner-token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
      idToken = extractBearerToken(req.headers.get('authorization'));
    }

    if (!idToken) {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'missing_or_invalid_token',
          message: 'Authentication required. Please sign in to continue.',
        },
        { status: 401 }
      );
    }

    const verification = await verifyFirebaseIdToken(idToken);
    if (verification.status === 'invalid') {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'invalid_session',
          message: 'Your Firebase session is invalid or expired. Please sign in again.',
        },
        { status: 401 }
      );
    }

    if (verification.status === 'error') {
      return NextResponse.json(
        {
          authorized: false,
          reason: 'verification_unavailable',
          message: 'Unable to verify Firebase session right now. Please try again in a moment.',
        },
        { status: 503 }
      );
    }

    const verified = verification.user;
    const normalizedEmail = verified.email.trim().toLowerCase();

    if (isVerifiedOwner(verified)) {
      return NextResponse.json({
        authorized: true,
        role: 'owner',
        owner: {
          uid: verified.uid,
          email: verified.email || OWNER_EMAIL,
          displayName: verified.name || 'HI OPPA Owner',
          role: 'owner',
        },
        permissions: createFullOwnerPermissions(),
      });
    }

    const directorResult = await resolveDirectorProfile(idToken, verified.uid, normalizedEmail);
    if (directorResult.authorized && directorResult.profile) {
      return NextResponse.json({
        authorized: true,
        role: 'director',
        owner: {
          uid: verified.uid,
          email: verified.email || directorResult.profile.email,
          displayName: directorResult.profile.displayName || verified.name || 'HI OPPA Director',
          role: 'director',
        },
        directorProfile: directorResult.profile,
        permissions: directorResult.permissions,
      });
    }

    return NextResponse.json(
      {
        authorized: false,
        reason: 'unauthorized_account',
        message:
          'Access denied: only an active authorized HI OPPA Owner or Director account may access internal workspaces.',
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

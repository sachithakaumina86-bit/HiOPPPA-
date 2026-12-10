import { NextRequest, NextResponse } from 'next/server';
import { hasAllowedReceiptMagicBytes } from '@/lib/expense-validation';
import { hasModulePermission } from '@/lib/rbac';
import { containsMarkupSignature } from '@/lib/security';
import { PermissionAction } from '@/lib/types';
import {
  extractBearerToken,
  isVerifiedOwner,
  resolveDirectorProfile,
  verifyFirebaseIdToken,
} from '@/lib/verify-owner-token';
import firebaseConfig from '../../../../firebase-applet-config.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const SAFE_RECEIPT_PATH_PATTERN = /^expense-receipts\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9._-]{1,180}$/;
const ALLOWED_RECEIPT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

function isValidReceiptStoragePath(path: string): boolean {
  return (
    SAFE_RECEIPT_PATH_PATTERN.test(path) &&
    !path.includes('..') &&
    path.length <= 320
  );
}

async function requireExpenseToken(
  req: NextRequest,
  action: PermissionAction
): Promise<
  | { ok: true; idToken: string; isOwner: boolean }
  | { ok: false; response: NextResponse }
> {
  const idToken = extractBearerToken(req.headers.get('authorization'));
  if (!idToken) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const verification = await verifyFirebaseIdToken(idToken);
  if (verification.status !== 'ok') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  if (isVerifiedOwner(verification.user)) {
    return { ok: true, idToken, isOwner: true };
  }

  const dirAccess = await resolveDirectorProfile(
    idToken,
    verification.user.uid,
    verification.user.email
  );
  if (
    !dirAccess.authorized ||
    !dirAccess.profile ||
    !hasModulePermission('director', dirAccess.profile, 'expenses', action)
  ) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  return { ok: true, idToken, isOwner: false };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireExpenseToken(req, 'create');
    if (!auth.ok) return auth.response;

    const formData = await req.formData();
    const file = formData.get('file');
    const storagePathRaw = formData.get('storagePath');

    if (!(file instanceof File) || typeof storagePathRaw !== 'string') {
      return NextResponse.json(
        { uploaded: false, error: 'Missing file or storage path.' },
        { status: 400 }
      );
    }

    const storagePath = storagePathRaw.trim();
    if (!isValidReceiptStoragePath(storagePath)) {
      return NextResponse.json(
        { uploaded: false, error: 'Invalid receipt storage path.' },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { uploaded: false, error: 'Receipt size must be between 1 byte and 10 MB.' },
        { status: 400 }
      );
    }

    const mimeType = (file.type || '').trim().toLowerCase();
    if (!ALLOWED_RECEIPT_TYPES.has(mimeType)) {
      return NextResponse.json(
        { uploaded: false, error: 'Only PDF, JPG, JPEG, and PNG receipts are supported.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    if (containsMarkupSignature(bytes) || !hasAllowedReceiptMagicBytes(bytes, mimeType)) {
      return NextResponse.json(
        { uploaded: false, error: 'Invalid or unsafe receipt file signature.' },
        { status: 400 }
      );
    }

    const bucket = firebaseConfig.storageBucket;
    if (!bucket) {
      return NextResponse.json(
        { uploaded: false, error: 'Firebase Storage bucket is not configured.' },
        { status: 500 }
      );
    }

    const normalizedType = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    const uploadEndpoint = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
      bucket
    )}/o?uploadType=media&name=${encodeURIComponent(storagePath)}`;

    const upstreamRes = await fetch(uploadEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Firebase ${auth.idToken}`,
        'Content-Type': normalizedType,
      },
      body: arrayBuffer,
      signal: AbortSignal.timeout(15000),
    });

    if (!upstreamRes.ok) {
      return NextResponse.json(
        {
          uploaded: false,
          storageDeniedForDirector: !auth.isOwner && upstreamRes.status === 403,
          error: `Storage rejected upload (HTTP ${upstreamRes.status}).`,
        },
        { status: upstreamRes.status === 403 ? 403 : 502 }
      );
    }

    const metadata = (await upstreamRes.json()) as {
      name?: string;
      downloadTokens?: string;
    };

    const objectName = metadata.name || storagePath;
    return NextResponse.json({
      uploaded: true,
      storagePath: objectName,
      contentType: normalizedType,
      sizeBytes: file.size,
    });
  } catch {
    return NextResponse.json(
      { uploaded: false, error: 'Unable to upload receipt document.' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireExpenseToken(req, 'view');
    if (!auth.ok) return auth.response;

    const storagePath = (req.nextUrl.searchParams.get('path') || '').trim();
    const fileName = (req.nextUrl.searchParams.get('name') || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '_');
    const download = req.nextUrl.searchParams.get('download') === '1';

    if (!isValidReceiptStoragePath(storagePath)) {
      return NextResponse.json({ error: 'Invalid receipt path.' }, { status: 400 });
    }

    const bucket = firebaseConfig.storageBucket;
    if (!bucket) {
      return NextResponse.json({ error: 'Storage unconfigured.' }, { status: 500 });
    }

    const mediaUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
      bucket
    )}/o/${encodeURIComponent(storagePath)}?alt=media`;

    const upstream = await fetch(mediaUrl, {
      headers: {
        Authorization: `Firebase ${auth.idToken}`,
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: 'Unable to retrieve receipt from Storage.' },
        { status: upstream.status === 404 ? 404 : 502 }
      );
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const body = await upstream.arrayBuffer();

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Receipt retrieval failed.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireExpenseToken(req, 'delete');
    if (!auth.ok) return auth.response;

    const storagePath = (req.nextUrl.searchParams.get('path') || '').trim();
    if (!isValidReceiptStoragePath(storagePath)) {
      return NextResponse.json({ deleted: false, error: 'Invalid receipt path.' }, { status: 400 });
    }

    const bucket = firebaseConfig.storageBucket;
    if (!bucket) {
      return NextResponse.json({ deleted: false, error: 'Storage unconfigured.' }, { status: 500 });
    }

    const deleteUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
      bucket
    )}/o/${encodeURIComponent(storagePath)}`;

    const upstream = await fetch(deleteUrl, {
      method: 'DELETE',
      headers: {
        Authorization: `Firebase ${auth.idToken}`,
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok && upstream.status !== 404) {
      return NextResponse.json(
        { deleted: false, error: `Storage delete failed (HTTP ${upstream.status}).` },
        { status: 502 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ deleted: false, error: 'Unable to delete receipt.' }, { status: 500 });
  }
}

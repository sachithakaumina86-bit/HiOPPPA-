import { NextRequest, NextResponse } from 'next/server';
import {
  containsMarkupSignature,
  hasAllowedMediaMagicBytes,
} from '@/lib/security';
import {
  extractBearerToken,
  isVerifiedOwner,
  verifyFirebaseIdToken,
} from '@/lib/verify-owner-token';
import firebaseConfig from '../../../../firebase-applet-config.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SAFE_STORAGE_PATH_PATTERN = /^cms-media\/[a-zA-Z0-9_-]{1,64}\/[a-zA-Z0-9._-]{1,160}$/;
const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export async function POST(req: NextRequest) {
  try {
    const idToken = extractBearerToken(req.headers.get('authorization'));
    if (!idToken) {
      return NextResponse.json({ uploaded: false, error: 'Unauthorized' }, { status: 401 });
    }

    const verification = await verifyFirebaseIdToken(idToken);
    if (verification.status !== 'ok' || !isVerifiedOwner(verification.user)) {
      return NextResponse.json({ uploaded: false, error: 'Forbidden' }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const storagePathRaw = formData.get('storagePath');

    if (!(file instanceof File) || typeof storagePathRaw !== 'string') {
      return NextResponse.json({ uploaded: false, error: 'Missing file or path.' }, { status: 400 });
    }

    const storagePath = storagePathRaw.trim();
    if (
      !SAFE_STORAGE_PATH_PATTERN.test(storagePath) ||
      storagePath.includes('..') ||
      storagePath.length > 260
    ) {
      return NextResponse.json({ uploaded: false, error: 'Invalid storage path.' }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ uploaded: false, error: 'File size out of bounds.' }, { status: 400 });
    }

    const mimeType = (file.type || '').trim().toLowerCase();
    if (!ALLOWED_UPLOAD_TYPES.has(mimeType)) {
      return NextResponse.json({ uploaded: false, error: 'Unsupported media type.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    if (containsMarkupSignature(bytes) || !hasAllowedMediaMagicBytes(bytes, mimeType)) {
      return NextResponse.json(
        { uploaded: false, error: 'Invalid or unsafe media file signature.' },
        { status: 400 }
      );
    }

    const bucket = firebaseConfig.storageBucket;
    if (!bucket) {
      return NextResponse.json({ uploaded: false, reason: 'storage_unconfigured' });
    }

    const uploadEndpoint = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
      bucket
    )}/o?uploadType=media&name=${encodeURIComponent(storagePath)}`;

    const upstreamRes = await fetch(uploadEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Firebase ${idToken}`,
        'Content-Type': mimeType,
      },
      body: arrayBuffer,
      signal: AbortSignal.timeout(12000),
    });

    if (!upstreamRes.ok) {
      return NextResponse.json({
        uploaded: false,
        reason: `storage_http_${upstreamRes.status}`,
      });
    }

    const metadata = (await upstreamRes.json()) as {
      name?: string;
      downloadTokens?: string;
    };
    const objectName = metadata.name || storagePath;
    const token = metadata.downloadTokens?.split(',')[0]?.trim();
    const url = token
      ? `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}?alt=media&token=${encodeURIComponent(token)}`
      : `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}?alt=media`;

    return NextResponse.json({
      uploaded: true,
      url,
      storagePath: objectName,
    });
  } catch {
    return NextResponse.json(
      {
        uploaded: false,
        reason: 'storage_request_failed',
      },
      { status: 500 }
    );
  }
}

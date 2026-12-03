import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '../../../../firebase-applet-config.json';

export const runtime = 'nodejs';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_IMAGE_MIME = /^image\/(webp|jpeg|jpg|png|gif|avif)$/i;

interface FirestorePublicMediaResponse {
  fields?: {
    contentType?: { stringValue?: string };
    dataBase64?: { stringValue?: string };
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !SAFE_ID_PATTERN.test(id)) {
    return NextResponse.json({ error: 'Invalid media ID.' }, { status: 400 });
  }

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/publicMedia/${encodeURIComponent(id)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
    });

    if (res.status === 404) {
      return NextResponse.json({ error: 'Media asset not found.' }, { status: 404 });
    }

    if (!res.ok) {
      return NextResponse.json({ error: 'Unable to load media asset.' }, { status: 502 });
    }

    const doc = (await res.json()) as FirestorePublicMediaResponse;
    const contentType = doc.fields?.contentType?.stringValue || 'image/webp';
    const dataBase64 = doc.fields?.dataBase64?.stringValue || '';

    if (!dataBase64 || !SAFE_IMAGE_MIME.test(contentType)) {
      return NextResponse.json({ error: 'Malformed media payload.' }, { status: 404 });
    }

    const buffer = Buffer.from(dataBase64, 'base64');
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to serve media asset.' }, { status: 500 });
  }
}

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export const ALLOWED_MEDIA_MIME_TYPES = new Set([
  ...ALLOWED_IMAGE_MIME_TYPES,
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export function inferMimeTypeFromFile(file: File): string {
  const rawType = (file.type || '').trim().toLowerCase();
  if (rawType === 'image/pjpeg' || rawType === 'image/jpg') return 'image/jpeg';
  if (rawType === 'image/x-png') return 'image/png';
  if (ALLOWED_MEDIA_MIME_TYPES.has(rawType)) return rawType;

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  if (lowerName.endsWith('.avif')) return 'image/avif';
  if (lowerName.endsWith('.mp4')) return 'video/mp4';
  if (lowerName.endsWith('.webm')) return 'video/webm';
  if (lowerName.endsWith('.mov')) return 'video/quicktime';
  return rawType;
}

/**
 * Unwraps common Google Images, Google Drive, and Facebook wrapper links into
 * direct image URLs and ensures clean HTTPS formatting.
 */
export function normalizeExternalImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('blob:') || trimmed.startsWith('/api/')) {
    return trimmed;
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  if (/^(javascript|vbscript|data|file):/i.test(trimmed)) {
    return '';
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate) && /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const host = parsed.hostname.toLowerCase();

    // Unwrap Google Images search result URLs (?imgurl=...)
    if (
      (host === 'www.google.com' ||
        host === 'google.com' ||
        host.endsWith('.google.com') ||
        host.includes('.google.')) &&
      (parsed.pathname === '/imgres' || parsed.pathname === '/url')
    ) {
      const inner =
        parsed.searchParams.get('imgurl') ||
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('q');
      if (inner && /^https?:\/\//i.test(inner)) {
        return normalizeExternalImageUrl(inner);
      }
    }

    // Convert Google Drive sharing links to direct high-res CDN image URLs
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || parsed.searchParams.get('id');
      if (id && /^[a-zA-Z0-9_-]{10,}$/.test(id)) {
        return `https://lh3.googleusercontent.com/d/${id}=w1600`;
      }
    }

    return parsed.toString();
  } catch {
    return '';
  }
}

export function isProxyEligibleUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/api/image-proxy')
  ) {
    return false;
  }
  return /^https?:\/\//i.test(trimmed);
}

export function getProxiedImageUrl(url: string): string {
  const normalized = normalizeExternalImageUrl(url);
  if (!normalized || normalized.startsWith('/api/image-proxy')) {
    return normalized;
  }
  return `/api/image-proxy?url=${encodeURIComponent(normalized)}`;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export interface OptimizedImagePayload {
  blob: Blob;
  contentType: string;
  fileName: string;
  sizeBytes: number;
  base64?: string;
}

function loadHtmlImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses and resizes raster images client-side so product & banner assets
 * upload rapidly and stay well below the Firestore document budget when persisted
 * via /api/media/[id].
 */
export async function optimizeImageFile(file: File): Promise<OptimizedImagePayload> {
  const detectedType = inferMimeTypeFromFile(file);
  const safeBaseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'image';

  // Preserve animated GIFs directly (just encode Base64 if compact enough)
  if (detectedType === 'image/gif') {
    const base64 = file.size <= 640 * 1024 ? await blobToBase64(file) : undefined;
    return {
      blob: file,
      contentType: 'image/gif',
      fileName: `${safeBaseName}.gif`,
      sizeBytes: file.size,
      base64,
    };
  }

  // Non-raster / videos pass through unchanged
  if (!detectedType.startsWith('image/')) {
    return {
      blob: file,
      contentType: detectedType || 'application/octet-stream',
      fileName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_'),
      sizeBytes: file.size,
    };
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const base64 = file.size <= 640 * 1024 ? await blobToBase64(file) : undefined;
    return {
      blob: file,
      contentType: detectedType,
      fileName: `${safeBaseName}.jpg`,
      sizeBytes: file.size,
      base64,
    };
  }

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;
    let cleanupBitmap: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
      cleanupBitmap = () => bitmap.close();
    } else {
      const img = await loadHtmlImageFromFile(file);
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    const maxDim = 1200;
    const scale =
      sourceWidth > maxDim || sourceHeight > maxDim
        ? Math.min(maxDim / sourceWidth, maxDim / sourceHeight)
        : 1;
    const targetW = Math.max(1, Math.round(sourceWidth * scale));
    const targetH = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cleanupBitmap?.();
      throw new Error('2D canvas unavailable');
    }
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);
    cleanupBitmap?.();

    const targetMaxBytes = 380 * 1024;
    const qualitySteps = [0.84, 0.74, 0.62, 0.5];
    let bestBlob: Blob | null = null;
    let outputMime = 'image/webp';

    for (const q of qualitySteps) {
      const candidate = await canvasToBlob(canvas, 'image/webp', q);
      if (candidate && candidate.type === 'image/webp') {
        bestBlob = candidate;
        outputMime = 'image/webp';
        if (candidate.size <= targetMaxBytes) break;
      } else {
        const jpegCandidate = await canvasToBlob(canvas, 'image/jpeg', q);
        if (jpegCandidate) {
          bestBlob = jpegCandidate;
          outputMime = 'image/jpeg';
          if (jpegCandidate.size <= targetMaxBytes) break;
        }
      }
    }

    // If still slightly large (very noisy photo), downscale once more to 880px
    if (bestBlob && bestBlob.size > 580 * 1024 && (targetW > 880 || targetH > 880)) {
      const scale2 = Math.min(880 / targetW, 880 / targetH);
      const canvas2 = document.createElement('canvas');
      canvas2.width = Math.max(1, Math.round(targetW * scale2));
      canvas2.height = Math.max(1, Math.round(targetH * scale2));
      const ctx2 = canvas2.getContext('2d');
      if (ctx2) {
        ctx2.drawImage(canvas, 0, 0, canvas2.width, canvas2.height);
        const smaller = await canvasToBlob(canvas2, outputMime, 0.68);
        if (smaller) {
          bestBlob = smaller;
        }
      }
    }

    if (!bestBlob) {
      throw new Error('Image encoding produced empty output');
    }

    const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';
    const base64 = bestBlob.size <= 640 * 1024 ? await blobToBase64(bestBlob) : undefined;

    return {
      blob: bestBlob,
      contentType: outputMime,
      fileName: `${safeBaseName}.${ext}`,
      sizeBytes: bestBlob.size,
      base64,
    };
  } catch {
    const base64 = file.size <= 640 * 1024 ? await blobToBase64(file) : undefined;
    return {
      blob: file,
      contentType: detectedType,
      fileName: `${safeBaseName}.jpg`,
      sizeBytes: file.size,
      base64,
    };
  }
}

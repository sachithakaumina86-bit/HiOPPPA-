const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d\s()-]{7,30}$/;

export function sanitizePlainText(value: unknown, maxLength = 1000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_CHARS_RE, '')
    .replace(/[<>]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeSingleLine(value: unknown, maxLength = 200): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_CHARS_RE, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function isValidEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= 5 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

export function isValidPhone(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!PHONE_PATTERN.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function sanitizePhone(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[^\d+\s()-]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 30);
}

export function isSafeHref(rawHref: unknown): boolean {
  if (typeof rawHref !== 'string') return false;
  const trimmed = rawHref.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return true;
  if (/^(mailto:|tel:)/i.test(trimmed)) {
    return !/[<>'"\n\r]/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function toSafeHref(rawHref: unknown, fallback = '/'): string {
  if (typeof rawHref !== 'string') return fallback;
  const trimmed = rawHref.trim();
  return isSafeHref(trimmed) ? trimmed : fallback;
}

const SAFE_DATA_IMAGE_PREFIX = /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeAssetUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('blob:')) return true;
  if (SAFE_DATA_IMAGE_PREFIX.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function containsMarkupSignature(bytes: Uint8Array): boolean {
  const sample = Buffer.from(bytes.subarray(0, 1024)).toString('utf8').toLowerCase();
  return (
    sample.includes('<svg') ||
    sample.includes('<script') ||
    sample.includes('<!doctype') ||
    sample.includes('<html') ||
    sample.includes('<iframe') ||
    sample.includes('<?xml')
  );
}

export function hasAllowedMediaMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 12) return false;

  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/gif') {
    const header = Buffer.from(bytes.subarray(0, 6)).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (mimeType === 'image/webp') {
    const riff = Buffer.from(bytes.subarray(0, 4)).toString('ascii');
    const webp = Buffer.from(bytes.subarray(8, 12)).toString('ascii');
    return riff === 'RIFF' && webp === 'WEBP';
  }
  if (mimeType === 'image/avif' || mimeType === 'video/mp4') {
    const ftyp = Buffer.from(bytes.subarray(4, 8)).toString('ascii');
    return ftyp === 'ftyp';
  }
  if (mimeType === 'video/webm') {
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (mimeType === 'video/quicktime') {
    const box = Buffer.from(bytes.subarray(4, 8)).toString('ascii');
    return box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'wide' || box === 'free';
  }
  return false;
}

export function toSafeUserMessage(
  err: unknown,
  fallback = 'Something went wrong while completing your request. Please try again.'
): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : typeof err === 'object' && err !== null && 'firestoreStatus' in err
        ? String((err as { firestoreStatus?: unknown }).firestoreStatus || '')
        : '';
  const httpStatus =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = `${code} ${msg}`.toLowerCase();

  if (
    httpStatus === 403 ||
    lower.includes('permission-denied') ||
    lower.includes('permission_denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('storage/unauthorized')
  ) {
    return 'You do not have permission to perform this action.';
  }
  if (lower.includes('unauthenticated')) {
    return 'Your session has expired. Please sign in again.';
  }
  if (lower.includes('invalid-argument') || lower.includes('out-of-range')) {
    return 'Some submitted fields contain invalid data. Please review your entries and try again.';
  }
  if (lower.includes('failed-precondition')) {
    return 'This action could not be completed due to a database precondition or missing index.';
  }
  if (lower.includes('aborted')) {
    return 'A concurrent update conflicted with your save. Please refresh and try again.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('storage/quota-exceeded')) {
    return 'Usage or storage limit reached temporarily. Please try again later.';
  }
  if (lower.includes('deadline-exceeded')) {
    return 'The database request timed out. Please check your connection and try again.';
  }
  if (lower.includes('not-found')) {
    return 'The requested record could not be found.';
  }
  if (lower.includes('already-exists')) {
    return 'A record with these details already exists.';
  }
  if (lower.includes('unavailable') || lower.includes('network') || lower.includes('client is offline')) {
    return 'Service is temporarily unavailable. Please check your connection and try again.';
  }
  if (lower.includes('auth/email-already-in-use')) {
    return 'That email address already has a Firebase Authentication account.';
  }
  if (lower.includes('auth/weak-password')) {
    return 'Please use a stronger password (at least 8 characters with letters and numbers).';
  }
  if (lower.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return 'Email/Password authentication is currently disabled in Firebase Console.';
  }

  // Never surface serialized internal JSON diagnostics or stack traces
  if (
    msg &&
    !msg.startsWith('{') &&
    !msg.includes('authInfo') &&
    !msg.toLowerCase().includes('bearer ') &&
    msg.length <= 240
  ) {
    return msg;
  }

  return fallback;
}

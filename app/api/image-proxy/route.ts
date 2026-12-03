import dns from 'node:dns/promises';
import net from 'node:net';
import { NextRequest, NextResponse } from 'next/server';
import { normalizeExternalImageUrl } from '@/lib/image-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function isDisallowedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isDisallowedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    return isDisallowedIpv4(ip);
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      const v4Part = lower.slice(7);
      if (net.isIP(v4Part) === 4) {
        return isDisallowedIpv4(v4Part);
      }
    }
    return false;
  }
  return true;
}

async function assertPublicDestination(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('INVALID_URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('INVALID_PROTOCOL');
  }

  if (parsed.username || parsed.password) {
    throw new Error('CREDENTIALS_NOT_ALLOWED');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('DISALLOWED_PORT');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('PRIVATE_HOST');
  }

  if (net.isIP(host) !== 0) {
    if (isDisallowedIp(host)) {
      throw new Error('PRIVATE_IP');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved || resolved.length === 0) {
    throw new Error('DNS_RESOLUTION_FAILED');
  }
  for (const entry of resolved) {
    if (isDisallowedIp(entry.address)) {
      throw new Error('PRIVATE_IP');
    }
  }

  return parsed;
}

async function fetchPublicImageWithRedirects(initialUrl: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertPublicDestination(currentUrl);
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('TOO_MANY_REDIRECTS');
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`UPSTREAM_HTTP_${res.status}`);
    }

    const rawContentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!rawContentType.startsWith('image/') || rawContentType === 'image/svg+xml') {
      throw new Error('NOT_AN_IMAGE');
    }

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
        throw new Error('IMAGE_TOO_LARGE');
      }
    }

    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error('EMPTY_BODY');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error('IMAGE_TOO_LARGE');
      }
      chunks.push(value);
    }

    return {
      buffer: Buffer.concat(chunks, totalBytes),
      contentType: rawContentType,
    };
  }

  throw new Error('TOO_MANY_REDIRECTS');
}

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get('url') || '';
  const normalizedUrl = normalizeExternalImageUrl(rawUrl);

  if (!normalizedUrl || !/^https?:\/\//i.test(normalizedUrl)) {
    return NextResponse.json({ error: 'Valid http/https image URL required.' }, { status: 400 });
  }

  try {
    const { buffer, contentType } = await fetchPublicImageWithRedirects(normalizedUrl);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.byteLength),
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'PROXY_FAILED';
    if (
      code === 'INVALID_URL' ||
      code === 'INVALID_PROTOCOL' ||
      code === 'CREDENTIALS_NOT_ALLOWED' ||
      code === 'DISALLOWED_PORT' ||
      code === 'PRIVATE_HOST' ||
      code === 'PRIVATE_IP'
    ) {
      return NextResponse.json({ error: 'Disallowed image URL.' }, { status: 403 });
    }
    if (code === 'IMAGE_TOO_LARGE' || code === 'NOT_AN_IMAGE') {
      return NextResponse.json({ error: 'Upstream URL did not return a valid image.' }, { status: 422 });
    }
    return NextResponse.json({ error: 'Unable to fetch remote image.' }, { status: 502 });
  }
}
